package com.chessarena.game.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * @param uci          the move in UCI form, e.g. e2e4 or e7e8q
 * @param expectedPly  how many half-moves the client believes have been played; guards against stale or duplicate submissions
 */
public record MoveRequest(@NotBlank @Size(max = 5) String uci, @NotNull @Min(0) Integer expectedPly) {
}
