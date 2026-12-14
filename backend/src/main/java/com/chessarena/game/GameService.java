package com.chessarena.game;

import com.chessarena.chess.AppliedMove;
import com.chessarena.chess.ChessRules;
import com.chessarena.chess.GameTermination;
import com.chessarena.chess.PieceColor;
import com.chessarena.chess.PositionStatus;
import com.chessarena.common.ApiException;
import com.chessarena.game.dto.CreateGameRequest;
import com.chessarena.game.dto.CreateGameRequest.ColorChoice;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * All game state changes go through this service. Each public method runs in one transaction: the game row and its
 * move history are updated together or not at all, and the {@code @Version} column on {@link Game} makes a second
 * concurrent writer fail instead of overwriting the first.
 */
@Service
public class GameService {

    private static final String ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int ROOM_CODE_LENGTH = 6;

    private final GameRepository games;
    private final GameMoveRepository moves;
    private final ChessRules rules;
    private final Clock clock;
    private final ApplicationEventPublisher events;
    private final SecureRandom random = new SecureRandom();

    public GameService(GameRepository games, GameMoveRepository moves, ChessRules rules, Clock clock,
                       ApplicationEventPublisher events) {
        this.games = games;
        this.moves = moves;
        this.rules = rules;
        this.clock = clock;
        this.events = events;
    }

    @Transactional
    public Game create(CreateGameRequest request, String playerHash) {
        Instant now = clock.instant();
        Game game = new Game(UUID.randomUUID(), request.mode(), ChessRules.STANDARD_START_FEN, now);
        switch (request.mode()) {
            case LOCAL -> {
                game.setWhiteName(nameOr(request.whiteName(), "White"));
                game.setBlackName(nameOr(request.blackName(), "Black"));
                game.setWhitePlayerHash(playerHash);
                game.setBlackPlayerHash(playerHash);
            }
            case COMPUTER -> {
                if (request.computerLevel() == null) {
                    throw ApiException.badRequest("VALIDATION_FAILED", "computerLevel is required for computer games");
                }
                PieceColor human = resolveColor(request.color());
                game.setComputerColor(human.opposite());
                game.setComputerLevel(request.computerLevel().shortValue());
                String humanName = nameOr(request.playerName(), "You");
                String engineName = "Stockfish · Level " + request.computerLevel();
                game.setWhiteName(human == PieceColor.WHITE ? humanName : engineName);
                game.setBlackName(human == PieceColor.WHITE ? engineName : humanName);
                // The player's browser runs the engine and submits its moves, so it holds both seats.
                game.setWhitePlayerHash(playerHash);
                game.setBlackPlayerHash(playerHash);
            }
            case ONLINE -> {
                PieceColor creator = resolveColor(request.color());
                String name = nameOr(request.playerName(), "Player 1");
                game.setWhiteName(creator == PieceColor.WHITE ? name : "Waiting…");
                game.setBlackName(creator == PieceColor.BLACK ? name : "Waiting…");
                if (creator == PieceColor.WHITE) {
                    game.setWhitePlayerHash(playerHash);
                } else {
                    game.setBlackPlayerHash(playerHash);
                }
                game.setStatus(GameStatus.WAITING_FOR_OPPONENT);
                game.setRoomCode(newRoomCode());
            }
        }
        if (request.timeControl() != null) {
            long initial = request.timeControl().initialSeconds() * 1000L;
            game.setInitialTimeMs(initial);
            game.setIncrementMs(request.timeControl().incrementSeconds() * 1000L);
            game.setTimeMs(PieceColor.WHITE, initial);
            game.setTimeMs(PieceColor.BLACK, initial);
        }
        return games.save(game);
    }

    @Transactional(readOnly = true)
    public Game get(UUID id) {
        return games.findById(id).orElseThrow(() -> ApiException.notFound("Game not found"));
    }

    /**
     * A game as seen by a viewer. Games are private to their players: anyone else gets the same 404 as for a game that
     * does not exist, so ids cannot be probed. Online opponents find a waiting game through its room code instead.
     */
    @Transactional(readOnly = true)
    public Game getForPlayer(UUID id, String playerHash) {
        Game game = get(id);
        if (playerHash == null || seatsOf(game, playerHash).isEmpty()) {
            throw ApiException.notFound("Game not found");
        }
        return game;
    }

    @Transactional(readOnly = true)
    public List<GameMove> history(UUID gameId) {
        return moves.findByGameIdOrderByPlyAsc(gameId);
    }

