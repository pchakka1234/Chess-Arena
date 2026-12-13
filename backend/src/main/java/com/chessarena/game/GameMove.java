package com.chessarena.game;

import com.chessarena.chess.PieceColor;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/** One half-move of a game, with the position it produced and a snapshot of both clocks afterwards. */
@Entity
@Table(name = "moves")
public class GameMove {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private UUID gameId;

    @Column(nullable = false)
    private int ply;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private PieceColor color;

    @Column(nullable = false)
    private String uci;

    @Column(nullable = false)
    private String san;

    @Column(nullable = false)
    private String fenAfter;

    @Column(nullable = false)
    private String positionKey;

    private Long whiteTimeMs;

    private Long blackTimeMs;

    @Column(nullable = false)
    private Instant createdAt;

    protected GameMove() {
    }

    public GameMove(UUID gameId, int ply, PieceColor color, String uci, String san, String fenAfter,
                    String positionKey, Long whiteTimeMs, Long blackTimeMs, Instant createdAt) {
        this.gameId = gameId;
        this.ply = ply;
        this.color = color;
        this.uci = uci;
        this.san = san;
        this.fenAfter = fenAfter;
        this.positionKey = positionKey;
        this.whiteTimeMs = whiteTimeMs;
        this.blackTimeMs = blackTimeMs;
        this.createdAt = createdAt;
    }

    public Long getId() { return id; }
    public UUID getGameId() { return gameId; }
    public int getPly() { return ply; }
    public PieceColor getColor() { return color; }
    public String getUci() { return uci; }
    public String getSan() { return san; }
    public String getFenAfter() { return fenAfter; }
    public String getPositionKey() { return positionKey; }
    public Long getWhiteTimeMs() { return whiteTimeMs; }
    public Long getBlackTimeMs() { return blackTimeMs; }
    public Instant getCreatedAt() { return createdAt; }
}
