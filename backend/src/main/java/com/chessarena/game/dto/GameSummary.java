package com.chessarena.game.dto;

import com.chessarena.chess.GameTermination;
import com.chessarena.chess.PieceColor;
import com.chessarena.game.GameMode;
import com.chessarena.game.GameResult;
import com.chessarena.game.GameStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record GameSummary(
        UUID id,
        GameMode mode,
        GameStatus status,
        GameResult result,
        GameTermination termination,
        String whiteName,
        String blackName,
        List<PieceColor> yourColors,
        int ply,
        String fen,
        String timeControl,
        Instant createdAt,
        Instant updatedAt) {
}
