package com.chessarena.game.dto;

import com.chessarena.chess.GameTermination;
import com.chessarena.chess.PieceColor;
import com.chessarena.game.GameMode;
import com.chessarena.game.GameResult;
import com.chessarena.game.GameStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Full game state as seen by one viewer. {@code yourColors} lists the seats the caller's token controls.
 * {@code version} increases with every change and is what clients echo back to detect a stale view.
 */
public record GameView(
        UUID id,
        GameMode mode,
        GameStatus status,
        GameResult result,
        GameTermination termination,
        PlayerView white,
        PlayerView black,
        Integer computerLevel,
        String roomCode,
        String initialFen,
        String fen,
        int ply,
        PieceColor sideToMove,
        boolean inCheck,
        List<MoveView> moves,
        ClockView clock,
        PieceColor drawOfferedBy,
        boolean threefoldClaimable,
        boolean fiftyMoveClaimable,
        List<PieceColor> yourColors,
        boolean canUndo,
        Instant createdAt,
        Instant updatedAt,
        Instant finishedAt,
        long version,
        PieceColor rematchOfferedBy,
        boolean rematchDeclined,
        UUID rematchGameId) {

    public record PlayerView(String name, boolean computer, boolean joined) {
    }

    public record MoveView(int ply, PieceColor color, String san, String uci, String fen, Long whiteTimeMs, Long blackTimeMs) {
    }

    /**
     * Clock state at {@code serverTime}. Clients count down locally from these values and resynchronise on every update.
     */
    public record ClockView(long initialMs, long incrementMs, long whiteMs, long blackMs, PieceColor running, Instant serverTime) {
    }
}
