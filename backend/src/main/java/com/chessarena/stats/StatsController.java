package com.chessarena.stats;

import com.chessarena.chess.PieceColor;
import com.chessarena.game.Game;
import com.chessarena.game.GameResult;
import com.chessarena.game.GameService;
import com.chessarena.game.GameStatus;
import com.chessarena.game.dto.StatsView;
import com.chessarena.player.PlayerTokens;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;

/** Statistics computed from the caller's stored games. */
@RestController
public class StatsController {

    private static final int MAX_GAMES = 5000;
    private final GameService service;

    public StatsController(GameService service) {
        this.service = service;
    }

    @GetMapping("/api/stats")
    public StatsView stats(@RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        List<Game> games = service.gamesFor(hash, MAX_GAMES);
        int finished = 0;
        int active = 0;
        int[] computer = new int[3];
        int[] online = new int[3];
        int[] local = new int[3];
        for (Game game : games) {
            if (game.getStatus() != GameStatus.FINISHED) {
                active += game.getStatus() == GameStatus.ACTIVE ? 1 : 0;
                continue;
            }
            finished++;
            GameResult result = game.getResult();
            switch (game.getMode()) {
                case LOCAL -> local[result.ordinal()]++;
                case COMPUTER -> tally(computer, result, game.getComputerColor().opposite());
                case ONLINE -> {
                    Set<PieceColor> seats = service.seatsOf(game, hash);
                    tally(online, result, seats.contains(PieceColor.WHITE) ? PieceColor.WHITE : PieceColor.BLACK);
                }
            }
        }
        return new StatsView(games.size(), finished, active,
                new StatsView.Record(computer[0], computer[1], computer[2]),
                new StatsView.Record(online[0], online[1], online[2]),
                new StatsView.LocalRecord(local[0], local[1], local[2]));
    }

    /** counts[0] = wins, counts[1] = losses, counts[2] = draws, from {@code me}'s point of view. */
    private static void tally(int[] counts, GameResult result, PieceColor me) {
        if (result == GameResult.DRAW) {
            counts[2]++;
        } else if (result == GameResult.winFor(me)) {
            counts[0]++;
        } else {
            counts[1]++;
        }
    }
}
