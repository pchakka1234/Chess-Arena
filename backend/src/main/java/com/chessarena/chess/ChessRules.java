package com.chessarena.chess;

import com.github.bhlangonijr.chesslib.Board;
import com.github.bhlangonijr.chesslib.Piece;
import com.github.bhlangonijr.chesslib.PieceType;
import com.github.bhlangonijr.chesslib.Side;
import com.github.bhlangonijr.chesslib.Square;
import com.github.bhlangonijr.chesslib.move.Move;

import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Authoritative chess rules for the server.
 *
 * <p>Legal move generation and move execution come from chesslib (perft-verified in our tests). Everything a
 * game result depends on is decided here so that it can be tested directly: SAN encoding, repetition keys,
 * insufficient material, and the difference between draws that are claimed (threefold, fifty-move) and draws that
 * end the game automatically (stalemate, dead position, fivefold, seventy-five-move).
 *
 * <p>This class is stateless and has no Spring or database dependencies.
 */
public final class ChessRules {

    public static final String STANDARD_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    private static final Pattern UCI_PATTERN = Pattern.compile("^[a-h][1-8][a-h][1-8][qrbn]?$");
    private static final Pattern FEN_PATTERN = Pattern.compile(
            "^([pnbrqkPNBRQK1-8]+/){7}[pnbrqkPNBRQK1-8]+ [wb] (-|K?Q?k?q?) (-|[a-h][36]) \\d+ \\d+$");

    /** Parses and sanity-checks a FEN so that only playable, legal positions enter the system. */
    public Board load(String fen) {
        if (fen == null || !FEN_PATTERN.matcher(fen.trim()).matches()) {
            throw new InvalidPositionException("FEN is not well-formed");
        }
        String[] ranks = fen.trim().split(" ")[0].split("/");
        for (String rank : ranks) {
            int width = 0;
            for (char c : rank.toCharArray()) {
                width += Character.isDigit(c) ? c - '0' : 1;
            }
            if (width != 8) {
                throw new InvalidPositionException("Every rank in the FEN must describe exactly 8 squares");
            }
        }
        if (ranks[0].matches(".*[pP].*") || ranks[7].matches(".*[pP].*")) {
            throw new InvalidPositionException("Pawns cannot stand on the first or last rank");
        }
        Board board = new Board();
        board.loadFromFen(fen.trim());
        if (board.getPieceLocation(Piece.WHITE_KING).size() != 1 || board.getPieceLocation(Piece.BLACK_KING).size() != 1) {
            throw new InvalidPositionException("Each side must have exactly one king");
        }
        Side opponent = board.getSideToMove().flip();
        if (board.squareAttackedBy(board.getKingSquare(opponent), board.getSideToMove()) != 0L) {
            throw new InvalidPositionException("The side not to move cannot be in check");
        }
        return board;
    }

    /**
     * Validates and plays a move given in UCI form.
     *
     * @throws IllegalMoveException if the move is malformed, not legal, or a promotion without a piece
     */
    public AppliedMove apply(String fen, String uci) {
        Board board = load(fen);
        String normalized = uci == null ? "" : uci.trim().toLowerCase(Locale.ROOT);
        if (!UCI_PATTERN.matcher(normalized).matches()) {
            throw new IllegalMoveException("MALFORMED_MOVE", "Moves must be in UCI form, for example e2e4 or e7e8q");
        }
        Square from = Square.valueOf(normalized.substring(0, 2).toUpperCase(Locale.ROOT));
        Square to = Square.valueOf(normalized.substring(2, 4).toUpperCase(Locale.ROOT));
        Piece moving = board.getPiece(from);
        if (moving == Piece.NONE) {
            throw new IllegalMoveException("ILLEGAL_MOVE", "There is no piece on " + from.value().toLowerCase(Locale.ROOT));
        }
        if (moving.getPieceSide() != board.getSideToMove()) {
            throw new IllegalMoveException("WRONG_TURN", "It is " + colorOf(board.getSideToMove()).name().toLowerCase(Locale.ROOT) + "'s turn");
        }

        List<Move> legal = board.legalMoves();
        List<Move> candidates = legal.stream().filter(m -> m.getFrom() == from && m.getTo() == to).toList();
        if (candidates.isEmpty()) {
            throw new IllegalMoveException("ILLEGAL_MOVE", "That move is not legal in this position");
        }
        boolean isPromotion = candidates.stream().anyMatch(m -> m.getPromotion() != Piece.NONE);
        Move chosen;
        if (isPromotion) {
            if (normalized.length() != 5) {
                throw new IllegalMoveException("PROMOTION_REQUIRED", "Choose a piece to promote to");
            }
            char promo = normalized.charAt(4);
            chosen = candidates.stream()
                    .filter(m -> Character.toLowerCase(m.getPromotion().getFenSymbol().charAt(0)) == promo)
                    .findFirst()
                    .orElseThrow(() -> new IllegalMoveException("ILLEGAL_MOVE", "Invalid promotion piece"));
        } else {
            if (normalized.length() == 5) {
                throw new IllegalMoveException("ILLEGAL_MOVE", "Only pawns reaching the last rank can promote");
            }
            chosen = candidates.getFirst();
        }

        String captured = capturedPiece(board, chosen);
        String sanWithoutSuffix = sanWithoutCheckSuffix(board, chosen, legal);
        PieceColor mover = colorOf(board.getSideToMove());

        board.doMove(chosen);
        String suffix = "";
        if (board.isKingAttacked()) {
            suffix = board.legalMoves().isEmpty() ? "#" : "+";
        }
        return new AppliedMove(normalized, sanWithoutSuffix + suffix, board.getFen(true, true), positionKey(board), mover, captured);
    }

