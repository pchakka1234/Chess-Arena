package com.chessarena.chess;

/** Why a game ended. The first group is decided by the board itself; the rest come from player actions or clocks. */
public enum GameTermination {
    CHECKMATE,
    STALEMATE,
    INSUFFICIENT_MATERIAL,
    FIVEFOLD_REPETITION,
    SEVENTY_FIVE_MOVE_RULE,
    THREEFOLD_REPETITION,
    FIFTY_MOVE_RULE,
    RESIGNATION,
    DRAW_AGREEMENT,
    TIMEOUT,
    TIMEOUT_VS_INSUFFICIENT_MATERIAL
}
