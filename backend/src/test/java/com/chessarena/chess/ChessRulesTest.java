package com.chessarena.chess;

import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ChessRulesTest {

    private final ChessRules rules = new ChessRules();

    /** Final FEN plus the repetition key of every position reached, starting with the initial one. */
    private record Played(String fen, List<String> keys, List<AppliedMove> moves) {
        AppliedMove last() {
            return moves.getLast();
        }
    }

    private Played play(String fen, String... ucis) {
        List<String> keys = new ArrayList<>(List.of(rules.positionKey(fen)));
        List<AppliedMove> applied = new ArrayList<>();
        String current = fen;
        for (String uci : ucis) {
            AppliedMove move = rules.apply(current, uci);
            applied.add(move);
            keys.add(move.positionKey());
            current = move.fenAfter();
        }
        return new Played(current, keys, applied);
    }

    private PositionStatus statusAfter(String fen, String... ucis) {
        Played played = play(fen, ucis);
        return rules.status(played.fen(), played.keys());
    }

    private PositionStatus statusOf(String fen) {
        return rules.status(fen, List.of(rules.positionKey(fen)));
    }

    private void assertIllegal(String fen, String uci, String code) {
        assertThatThrownBy(() -> rules.apply(fen, uci))
                .isInstanceOf(IllegalMoveException.class)
                .extracting(e -> ((IllegalMoveException) e).code())
                .isEqualTo(code);
    }

    @Nested
    class BasicMoves {

        @Test
        void playsPawnMoveAndProducesFenAndSan() {
            AppliedMove move = rules.apply(ChessRules.STANDARD_START_FEN, "e2e4");
            assertThat(move.san()).isEqualTo("e4");
            assertThat(move.mover()).isEqualTo(PieceColor.WHITE);
            // No black pawn can capture on e3, so the en passant square is omitted (as chess.js does).
            assertThat(move.fenAfter()).isEqualTo("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
        }

        @Test
        void rejectsMovesThatBreakPieceMovement() {
            assertIllegal(ChessRules.STANDARD_START_FEN, "e2e5", "ILLEGAL_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, "g1g3", "ILLEGAL_MOVE");
        }

        @Test
        void rejectsMovesThroughOrOntoOwnPieces() {
            assertIllegal(ChessRules.STANDARD_START_FEN, "a1a3", "ILLEGAL_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, "b1d2", "ILLEGAL_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, "f1c4", "ILLEGAL_MOVE");
        }

        @Test
        void enforcesTurnOrder() {
            assertIllegal(ChessRules.STANDARD_START_FEN, "e7e5", "WRONG_TURN");
        }

        @Test
        void rejectsEmptySquaresAndMalformedInput() {
            assertIllegal(ChessRules.STANDARD_START_FEN, "e4e5", "ILLEGAL_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, "e2", "MALFORMED_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, "e2e4x", "MALFORMED_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, "z9e4", "MALFORMED_MOVE");
            assertIllegal(ChessRules.STANDARD_START_FEN, null, "MALFORMED_MOVE");
        }

        @Test
        void acceptsUppercaseInput() {
            assertThat(rules.apply(ChessRules.STANDARD_START_FEN, "G1F3").san()).isEqualTo("Nf3");
        }
    }

    @Nested
    class ChecksAndPins {

        @Test
        void pinnedPieceMayOnlyMoveAlongThePin() {
            String fen = "4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1";
            assertIllegal(fen, "e2a2", "ILLEGAL_MOVE");
            assertThat(rules.apply(fen, "e2e5").san()).isEqualTo("Re5");
            assertThat(rules.apply(fen, "e2e8").san()).isEqualTo("Rxe8+");
        }

        @Test
        void kingCannotMoveIntoCheck() {
            String fen = "4k3/8/8/8/8/8/3r4/4K3 w - - 0 1";
            assertIllegal(fen, "e1e2", "ILLEGAL_MOVE");
            assertIllegal(fen, "e1d1", "ILLEGAL_MOVE");
            assertThat(rules.apply(fen, "e1d2").san()).isEqualTo("Kxd2");
        }

        @Test
        void onlyMovesThatResolveCheckAreLegal() {
            String fen = "4k3/8/8/8/8/8/8/R3K2r w - - 0 1";
            assertIllegal(fen, "a1a2", "ILLEGAL_MOVE");
            assertThat(rules.legalMovesUci(fen)).containsExactlyInAnyOrder("e1d2", "e1e2", "e1f2");
            assertThat(statusOf(fen).inCheck()).isTrue();
        }

        @Test
        void rejectsPositionsWhereTheSideNotToMoveIsInCheck() {
            assertThatThrownBy(() -> rules.load("4k3/8/8/8/8/8/8/4R2K w - - 0 1"))
                    .isInstanceOf(InvalidPositionException.class);
        }

        @ParameterizedTest
        @CsvSource(delimiter = '|', value = {
                "not a fen",
                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN w KQkq - 0 1",
                "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w KQkq - 0 1",
                "Pnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        })
        void rejectsMalformedOrImpossiblePositions(String fen) {
            assertThatThrownBy(() -> rules.load(fen)).isInstanceOf(InvalidPositionException.class);
        }
    }

    @Nested
    class Castling {

        private static final String BOTH_SIDES = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";

        @Test
        void castlesBothWaysAndMovesTheRook() {
            AppliedMove kingside = rules.apply(BOTH_SIDES, "e1g1");
            assertThat(kingside.san()).isEqualTo("O-O");
            assertThat(kingside.fenAfter()).startsWith("r3k2r/8/8/8/8/8/8/R4RK1 b kq");

            AppliedMove queenside = rules.apply(BOTH_SIDES, "e1c1");
            assertThat(queenside.san()).isEqualTo("O-O-O");
            assertThat(queenside.fenAfter()).startsWith("r3k2r/8/8/8/8/8/8/2KR3R b kq");
        }

        @Test
        void cannotCastleOutOfThroughOrIntoCheck() {
            assertIllegal("4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1", "ILLEGAL_MOVE");
            assertIllegal("5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1", "ILLEGAL_MOVE");
            assertIllegal("1k4r1/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1", "ILLEGAL_MOVE");
            assertIllegal("3r2k1/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1c1", "ILLEGAL_MOVE");
        }

        @Test
        void queensideCastlingIsAllowedWhenOnlyB1IsAttacked() {
            assertThat(rules.apply("1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1", "e1c1").san()).isEqualTo("O-O-O");
        }

        @Test
        void cannotCastleWithPiecesInTheWayOrWithoutRights() {
            assertIllegal("r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1", "e1c1", "ILLEGAL_MOVE");
            assertIllegal("r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1", "e1g1", "ILLEGAL_MOVE");
        }

        @Test
        void movingKingOrRookOrLosingARookRemovesRights() {
            assertThat(play(BOTH_SIDES, "e1f1").fen().split(" ")[2]).isEqualTo("kq");
            assertThat(play(BOTH_SIDES, "h1h2").fen().split(" ")[2]).isEqualTo("Qkq");
            assertThat(play(BOTH_SIDES, "a1a8").fen().split(" ")[2]).isEqualTo("Kk");
        }
    }

    @Nested
    class EnPassant {

        @Test
        void capturesEnPassantImmediatelyAfterTheDoubleStep() {
            Played played = play(ChessRules.STANDARD_START_FEN, "e2e4", "a7a6", "e4e5", "d7d5", "e5d6");
            assertThat(played.last().san()).isEqualTo("exd6");
            assertThat(played.last().captured()).isEqualTo("p");
            assertThat(played.fen()).startsWith("rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b");
        }

        @Test
        void enPassantExpiresAfterOneMove() {
            Played played = play(ChessRules.STANDARD_START_FEN, "e2e4", "a7a6", "e4e5", "d7d5", "g1f3", "a6a5");
            assertIllegal(played.fen(), "e5d6", "ILLEGAL_MOVE");
        }

        @Test
        void enPassantIsIllegalWhenItExposesTheKing() {
            String fen = "8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1";
            assertIllegal(fen, "e5d6", "ILLEGAL_MOVE");
            // An en passant capture that is not legal does not make the position different for repetition purposes.
            assertThat(rules.positionKey(fen)).endsWith(" -");
        }
    }

    @Nested
    class Promotion {

        private static final String FEN = "1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1";

        @Test
        void requiresAPromotionPiece() {
            assertIllegal(FEN, "a7a8", "PROMOTION_REQUIRED");
        }

        @ParameterizedTest
        @CsvSource({"a7a8q,a8=Q", "a7a8r,a8=R", "a7a8b,a8=B", "a7a8n,a8=N", "a7b8q,axb8=Q+", "a7b8n,axb8=N"})
        void promotesToTheChosenPiece(String uci, String san) {
            assertThat(rules.apply(FEN, uci).san()).isEqualTo(san);
        }

        @Test
        void rejectsPromotionSuffixOnOrdinaryMoves() {
            assertIllegal(ChessRules.STANDARD_START_FEN, "e2e4q", "ILLEGAL_MOVE");
        }

        @Test
        void blackPromotesToo() {
            AppliedMove move = rules.apply("4k3/8/8/8/8/8/p7/4K3 b - - 0 1", "a2a1q");
            assertThat(move.san()).isEqualTo("a1=Q+");
            assertThat(move.fenAfter()).startsWith("4k3/8/8/8/8/8/8/q3K3 w");
        }
    }

    @Nested
    class Notation {

        @Test
        void disambiguatesByFileRankOrBoth() {
            assertThat(rules.apply("4k3/8/8/8/8/8/8/R4RK1 w - - 0 1", "a1c1").san()).isEqualTo("Rac1");
            assertThat(rules.apply("4k3/8/8/R7/8/8/8/R5K1 w - - 0 1", "a1a3").san()).isEqualTo("R1a3");
            assertThat(rules.apply("4k3/8/8/8/8/Q7/8/Q1Q3K1 w - - 0 1", "a1b2").san()).isEqualTo("Qa1b2");
        }

        @Test
        void doesNotDisambiguateAgainstPinnedPieces() {
            // The knight on c3 is pinned by the bishop, so Ne2 is unambiguous even though both knights "see" e2.
            assertThat(rules.apply("4k3/8/8/b7/8/2N5/8/4K1N1 w - - 0 1", "g1e2").san()).isEqualTo("Ne2");
        }

        @Test
        void marksCheckAndMate() {
            Played foolsMate = play(ChessRules.STANDARD_START_FEN, "f2f3", "e7e5", "g2g4", "d8h4");
            assertThat(foolsMate.last().san()).isEqualTo("Qh4#");
        }
    }

    @Nested
    class GameEndings {

        @Test
        void detectsCheckmate() {
            PositionStatus status = statusAfter(ChessRules.STANDARD_START_FEN, "f2f3", "e7e5", "g2g4", "d8h4");
            assertThat(status.automaticEnd()).isEqualTo(GameTermination.CHECKMATE);
            assertThat(status.winner()).isEqualTo(PieceColor.BLACK);
        }

        @Test
        void detectsBackRankMate() {
            assertThat(statusOf("4k3/8/8/8/8/8/PPP5/1K2r3 w - - 0 1").automaticEnd()).isEqualTo(GameTermination.CHECKMATE);
        }

        @Test
        void detectsStalemate() {
            PositionStatus status = statusAfter("7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", "f1f7");
            assertThat(status.automaticEnd()).isEqualTo(GameTermination.STALEMATE);
            assertThat(status.winner()).isNull();
            assertThat(status.inCheck()).isFalse();
        }

        @ParameterizedTest(name = "{0} dead={1}")
        @CsvSource({
                "4k3/8/8/8/8/8/8/4K3 w - - 0 1,true",
                "4k3/8/8/8/8/8/8/2B1K3 w - - 0 1,true",
                "4k3/8/8/8/8/8/8/1N2K3 w - - 0 1,true",
                "2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1,false",
                "3bk3/8/8/8/8/8/8/2B1K3 w - - 0 1,true",
                "4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1,false",
                "1n2k3/8/8/8/8/8/8/1N2K3 w - - 0 1,false",
                "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1,false",
                "4k3/8/8/8/8/8/8/R3K3 w - - 0 1,false",
        })
        void recognisesDeadPositions(String fen, boolean dead) {
            assertThat(statusOf(fen).automaticEnd() == GameTermination.INSUFFICIENT_MATERIAL).isEqualTo(dead);
        }

        @Test
        void captureIntoBareKingsEndsTheGame() {
            assertThat(statusAfter("4k3/8/8/8/8/8/3q4/4K3 w - - 0 1", "e1d2").automaticEnd())
                    .isEqualTo(GameTermination.INSUFFICIENT_MATERIAL);
        }

        @Test
        void threefoldRepetitionIsClaimableAndFivefoldEndsTheGame() {
            String[] cycle = {"g1f3", "g8f6", "f3g1", "f6g8"};
            assertThat(statusAfter(ChessRules.STANDARD_START_FEN, cycle).threefoldClaimable()).isFalse();

            String[] twoCycles = concat(cycle, cycle);
            PositionStatus thrice = statusAfter(ChessRules.STANDARD_START_FEN, twoCycles);
            assertThat(thrice.threefoldClaimable()).isTrue();
            assertThat(thrice.isOver()).isFalse();

            assertThat(statusAfter(ChessRules.STANDARD_START_FEN, concat(twoCycles, twoCycles)).automaticEnd())
                    .isEqualTo(GameTermination.FIVEFOLD_REPETITION);
        }

        @Test
        void positionsWithDifferentCastlingRightsAreNotRepetitions() {
            String fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
            Played played = play(fen, "a1b1", "a8b8", "b1a1", "b8a8", "a1b1", "a8b8", "b1a1", "b8a8");
            // The placement matches the start three times, but the start still had queenside rights.
            assertThat(played.keys().getFirst()).isNotEqualTo(played.keys().getLast());
            assertThat(rules.status(played.fen(), played.keys()).threefoldClaimable()).isFalse();
        }

        @Test
        void fiftyMoveRuleIsClaimableAndSeventyFiveEndsTheGame() {
            assertThat(statusAfter("4k3/8/8/8/8/8/8/R3K3 w - - 99 80", "a1a2").fiftyMoveClaimable()).isTrue();
            assertThat(statusAfter("4k3/8/8/8/8/8/8/R3K3 w - - 98 80", "a1a2").fiftyMoveClaimable()).isFalse();
            assertThat(statusAfter("4k3/8/8/8/8/8/8/R3K3 w - - 149 80", "a1a2").automaticEnd())
                    .isEqualTo(GameTermination.SEVENTY_FIVE_MOVE_RULE);
        }

        @Test
        void checkmateOnTheSeventyFifthMoveStillWins() {
            PositionStatus status = statusAfter("6k1/5ppp/8/8/8/8/8/R5K1 w - - 149 80", "a1a8");
            assertThat(status.automaticEnd()).isEqualTo(GameTermination.CHECKMATE);
            assertThat(status.winner()).isEqualTo(PieceColor.WHITE);
        }

        @Test
        void pawnMoveResetsTheFiftyMoveCount() {
            assertThat(play("4k3/8/8/8/8/8/4P3/R3K3 w - - 99 80", "e2e3").fen()).endsWith(" 0 80");
        }

        @Test
        void loneKingOrSingleMinorCannotMateBareKing() {
            assertThat(rules.cannotMate("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", PieceColor.BLACK)).isTrue();
            assertThat(rules.cannotMate("4k3/8/8/8/8/8/8/1N2K3 w - - 0 1", PieceColor.WHITE)).isTrue();
            assertThat(rules.cannotMate("4k3/4p3/8/8/8/8/8/1N2K3 w - - 0 1", PieceColor.WHITE)).isFalse();
            assertThat(rules.cannotMate("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", PieceColor.WHITE)).isFalse();
        }
    }

    private static String[] concat(String[] a, String[] b) {
        String[] result = new String[a.length + b.length];
        System.arraycopy(a, 0, result, 0, a.length);
        System.arraycopy(b, 0, result, a.length, b.length);
        return result;
    }
}
