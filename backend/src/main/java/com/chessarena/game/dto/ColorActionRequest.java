package com.chessarena.game.dto;

import com.chessarena.chess.PieceColor;

/**
 * Identifies which side performs an action (resign, offer or answer a draw). Required for local games, where one
 * device holds both seats; ignored where the player's token already determines their colour.
 */
public record ColorActionRequest(PieceColor color) {
}
