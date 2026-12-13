package com.chessarena.game.dto;

import jakarta.validation.constraints.Size;

public record JoinRoomRequest(@Size(max = 24) String playerName) {
}