    /** Legal moves of a position in UCI form, used by the API and tests. */
    public List<String> legalMovesUci(String fen) {
        Board board = load(fen);
        return board.legalMoves().stream().map(ChessRules::toUci).toList();
    }

    /**
     * Evaluates a position.
     *
     * @param fen                    current position
     * @param positionKeysIncludingCurrent repetition keys of every position reached in the game, including the current one
     */
    public PositionStatus status(String fen, Collection<String> positionKeysIncludingCurrent) {
        Board board = load(fen);
        PieceColor toMove = colorOf(board.getSideToMove());
        boolean inCheck = board.isKingAttacked();
        boolean noMoves = board.legalMoves().isEmpty();

        if (noMoves && inCheck) {
            return new PositionStatus(toMove, true, GameTermination.CHECKMATE, toMove.opposite(), false, false);
        }
        if (noMoves) {
            return new PositionStatus(toMove, false, GameTermination.STALEMATE, null, false, false);
        }
        if (isDeadPosition(board)) {
            return new PositionStatus(toMove, inCheck, GameTermination.INSUFFICIENT_MATERIAL, null, false, false);
        }

        String key = positionKey(board);
        long occurrences = positionKeysIncludingCurrent.stream().filter(key::equals).count();
        int halfMoves = board.getHalfMoveCounter();

        if (occurrences >= 5) {
            return new PositionStatus(toMove, inCheck, GameTermination.FIVEFOLD_REPETITION, null, false, false);
        }
        // FIDE 9.6.2: the 75-move rule applies unless the last move delivered checkmate (handled above).
        if (halfMoves >= 150) {
            return new PositionStatus(toMove, inCheck, GameTermination.SEVENTY_FIVE_MOVE_RULE, null, false, false);
        }
        return new PositionStatus(toMove, inCheck, null, null, occurrences >= 3, halfMoves >= 100);
    }

    /**
     * Key identifying a position for repetition purposes: piece placement, side to move, castling rights and the
     * en passant square, which only counts when an en passant capture is actually legal (FIDE 9.2.3).
     */
    public String positionKey(Board board) {
        String[] parts = board.getFen(false, false).split(" ");
        String ep = "-";
        Square epSquare = board.getEnPassant();
        if (epSquare != Square.NONE && epSquare != null) {
            boolean legalEpCapture = board.legalMoves().stream().anyMatch(m ->
                    m.getTo() == epSquare
                            && board.getPiece(m.getFrom()).getPieceType() == PieceType.PAWN
                            && m.getFrom().getFile() != m.getTo().getFile());
            if (legalEpCapture) {
                ep = epSquare.value().toLowerCase(Locale.ROOT);
            }
        }
        return parts[0] + " " + parts[1] + " " + parts[2] + " " + ep;
    }

    public String positionKey(String fen) {
        return positionKey(load(fen));
    }

    public PieceColor sideToMove(String fen) {
        return colorOf(load(fen).getSideToMove());
    }

    /**
     * Whether {@code side} lacks any material that could ever deliver mate, used to decide a flag fall as a draw.
     * A lone king, or king plus a single minor piece against a bare king, can never mate.
     */
    public boolean cannotMate(String fen, PieceColor side) {
        Board board = load(fen);
        Side s = side == PieceColor.WHITE ? Side.WHITE : Side.BLACK;
        long own = Long.bitCount(board.getBitboard(s));
        if (own == 1) {
            return true;
        }
        long opponentPieces = Long.bitCount(board.getBitboard(s.flip()));
        long minors = Long.bitCount(board.getBitboard(Piece.make(s, PieceType.BISHOP)))
                + Long.bitCount(board.getBitboard(Piece.make(s, PieceType.KNIGHT)));
        return own == 2 && minors == 1 && opponentPieces == 1;
    }