    @Transactional
    public Game move(UUID id, String uci, int expectedPly, long expectedVersion, String playerHash) {
        // Authorise before anything about the game is returned, including the retry answer below.
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();

        // Same move re-sent after a network retry: the first request already applied it, so answer with the current
        // state. Only the player who made that move gets this answer; anyone else is told the request is stale.
        if (expectedPly == game.getPlyCount() - 1) {
            List<GameMove> history = moves.findByGameIdOrderByPlyAsc(id);
            if (!history.isEmpty() && history.getLast().getUci().equalsIgnoreCase(uci.trim())
                    && seatsOf(game, playerHash).contains(history.getLast().getColor())) {
                return game;
            }
        }
        requireActive(game);
        requireCurrent(game, expectedPly, expectedVersion);
        if (flagIfOutOfTime(game, now)) {
            return save(game, now);
        }

        PieceColor toMove = rules.sideToMove(game.getCurrentFen());
        requireSeat(game, toMove, playerHash, "NOT_YOUR_TURN", "It is not your turn");

        AppliedMove applied = rules.apply(game.getCurrentFen(), uci);
        applyClockAfterMove(game, toMove, now);

        int ply = game.getPlyCount() + 1;
        moves.save(new GameMove(id, ply, toMove, applied.uci(), applied.san(), applied.fenAfter(), applied.positionKey(),
                game.getWhiteTimeMs(), game.getBlackTimeMs(), now));
        game.setCurrentFen(applied.fenAfter());
        game.setPlyCount(ply);
        // An offer stands until the opponent answers it or moves (FIDE 9.1.2), so the offerer's own move keeps it.
        if (game.getDrawOfferedBy() != toMove) {
            game.setDrawOfferedBy(null);
        }

        PositionStatus status = rules.status(applied.fenAfter(), positionKeys(game));
        if (status.isOver()) {
            GameResult result = status.winner() == null ? GameResult.DRAW : GameResult.winFor(status.winner());
            game.finish(result, status.automaticEnd(), now);
        }
        return save(game, now);
    }

    /** Takes back the last move (local) or the last full turn so it is the human's move again (computer). */
    @Transactional
    public Game undo(UUID id, int expectedPly, long expectedVersion, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();
        if (game.getMode() == GameMode.ONLINE) {
            throw ApiException.conflict("UNDO_NOT_ALLOWED", "Takebacks are not available in online games");
        }
        requireActive(game);
        requireCurrent(game, expectedPly, expectedVersion);
        requireSeat(game, PieceColor.WHITE, playerHash, "NOT_YOUR_GAME", "You are not playing in this game");
        if (flagIfOutOfTime(game, now)) {
            return save(game, now);
        }

        List<GameMove> history = moves.findByGameIdOrderByPlyAsc(id);
        int remove = pliesToUndo(game, history);
        if (remove == 0) {
            throw ApiException.conflict("NOTHING_TO_UNDO", "There is no move to take back");
        }
        List<GameMove> removed = history.subList(history.size() - remove, history.size());
        moves.deleteAll(List.copyOf(removed));
        moves.flush();
        List<GameMove> kept = history.subList(0, history.size() - remove);

        GameMove previous = kept.isEmpty() ? null : kept.getLast();
        game.setCurrentFen(previous == null ? game.getInitialFen() : previous.getFenAfter());
        game.setPlyCount(kept.size());
        game.setDrawOfferedBy(null);
        if (game.isTimed()) {
            game.setTimeMs(PieceColor.WHITE, previous == null ? game.getInitialTimeMs() : previous.getWhiteTimeMs());
            game.setTimeMs(PieceColor.BLACK, previous == null ? game.getInitialTimeMs() : previous.getBlackTimeMs());
            game.setTurnStartedAt(kept.size() >= 2 ? now : null);
        }
        return save(game, now);
    }

    @Transactional
    public Game resign(UUID id, PieceColor requested, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();
        requireActive(game);
        if (flagIfOutOfTime(game, now)) {
            return save(game, now);
        }
        PieceColor color = actingColor(game, requested, playerHash);
        if (game.getMode() == GameMode.COMPUTER && color == game.getComputerColor()) {
            throw ApiException.forbidden("NOT_YOUR_PIECES", "Only the human player can resign");
        }
        game.finish(GameResult.winFor(color.opposite()), GameTermination.RESIGNATION, now);
        return save(game, now);
    }

    @Transactional
    public Game offerDraw(UUID id, PieceColor requested, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();
        requireActive(game);
        if (game.getMode() == GameMode.COMPUTER) {
            throw ApiException.conflict("DRAW_OFFER_NOT_ALLOWED", "The computer does not accept draw offers");
        }
        if (flagIfOutOfTime(game, now)) {
            return save(game, now);
        }
        PieceColor color = actingColor(game, requested, playerHash);
        if (game.getDrawOfferedBy() == color.opposite()) {
            game.finish(GameResult.DRAW, GameTermination.DRAW_AGREEMENT, now);
        } else {
            game.setDrawOfferedBy(color);
        }
        return save(game, now);
    }

