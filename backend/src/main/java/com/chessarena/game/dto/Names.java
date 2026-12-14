package com.chessarena.game.dto;

/** Shared rule for player names: printable text only, no control or invisible formatting characters (such as NUL or bidi overrides). */
final class Names {
    static final String NAME_CHARS = "^[^\\p{Cc}\\p{Cf}]*$";

    private Names() {
    }
}
