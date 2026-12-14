package com.chessarena.game.dto;

import com.chessarena.game.GameMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import static com.chessarena.game.dto.Names.NAME_CHARS;

/**
 * Creates a game. Which fields apply depends on the mode:
 * LOCAL uses whiteName/blackName; COMPUTER uses playerName, color and computerLevel; ONLINE uses playerName and color.
 */
public record CreateGameRequest(
        @NotNull GameMode mode,
        @Size(max = 24) @Pattern(regexp = NAME_CHARS, message = "must not contain control characters") String whiteName,
        @Size(max = 24) @Pattern(regexp = NAME_CHARS, message = "must not contain control characters") String blackName,
        @Size(max = 24) @Pattern(regexp = NAME_CHARS, message = "must not contain control characters") String playerName,
        ColorChoice color,
        @Min(1) @Max(8) Integer computerLevel,
        @Valid TimeControlRequest timeControl) {

    public enum ColorChoice { WHITE, BLACK, RANDOM }

    /** A null time control means an untimed game. */
    public record TimeControlRequest(
            @NotNull @Min(30) @Max(10800) Integer initialSeconds,
            @NotNull @Min(0) @Max(180) Integer incrementSeconds) {
    }
}
