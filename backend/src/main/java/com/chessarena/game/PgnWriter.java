package com.chessarena.game;

import com.chessarena.chess.ChessRules;
import com.chessarena.chess.GameTermination;

import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;

/** Writes a game in PGN export format (Seven Tag Roster plus a few supplemental tags). */
public final class PgnWriter {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd").withZone(ZoneOffset.UTC);
    private static final int LINE_WIDTH = 80;

    private PgnWriter() {
    }

    public static String write(Game game, List<GameMove> moves) {
        String result = game.getResult() == null ? "*" : game.getResult().pgn();
        StringBuilder pgn = new StringBuilder();
        tag(pgn, "Event", switch (game.getMode()) {
            case LOCAL -> "Chess Arena local game";
            case COMPUTER -> "Chess Arena game vs computer";
            case ONLINE -> "Chess Arena online game";
        });
        tag(pgn, "Site", "Chess Arena");
        tag(pgn, "Date", DATE.format(game.getCreatedAt()));
        tag(pgn, "Round", "-");
        tag(pgn, "White", game.getWhiteName());
        tag(pgn, "Black", game.getBlackName());
        tag(pgn, "Result", result);
        String timeControl = game.isTimed() ? (game.getInitialTimeMs() / 1000) + "+" + (game.getIncrementMs() / 1000) : "-";
        tag(pgn, "TimeControl", timeControl);
        if (game.getTermination() != null) {
            tag(pgn, "Termination", describe(game.getTermination()));
        }
        if (!ChessRules.STANDARD_START_FEN.equals(game.getInitialFen())) {
            tag(pgn, "SetUp", "1");
            tag(pgn, "FEN", game.getInitialFen());
        }
        pgn.append('\n');

        String[] fenParts = game.getInitialFen().split(" ");
        boolean blackFirst = "b".equals(fenParts[1]);
        int moveNumber = Integer.parseInt(fenParts[5]);
        StringBuilder line = new StringBuilder();
        StringBuilder body = new StringBuilder();
        for (int i = 0; i < moves.size(); i++) {
            boolean whiteMove = blackFirst ? i % 2 == 1 : i % 2 == 0;
            String token;
            if (whiteMove) {
                token = moveNumber + ". " + moves.get(i).getSan();
            } else if (i == 0) {
                token = moveNumber + "... " + moves.get(i).getSan();
            } else {
                token = moves.get(i).getSan();
            }
            if (!whiteMove) {
                moveNumber++;
            }
            appendWrapped(body, line, token);
        }
        appendWrapped(body, line, result);
        body.append(line).append('\n');
        return pgn.append(body).toString();
    }

    public static String describe(GameTermination termination) {
        return switch (termination) {
            case CHECKMATE -> "Checkmate";
            case STALEMATE -> "Stalemate";
            case INSUFFICIENT_MATERIAL -> "Insufficient material";
            case FIVEFOLD_REPETITION -> "Fivefold repetition";
            case SEVENTY_FIVE_MOVE_RULE -> "Seventy-five-move rule";
            case THREEFOLD_REPETITION -> "Threefold repetition";
            case FIFTY_MOVE_RULE -> "Fifty-move rule";
            case RESIGNATION -> "Resignation";
            case DRAW_AGREEMENT -> "Draw by agreement";
            case TIMEOUT -> "Time forfeit";
            case TIMEOUT_VS_INSUFFICIENT_MATERIAL -> "Time forfeit with insufficient mating material";
        };
    }

    private static void appendWrapped(StringBuilder body, StringBuilder line, String token) {
        if (!line.isEmpty() && line.length() + 1 + token.length() > LINE_WIDTH) {
            body.append(line).append('\n');
            line.setLength(0);
        }
        if (!line.isEmpty()) {
            line.append(' ');
        }
        line.append(token);
    }

    private static void tag(StringBuilder pgn, String name, String value) {
        String escaped = value.replace("\\", "\\\\").replace("\"", "\\\"");
        pgn.append('[').append(name).append(" \"").append(escaped).append("\"]\n");
    }
}