    @Transactional
    public Game respondToDraw(UUID id, PieceColor requested, boolean accept, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();
        requireActive(game);
        if (flagIfOutOfTime(game, now)) {
            return save(game, now);
        }
        PieceColor color = actingColor(game, requested, playerHash);
        if (game.getDrawOfferedBy() != color.opposite()) {
            throw ApiException.conflict("NO_DRAW_OFFER", "There is no draw offer to answer");
        }
        if (accept) {
            game.finish(GameResult.DRAW, GameTermination.DRAW_AGREEMENT, now);
        } else {
            game.setDrawOfferedBy(null);
        }
        return save(game, now);
    }

    /** Whether a viewer with these seats may claim a draw now: only the player to move, and never on the computer's turn. */
    public boolean mayClaim(Game game, PieceColor toMove, Set<PieceColor> seats) {
        return seats.contains(toMove) && !isComputersTurn(game, toMove);
    }

    private static boolean isComputersTurn(Game game, PieceColor toMove) {
        return game.getMode() == GameMode.COMPUTER && toMove == game.getComputerColor();
    }

    /** Claims a draw by threefold repetition or the fifty-move rule; only the side to move may claim. */
    @Transactional
    public Game claimDraw(UUID id, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();
        requireActive(game);
        if (flagIfOutOfTime(game, now)) {
            return save(game, now);
        }
        PieceColor toMove = rules.sideToMove(game.getCurrentFen());
        requireSeat(game, toMove, playerHash, "NOT_YOUR_TURN", "Only the player to move can claim a draw");
        if (isComputersTurn(game, toMove)) {
            throw ApiException.forbidden("NOT_YOUR_TURN", "Only the player to move can claim a draw");
        }
        PositionStatus status = rules.status(game.getCurrentFen(), positionKeys(game));
        if (status.threefoldClaimable()) {
            game.finish(GameResult.DRAW, GameTermination.THREEFOLD_REPETITION, now);
        } else if (status.fiftyMoveClaimable()) {
            game.finish(GameResult.DRAW, GameTermination.FIFTY_MOVE_RULE, now);
        } else {
            throw ApiException.conflict("DRAW_NOT_CLAIMABLE", "Neither threefold repetition nor the fifty-move rule applies");
        }
        return save(game, now);
    }

    /** Ends the game if the side to move has run out of time. Clients call this when their displayed clock hits zero. */
    @Transactional
    public Game checkFlag(UUID id, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        Instant now = clock.instant();
        if (game.isActive() && flagIfOutOfTime(game, now)) {
            return save(game, now);
        }
        return game;
    }

    @Transactional
    public Game joinRoom(String roomCode, String playerName, String playerHash) {
        Game game = games.findByRoomCode(roomCode.trim().toUpperCase())
                .orElseThrow(() -> ApiException.notFound("No room with that code"));
        if (playerHash.equals(game.getWhitePlayerHash()) || playerHash.equals(game.getBlackPlayerHash())) {
            return game; // Rejoining from the same browser, e.g. after a refresh.
        }
        if (game.getStatus() != GameStatus.WAITING_FOR_OPPONENT) {
            throw ApiException.conflict("ROOM_FULL", "This room already has two players");
        }
        Instant now = clock.instant();
        String name = nameOr(playerName, "Player 2");
        if (game.getWhitePlayerHash() == null) {
            game.setWhitePlayerHash(playerHash);
            game.setWhiteName(name);
        } else {
            game.setBlackPlayerHash(playerHash);
            game.setBlackName(name);
        }
        game.setStatus(GameStatus.ACTIVE);
        return save(game, now);
    }

