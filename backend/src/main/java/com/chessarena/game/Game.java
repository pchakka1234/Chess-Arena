package com.chessarena.game;

import com.chessarena.chess.GameTermination;
import com.chessarena.chess.PieceColor;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.time.Instant;
import java.util.UUID;

/** Current, authoritative state of a game. The optimistic-lock version guards every state change. */
@Entity
@Table(name = "games")
public class Game {

    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private GameMode mode;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private GameStatus status;

    @Enumerated(EnumType.STRING)
    private GameResult result;

    @Enumerated(EnumType.STRING)
    private GameTermination termination;

    @Column(nullable = false)
    private String whiteName;

    @Column(nullable = false)
    private String blackName;

    private String whitePlayerHash;

    private String blackPlayerHash;

    @Enumerated(EnumType.STRING)
    private PieceColor computerColor;

    private Short computerLevel;

    private String roomCode;

    @Column(nullable = false)
    private String initialFen;

    @Column(nullable = false)
    private String currentFen;

    @Column(nullable = false)
    private int plyCount;

    private Long initialTimeMs;

    @Column(nullable = false)
    private long incrementMs;

    private Long whiteTimeMs;

    private Long blackTimeMs;

    /** When the side to move started thinking; null while the clock is not running. */
    private Instant turnStartedAt;

    @Enumerated(EnumType.STRING)
    private PieceColor drawOfferedBy;

    @Enumerated(EnumType.STRING)
    private PieceColor rematchOfferedBy;

    @Column(nullable = false)
    private boolean rematchDeclined;

    private UUID rematchGameId;

    @Version
    private long version;

    @Column(nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private Instant updatedAt;

    private Instant finishedAt;

    protected Game() {
    }

    public Game(UUID id, GameMode mode, String initialFen, Instant now) {
        this.id = id;
        this.mode = mode;
        this.status = GameStatus.ACTIVE;
        this.initialFen = initialFen;
        this.currentFen = initialFen;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public boolean isTimed() {
        return initialTimeMs != null;
    }

    public boolean isActive() {
        return status == GameStatus.ACTIVE;
    }

    public String playerHash(PieceColor color) {
        return color == PieceColor.WHITE ? whitePlayerHash : blackPlayerHash;
    }

    public Long timeMs(PieceColor color) {
        return color == PieceColor.WHITE ? whiteTimeMs : blackTimeMs;
    }

    public void setTimeMs(PieceColor color, long value) {
        if (color == PieceColor.WHITE) {
            whiteTimeMs = value;
        } else {
            blackTimeMs = value;
        }
    }

    public void finish(GameResult result, GameTermination termination, Instant now) {
        this.status = GameStatus.FINISHED;
        this.result = result;
        this.termination = termination;
        this.finishedAt = now;
        this.turnStartedAt = null;
        this.drawOfferedBy = null;
    }

    public UUID getId() { return id; }
    public GameMode getMode() { return mode; }
    public GameStatus getStatus() { return status; }
    public void setStatus(GameStatus status) { this.status = status; }
    public GameResult getResult() { return result; }
    public GameTermination getTermination() { return termination; }
    public String getWhiteName() { return whiteName; }
    public void setWhiteName(String whiteName) { this.whiteName = whiteName; }
    public String getBlackName() { return blackName; }
    public void setBlackName(String blackName) { this.blackName = blackName; }
    public String getWhitePlayerHash() { return whitePlayerHash; }
    public void setWhitePlayerHash(String whitePlayerHash) { this.whitePlayerHash = whitePlayerHash; }
    public String getBlackPlayerHash() { return blackPlayerHash; }
    public void setBlackPlayerHash(String blackPlayerHash) { this.blackPlayerHash = blackPlayerHash; }
    public PieceColor getComputerColor() { return computerColor; }
    public void setComputerColor(PieceColor computerColor) { this.computerColor = computerColor; }
    public Short getComputerLevel() { return computerLevel; }
    public void setComputerLevel(Short computerLevel) { this.computerLevel = computerLevel; }
    public String getRoomCode() { return roomCode; }
    public void setRoomCode(String roomCode) { this.roomCode = roomCode; }
    public String getInitialFen() { return initialFen; }
    public String getCurrentFen() { return currentFen; }
    public void setCurrentFen(String currentFen) { this.currentFen = currentFen; }
    public int getPlyCount() { return plyCount; }
    public void setPlyCount(int plyCount) { this.plyCount = plyCount; }
    public Long getInitialTimeMs() { return initialTimeMs; }
    public void setInitialTimeMs(Long initialTimeMs) { this.initialTimeMs = initialTimeMs; }
    public long getIncrementMs() { return incrementMs; }
    public void setIncrementMs(long incrementMs) { this.incrementMs = incrementMs; }
    public Long getWhiteTimeMs() { return whiteTimeMs; }
    public Long getBlackTimeMs() { return blackTimeMs; }
    public Instant getTurnStartedAt() { return turnStartedAt; }
    public void setTurnStartedAt(Instant turnStartedAt) { this.turnStartedAt = turnStartedAt; }
    public PieceColor getDrawOfferedBy() { return drawOfferedBy; }
    public void setDrawOfferedBy(PieceColor drawOfferedBy) { this.drawOfferedBy = drawOfferedBy; }
    public long getVersion() { return version; }
    public PieceColor getRematchOfferedBy() { return rematchOfferedBy; }
    public void setRematchOfferedBy(PieceColor rematchOfferedBy) { this.rematchOfferedBy = rematchOfferedBy; }
    public boolean isRematchDeclined() { return rematchDeclined; }
    public void setRematchDeclined(boolean rematchDeclined) { this.rematchDeclined = rematchDeclined; }
    public UUID getRematchGameId() { return rematchGameId; }
    public void setRematchGameId(UUID rematchGameId) { this.rematchGameId = rematchGameId; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
    public Instant getFinishedAt() { return finishedAt; }
}
