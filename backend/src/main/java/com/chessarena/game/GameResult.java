package com.chessarena.game;

import com.chessarena.chess.PieceColor;

public enum GameResult {
    WHITE_WIN("1-0"),
    BLACK_WIN("0-1"),
    DRAW("1/2-1/2");

    private final String pgn;

    GameResult(String pgn) {
        this.pgn = pgn;
    }

    public String pgn() {
        return pgn;
    }

    public static GameResult winFor(PieceColor color) {
        return color == PieceColor.WHITE ? WHITE_WIN : BLACK_WIN;
    }
}