    /**
     * Online rematch. The first player to ask records the request; when the other player asks too (accepts), a new
     * game is created with colours swapped and the same time control, and the original game links to it. Only the
     * two players can ask, and the original game's moves and result are never touched.
     */
    @Transactional
    public Game requestRematch(UUID id, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        requireOnlineFinished(game);
        if (game.getRematchGameId() != null) {
            return game;
        }
        if (game.isRematchDeclined()) {
            throw ApiException.conflict("REMATCH_DECLINED", "Your opponent declined the rematch");
        }
        PieceColor seat = seatsOf(game, playerHash).iterator().next();
        Instant now = clock.instant();
        if (game.getRematchOfferedBy() == null) {
            game.setRematchOfferedBy(seat);
            return save(game, now);
        }
        if (game.getRematchOfferedBy() == seat) {
            return game;
        }
        Game next = new Game(UUID.randomUUID(), GameMode.ONLINE, ChessRules.STANDARD_START_FEN, now);
        next.setWhiteName(game.getBlackName());
        next.setBlackName(game.getWhiteName());
        next.setWhitePlayerHash(game.getBlackPlayerHash());
        next.setBlackPlayerHash(game.getWhitePlayerHash());
        next.setRoomCode(newRoomCode());
        if (game.isTimed()) {
            next.setInitialTimeMs(game.getInitialTimeMs());
            next.setIncrementMs(game.getIncrementMs());
            next.setTimeMs(PieceColor.WHITE, game.getInitialTimeMs());
            next.setTimeMs(PieceColor.BLACK, game.getInitialTimeMs());
        }
        games.save(next);
        game.setRematchGameId(next.getId());
        game.setRematchOfferedBy(null);
        return save(game, now);
    }

    @Transactional
    public Game declineRematch(UUID id, String playerHash) {
        Game game = getForPlayer(id, playerHash);
        requireOnlineFinished(game);
        PieceColor seat = seatsOf(game, playerHash).iterator().next();
        if (game.getRematchOfferedBy() == null || game.getRematchOfferedBy() == seat || game.getRematchGameId() != null) {
            throw ApiException.conflict("NO_REMATCH_OFFER", "There is no rematch request to decline");
        }
        game.setRematchOfferedBy(null);
        game.setRematchDeclined(true);
        return save(game, clock.instant());
    }

    private static void requireOnlineFinished(Game game) {
        if (game.getMode() != GameMode.ONLINE || game.getStatus() != GameStatus.FINISHED) {
            throw ApiException.conflict("REMATCH_NOT_AVAILABLE", "A rematch can be requested once an online game has finished");
        }
    }

    @Transactional(readOnly = true)
    public Game findRoom(String roomCode) {
        return games.findByRoomCode(roomCode.trim().toUpperCase())
                .orElseThrow(() -> ApiException.notFound("No room with that code"));
    }

    @Transactional(readOnly = true)
    public List<Game> gamesFor(String playerHash, int limit) {
        return games.findForPlayer(playerHash, org.springframework.data.domain.PageRequest.of(0, limit));
    }

    /** Repetition keys of every position reached so far, starting with the initial position. */
    @Transactional(readOnly = true)
    public List<String> positionKeys(Game game) {
        List<String> keys = new ArrayList<>();
        keys.add(rules.positionKey(game.getInitialFen()));
        moves.findByGameIdOrderByPlyAsc(game.getId()).forEach(m -> keys.add(m.getPositionKey()));
        return keys;
    }

    public Set<PieceColor> seatsOf(Game game, String playerHash) {
        if (playerHash == null) {
            return Set.of();
        }
        boolean white = playerHash.equals(game.getWhitePlayerHash());
        boolean black = playerHash.equals(game.getBlackPlayerHash());
        if (white && black) {
            return Set.of(PieceColor.WHITE, PieceColor.BLACK);
        }
        return white ? Set.of(PieceColor.WHITE) : black ? Set.of(PieceColor.BLACK) : Set.of();
    }

    public boolean canUndo(Game game) {
        return game.isActive() && game.getMode() != GameMode.ONLINE
                && pliesToUndo(game, game.getPlyCount()) > 0;
    }

    /** Remaining time for a side at {@code now}, counting down the side whose clock is running. */
    public long remainingMs(Game game, PieceColor color, Instant now) {
        long stored = game.timeMs(color);
        if (game.isActive() && game.getTurnStartedAt() != null && rules.sideToMove(game.getCurrentFen()) == color) {
            return Math.max(0, stored - Duration.between(game.getTurnStartedAt(), now).toMillis());
        }
        return stored;
    }

    public Instant now() {
        return clock.instant();
    }

    private int pliesToUndo(Game game, List<GameMove> history) {
        return pliesToUndo(game, history.size());
    }

    private int pliesToUndo(Game game, int plyCount) {
        if (plyCount == 0) {
            return 0;
        }
        if (game.getMode() != GameMode.COMPUTER) {
            return 1;
        }
        PieceColor lastMover = rules.sideToMove(game.getCurrentFen()).opposite();
        if (lastMover == game.getComputerColor()) {
            // Remove the engine's reply and the human move before it; nothing to undo if the engine only played move one.
            return plyCount >= 2 ? 2 : 0;
        }
        return 1;
    }

