package com.chessarena.chess;

/**
 * What the rules say about a position, given the game's history.
 *
 * @param sideToMove        side to move
 * @param inCheck           whether the side to move is in check
 * @param automaticEnd      termination that ends the game immediately, or {@code null}
 * @param winner            winner when {@code automaticEnd} is decisive, otherwise {@code null}
 * @param threefoldClaimable the current position has occurred at least three times
 * @param fiftyMoveClaimable fifty moves by each side without a capture or pawn move
 */
public record PositionStatus(
        PieceColor sideToMove,
        boolean inCheck,
        GameTermination automaticEnd,
        PieceColor winner,
        boolean threefoldClaimable,
        boolean fiftyMoveClaimable) {

    public boolean isOver() {
        return automaticEnd != null;
    }

    public boolean drawClaimable() {
        return threefoldClaimable || fiftyMoveClaimable;
    }
}