    /**
     * Positions where neither side can checkmate by any sequence of legal moves and which therefore end the game
     * automatically: K v K, K+minor v K, and any number of bishops that all stand on the same square colour.
     */
    static boolean isDeadPosition(Board board) {
        long heavyOrPawns = board.getBitboard(Piece.WHITE_PAWN) | board.getBitboard(Piece.BLACK_PAWN)
                | board.getBitboard(Piece.WHITE_ROOK) | board.getBitboard(Piece.BLACK_ROOK)
                | board.getBitboard(Piece.WHITE_QUEEN) | board.getBitboard(Piece.BLACK_QUEEN);
        if (heavyOrPawns != 0L) {
            return false;
        }
        long knights = board.getBitboard(Piece.WHITE_KNIGHT) | board.getBitboard(Piece.BLACK_KNIGHT);
        long bishops = board.getBitboard(Piece.WHITE_BISHOP) | board.getBitboard(Piece.BLACK_BISHOP);
        int minorCount = Long.bitCount(knights) + Long.bitCount(bishops);
        if (minorCount <= 1) {
            return true;
        }
        if (knights != 0L) {
            return false;
        }
        long light = 0x55AA55AA55AA55AAL;
        return (bishops & light) == 0L || (bishops & ~light) == 0L;
    }

    private static String sanWithoutCheckSuffix(Board board, Move move, List<Move> legal) {
        Piece piece = board.getPiece(move.getFrom());
        PieceType type = piece.getPieceType();
        String to = move.getTo().value().toLowerCase(Locale.ROOT);

        if (type == PieceType.KING && Math.abs(move.getFrom().getFile().ordinal() - move.getTo().getFile().ordinal()) == 2) {
            return move.getTo().getFile().ordinal() > move.getFrom().getFile().ordinal() ? "O-O" : "O-O-O";
        }
        boolean capture = capturedPiece(board, move) != null;
        StringBuilder san = new StringBuilder();
        if (type == PieceType.PAWN) {
            if (capture) {
                san.append(fileChar(move.getFrom())).append('x');
            }
            san.append(to);
            if (move.getPromotion() != Piece.NONE) {
                san.append('=').append(move.getPromotion().getFenSymbol().toUpperCase(Locale.ROOT));
            }
            return san.toString();
        }

        san.append(piece.getFenSymbol().toUpperCase(Locale.ROOT));
        List<Move> rivals = legal.stream()
                .filter(m -> m.getTo() == move.getTo() && m.getFrom() != move.getFrom() && board.getPiece(m.getFrom()) == piece)
                .toList();
        if (!rivals.isEmpty()) {
            boolean sameFile = rivals.stream().anyMatch(m -> m.getFrom().getFile() == move.getFrom().getFile());
            boolean sameRank = rivals.stream().anyMatch(m -> m.getFrom().getRank() == move.getFrom().getRank());
            if (!sameFile) {
                san.append(fileChar(move.getFrom()));
            } else if (!sameRank) {
                san.append(rankChar(move.getFrom()));
            } else {
                san.append(fileChar(move.getFrom())).append(rankChar(move.getFrom()));
            }
        }
        if (capture) {
            san.append('x');
        }
        return san.append(to).toString();
    }

    private static String capturedPiece(Board board, Move move) {
        Piece target = board.getPiece(move.getTo());
        if (target != Piece.NONE) {
            return target.getFenSymbol();
        }
        Piece moving = board.getPiece(move.getFrom());
        boolean enPassant = moving.getPieceType() == PieceType.PAWN && move.getFrom().getFile() != move.getTo().getFile();
        if (enPassant) {
            return moving.getPieceSide() == Side.WHITE ? "p" : "P";
        }
        return null;
    }

    private static char fileChar(Square square) {
        return square.value().toLowerCase(Locale.ROOT).charAt(0);
    }

    private static char rankChar(Square square) {
        return square.value().charAt(1);
    }

    static String toUci(Move move) {
        String uci = move.getFrom().value().toLowerCase(Locale.ROOT) + move.getTo().value().toLowerCase(Locale.ROOT);
        if (move.getPromotion() != Piece.NONE) {
            uci += move.getPromotion().getFenSymbol().toLowerCase(Locale.ROOT);
        }
        return uci;
    }

    static PieceColor colorOf(Side side) {
        return side == Side.WHITE ? PieceColor.WHITE : PieceColor.BLACK;
    }
}