    /**
     * Clocks: each side's first move is free, and the clock starts once both sides have moved. After that the mover
     * is charged the time since their turn began and receives the increment.
     */
    private void applyClockAfterMove(Game game, PieceColor mover, Instant now) {
        if (!game.isTimed()) {
            return;
        }
        if (game.getTurnStartedAt() != null) {
            long spent = Duration.between(game.getTurnStartedAt(), now).toMillis();
            game.setTimeMs(mover, game.timeMs(mover) - spent + game.getIncrementMs());
        }
        boolean bothSidesHaveMoved = game.getPlyCount() + 1 >= 2;
        game.setTurnStartedAt(bothSidesHaveMoved ? now : null);
    }

    private boolean flagIfOutOfTime(Game game, Instant now) {
        if (!game.isTimed() || !game.isActive() || game.getTurnStartedAt() == null) {
            return false;
        }
        PieceColor toMove = rules.sideToMove(game.getCurrentFen());
        if (remainingMs(game, toMove, now) > 0) {
            return false;
        }
        game.setTimeMs(toMove, 0);
        if (rules.cannotMate(game.getCurrentFen(), toMove.opposite())) {
            game.finish(GameResult.DRAW, GameTermination.TIMEOUT_VS_INSUFFICIENT_MATERIAL, now);
        } else {
            game.finish(GameResult.winFor(toMove.opposite()), GameTermination.TIMEOUT, now);
        }
        return true;
    }

    private Game save(Game game, Instant now) {
        game.setUpdatedAt(now);
        Game saved = games.saveAndFlush(game);
        events.publishEvent(new GameChangedEvent(saved.getId()));
        return saved;
    }

    private void requireActive(Game game) {
        if (game.getStatus() == GameStatus.FINISHED) {
            throw ApiException.conflict("GAME_FINISHED", "This game has already ended");
        }
        if (game.getStatus() == GameStatus.WAITING_FOR_OPPONENT) {
            throw ApiException.conflict("WAITING_FOR_OPPONENT", "Waiting for an opponent to join");
        }
    }

    /**
     * The ply alone is not enough: after an undo and a different move the game is back at the same ply in another
     * position. The version changes on every update, so a request can never act on a position its sender has not seen.
     * Both are required.
     */
    private static void requireCurrent(Game game, int expectedPly, long expectedVersion) {
        if (expectedPly != game.getPlyCount() || expectedVersion != game.getVersion()) {
            throw ApiException.conflict("STALE_STATE", "The game has moved on since you last saw it. Showing the latest position.");
        }
    }

    private void requireSeat(Game game, PieceColor color, String playerHash, String code, String message) {
        if (seatsOf(game, playerHash).isEmpty()) {
            throw ApiException.forbidden("NOT_YOUR_GAME", "You are not playing in this game");
        }
        if (!seatsOf(game, playerHash).contains(color)) {
            throw ApiException.forbidden(code, message);
        }
    }

    /** The colour performing an action: the caller's only seat, or the requested one when they hold both. */
    private PieceColor actingColor(Game game, PieceColor requested, String playerHash) {
        Set<PieceColor> seats = seatsOf(game, playerHash);
        if (seats.isEmpty()) {
            throw ApiException.forbidden("NOT_YOUR_GAME", "You are not playing in this game");
        }
        if (seats.size() == 1) {
            return seats.iterator().next();
        }
        if (game.getMode() == GameMode.COMPUTER) {
            return game.getComputerColor().opposite();
        }
        if (requested == null) {
            throw ApiException.badRequest("VALIDATION_FAILED", "color is required for local games");
        }
        return requested;
    }

    private PieceColor resolveColor(ColorChoice choice) {
        if (choice == null || choice == ColorChoice.RANDOM) {
            return random.nextBoolean() ? PieceColor.WHITE : PieceColor.BLACK;
        }
        return choice == ColorChoice.WHITE ? PieceColor.WHITE : PieceColor.BLACK;
    }

    private String newRoomCode() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder code = new StringBuilder();
            for (int i = 0; i < ROOM_CODE_LENGTH; i++) {
                code.append(ROOM_ALPHABET.charAt(random.nextInt(ROOM_ALPHABET.length())));
            }
            if (games.findByRoomCode(code.toString()).isEmpty()) {
                return code.toString();
            }
        }
        throw new IllegalStateException("Could not allocate a unique room code");
    }

    private static String nameOr(String name, String fallback) {
        if (name == null || name.isBlank()) {
            return fallback;
        }
        String trimmed = name.strip().replaceAll("\\s+", " ");
        return trimmed.length() > 24 ? trimmed.substring(0, 24) : trimmed;
    }
}
