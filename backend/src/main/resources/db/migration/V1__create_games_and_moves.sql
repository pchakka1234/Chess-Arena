-- Games hold the current, authoritative state; moves hold the full history needed to replay a game,
-- detect repetitions and restore clocks on undo.

CREATE TABLE games (
    id                  UUID PRIMARY KEY,
    mode                VARCHAR(16)  NOT NULL CHECK (mode IN ('LOCAL', 'COMPUTER', 'ONLINE')),
    status              VARCHAR(24)  NOT NULL CHECK (status IN ('WAITING_FOR_OPPONENT', 'ACTIVE', 'FINISHED')),
    result              VARCHAR(16)  CHECK (result IN ('WHITE_WIN', 'BLACK_WIN', 'DRAW')),
    termination         VARCHAR(40),
    white_name          VARCHAR(40)  NOT NULL,
    black_name          VARCHAR(40)  NOT NULL,
    white_player_hash   VARCHAR(64),
    black_player_hash   VARCHAR(64),
    computer_color      VARCHAR(5)   CHECK (computer_color IN ('WHITE', 'BLACK')),
    computer_level      SMALLINT     CHECK (computer_level BETWEEN 1 AND 8),
    room_code           VARCHAR(12)  UNIQUE,
    initial_fen         VARCHAR(100) NOT NULL,
    current_fen         VARCHAR(100) NOT NULL,
    ply_count           INTEGER      NOT NULL DEFAULT 0 CHECK (ply_count >= 0),
    initial_time_ms     BIGINT       CHECK (initial_time_ms > 0),
    increment_ms        BIGINT       NOT NULL DEFAULT 0 CHECK (increment_ms >= 0),
    white_time_ms       BIGINT,
    black_time_ms       BIGINT,
    turn_started_at     TIMESTAMPTZ,
    draw_offered_by     VARCHAR(5)   CHECK (draw_offered_by IN ('WHITE', 'BLACK')),
    version             BIGINT       NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ  NOT NULL,
    updated_at          TIMESTAMPTZ  NOT NULL,
    finished_at         TIMESTAMPTZ,
    CONSTRAINT finished_games_have_result CHECK (status <> 'FINISHED' OR (result IS NOT NULL AND termination IS NOT NULL)),
    CONSTRAINT computer_games_have_engine CHECK (mode <> 'COMPUTER' OR (computer_color IS NOT NULL AND computer_level IS NOT NULL)),
    CONSTRAINT timed_games_have_clocks CHECK (initial_time_ms IS NULL OR (white_time_ms IS NOT NULL AND black_time_ms IS NOT NULL))
);

CREATE INDEX idx_games_white_player ON games (white_player_hash, updated_at DESC);
CREATE INDEX idx_games_black_player ON games (black_player_hash, updated_at DESC);

CREATE TABLE moves (
    id                  BIGSERIAL PRIMARY KEY,
    game_id             UUID         NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    ply                 INTEGER      NOT NULL CHECK (ply >= 1),
    color               VARCHAR(5)   NOT NULL CHECK (color IN ('WHITE', 'BLACK')),
    uci                 VARCHAR(5)   NOT NULL,
    san                 VARCHAR(10)  NOT NULL,
    fen_after           VARCHAR(100) NOT NULL,
    position_key        VARCHAR(90)  NOT NULL,
    white_time_ms       BIGINT,
    black_time_ms       BIGINT,
    created_at          TIMESTAMPTZ  NOT NULL,
    -- One move per ply: a second concurrent insert for the same ply fails at the database level.
    CONSTRAINT uq_moves_game_ply UNIQUE (game_id, ply)
);
