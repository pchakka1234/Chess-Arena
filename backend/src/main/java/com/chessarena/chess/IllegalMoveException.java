package com.chessarena.chess;

/** Thrown when a move is malformed, illegal in the current position, or missing a required promotion piece. */
public class IllegalMoveException extends RuntimeException {

    private final String code;

    public IllegalMoveException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
