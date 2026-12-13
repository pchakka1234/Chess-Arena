package com.chessarena.game;

import java.util.UUID;

/** Published inside a game transaction; listeners act on it only after the transaction commits. */
public record GameChangedEvent(UUID gameId) {
}
