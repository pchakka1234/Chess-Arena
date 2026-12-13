package com.chessarena.game.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record ExpectedPlyRequest(@NotNull @Min(0) Integer expectedPly) {
}
