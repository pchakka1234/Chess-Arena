package com.chessarena.player;

import com.chessarena.common.ApiException;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.regex.Pattern;

/**
 * Lightweight player identity. Each browser generates a long random token and sends it in {@code X-Player-Token}.
 * The server only stores a SHA-256 hash of it on the seats a player occupies, so a leaked database does not reveal
 * tokens, and knowing a game id is never enough to act in that game.
 */
public final class PlayerTokens {

    public static final String HEADER = "X-Player-Token";
    private static final Pattern FORMAT = Pattern.compile("^[A-Za-z0-9_-]{32,128}$");

    private PlayerTokens() {
    }

    public static String hash(String token) {
        if (token == null || !FORMAT.matcher(token).matches()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_PLAYER_TOKEN", "The player token is missing or malformed.");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is always available", e);
        }
    }

    /** Hash of an optional token, or null when none was sent (used for read-only endpoints). */
    public static String hashOrNull(String token) {
        return token == null || token.isBlank() ? null : hash(token);
    }
}
