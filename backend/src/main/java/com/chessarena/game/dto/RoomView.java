package com.chessarena.game.dto;

import com.chessarena.chess.PieceColor;
import com.chessarena.game.GameStatus;

import java.util.UUID;

/**
 * What a room code reveals before you have a seat: enough to decide whether to join, and nothing about the game
 * itself. {@code gameId} is filled in only for a caller who already holds a seat, so the room link can take them
 * back to their board.
 *
 * @param openSeat the colour a new player would get, or null when the room is full
 */
public record RoomView(String code, GameStatus status, String hostName, PieceColor openSeat, Long initialMs,
                       Long incrementMs, boolean seated, UUID gameId) {
}
