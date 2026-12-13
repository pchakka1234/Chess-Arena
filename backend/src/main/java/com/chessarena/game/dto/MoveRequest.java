package com.chessarena.game.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * @param uci             the move in UCI form, e.g. e2e4 or e7e8q
 * @param expectedPly     how many half-moves the client believes have been played; detects duplicate submissions
 * @param expectedVersion the game version the client last saw. Optional for older clients, but when present it is
 *                        checked exactly, so a position that was undone and replayed to the same ply is still stale
 */
public record MoveRequest(@NotBlank @Size(max = 5) String uci, @NotNull @Min(0) Integer expectedPly,
                          @Min(0) Long expectedVersion) {

    public MoveRequest(String uci, Integer expectedPly) {
        this(uci, expectedPly, null);
    }
}
