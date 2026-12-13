package com.chessarena.game.dto;

/** Aggregates over the caller's stored games. Wins/losses are from the caller's point of view where that is defined. */
public record StatsView(
        int totalGames,
        int finishedGames,
        int activeGames,
        Record vsComputer,
        Record online,
        LocalRecord local) {

    public record Record(int wins, int losses, int draws) {
    }

    /** Local games have both players on one device, so they are counted by colour instead. */
    public record LocalRecord(int whiteWins, int blackWins, int draws) {
    }
}
