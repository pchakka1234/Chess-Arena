package com.chessarena.game.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/** Guards a state change against stale clients; see {@link MoveRequest} for the meaning of the two fields. */
public record ExpectedPlyRequest(@NotNull @Min(0) Integer expectedPly, @Min(0) Long expectedVersion) {

    public ExpectedPlyRequest(Integer expectedPly) {
        this(expectedPly, null);
    }
}
