package com.chessarena.chess;

/**
 * The result of playing one legal move.
 *
 * @param uci         long algebraic form, e.g. {@code e7e8q}
 * @param san         standard algebraic notation, e.g. {@code e8=Q+}
 * @param fenAfter    full FEN of the resulting position
 * @param positionKey repetition key of the resulting position (see {@link ChessRules#positionKey})
 * @param mover       side that made the move
 * @param captured    FEN letter of the captured piece, or {@code null}
 */
public record AppliedMove(String uci, String san, String fenAfter, String positionKey, PieceColor mover, String captured) {
}
