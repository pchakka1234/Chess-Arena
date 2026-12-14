package com.chessarena.game;

import com.chessarena.chess.ChessRules;
import com.chessarena.chess.PieceColor;
import com.chessarena.chess.PositionStatus;
import com.chessarena.game.dto.GameSummary;
import com.chessarena.game.dto.GameView;
import com.chessarena.game.dto.GameView.ClockView;
import com.chessarena.game.dto.RoomView;
import com.chessarena.game.dto.GameView.MoveView;
import com.chessarena.game.dto.GameView.PlayerView;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.Set;

/** Builds API views of a game for a particular viewer. */
@Component
public class GameViews {

    private final GameService service;
    private final ChessRules rules;

    public GameViews(GameService service, ChessRules rules) {
        this.service = service;
        this.rules = rules;
    }

    public GameView view(Game game, String viewerHash) {
        List<GameMove> history = service.history(game.getId());
        List<String> keys = new java.util.ArrayList<>();
        keys.add(rules.positionKey(game.getInitialFen()));
        history.forEach(m -> keys.add(m.getPositionKey()));
        PositionStatus status = rules.status(game.getCurrentFen(), keys);
        boolean active = game.isActive();
        Set<PieceColor> seats = service.seatsOf(game, viewerHash);

        return new GameView(
                game.getId(),
                game.getMode(),
                game.getStatus(),
                game.getResult(),
                game.getTermination(),
                player(game, PieceColor.WHITE),
                player(game, PieceColor.BLACK),
                game.getComputerLevel() == null ? null : game.getComputerLevel().intValue(),
                game.getRoomCode(),
                game.getInitialFen(),
                game.getCurrentFen(),
                game.getPlyCount(),
                status.sideToMove(),
                status.inCheck(),
                history.stream().map(m -> new MoveView(m.getPly(), m.getColor(), m.getSan(), m.getUci(),
                        m.getFenAfter(), m.getWhiteTimeMs(), m.getBlackTimeMs())).toList(),
                clock(game),
                game.getDrawOfferedBy(),
                // Claim flags are per viewer: only the player who may claim right now sees them.
                active && status.threefoldClaimable() && service.mayClaim(game, status.sideToMove(), seats),
                active && status.fiftyMoveClaimable() && service.mayClaim(game, status.sideToMove(), seats),
                seats.stream().sorted().toList(),
                !seats.isEmpty() && service.canUndo(game),
                game.getCreatedAt(),
                game.getUpdatedAt(),
                game.getFinishedAt(),
                game.getVersion(),
                game.getRematchOfferedBy(),
                game.isRematchDeclined(),
                game.getRematchGameId());
    }

    public GameSummary summary(Game game, String viewerHash) {
        return new GameSummary(game.getId(), game.getMode(), game.getStatus(), game.getResult(), game.getTermination(),
                game.getWhiteName(), game.getBlackName(), service.seatsOf(game, viewerHash).stream().sorted().toList(),
                game.getPlyCount(), game.getCurrentFen(), timeControlLabel(game), game.getCreatedAt(), game.getUpdatedAt());
    }

    public RoomView room(Game game, String viewerHash) {
        boolean seated = viewerHash != null && !service.seatsOf(game, viewerHash).isEmpty();
        boolean open = game.getStatus() == GameStatus.WAITING_FOR_OPPONENT;
        PieceColor openSeat = !open ? null : game.getWhitePlayerHash() == null ? PieceColor.WHITE : PieceColor.BLACK;
        String host = game.getWhitePlayerHash() != null ? game.getWhiteName() : game.getBlackName();
        return new RoomView(game.getRoomCode(), game.getStatus(), open ? host : null, openSeat,
                game.isTimed() ? game.getInitialTimeMs() : null, game.isTimed() ? game.getIncrementMs() : null,
                seated, seated ? game.getId() : null);
    }

    private PlayerView player(Game game, PieceColor color) {
        boolean computer = game.getMode() == GameMode.COMPUTER && game.getComputerColor() == color;
        String name = color == PieceColor.WHITE ? game.getWhiteName() : game.getBlackName();
        return new PlayerView(name, computer, game.playerHash(color) != null);
    }

    private ClockView clock(Game game) {
        if (!game.isTimed()) {
            return null;
        }
        Instant now = service.now();
        PieceColor running = game.isActive() && game.getTurnStartedAt() != null ? rules.sideToMove(game.getCurrentFen()) : null;
        return new ClockView(game.getInitialTimeMs(), game.getIncrementMs(),
                service.remainingMs(game, PieceColor.WHITE, now), service.remainingMs(game, PieceColor.BLACK, now),
                running, now);
    }

    static String timeControlLabel(Game game) {
        if (!game.isTimed()) {
            return null;
        }
        return (game.getInitialTimeMs() / 60000.0 % 1 == 0 ? String.valueOf(game.getInitialTimeMs() / 60000)
                : String.valueOf(game.getInitialTimeMs() / 60000.0)) + "+" + game.getIncrementMs() / 1000;
    }
}
