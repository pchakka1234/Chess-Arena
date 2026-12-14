package com.chessarena.game.dto;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import static com.chessarena.game.dto.Names.NAME_CHARS;

public record JoinRoomRequest(@Size(max = 24) @Pattern(regexp = NAME_CHARS, message = "must not contain control characters") String playerName) {
}
