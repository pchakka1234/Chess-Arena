package com.chessarena.game;

import com.chessarena.MutableClock;
import com.chessarena.TestcontainersConfiguration;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * End-to-end tests of the REST API against a real PostgreSQL started by Testcontainers. They cover persistence,
 * validation, error handling, concurrency, clocks and the online-room permission model.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class GameApiIntegrationTest {

    private static final SecureRandom RANDOM = new SecureRandom();

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    GameRepository games;

    @Autowired
    GameMoveRepository moves;

    @Autowired
    MutableClock clock;

    static String newToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    record Response(int status, JsonNode body) {
        String code() {
            return body.path("code").asString();
        }
    }

    Response call(MockHttpServletRequestBuilder request, String token, Object body) throws Exception {
        if (token != null) {
            request.header("X-Player-Token", token);
        }
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(body instanceof String s ? s : json.writeValueAsString(body));
        }
        MvcResult result = mvc.perform(request).andReturn();
        String content = result.getResponse().getContentAsString();
        return new Response(result.getResponse().getStatus(), content.isEmpty() ? json.nullNode() : json.readTree(content));
    }

    JsonNode createLocal(String token) throws Exception {
        Response r = call(post("/api/games"), token, java.util.Map.of("mode", "LOCAL", "whiteName", "Alice", "blackName", "Bob"));
        assertThat(r.status()).isEqualTo(201);
        return r.body();
    }

    /** The version a well-behaved client would send: the one stored now. Stale-version cases build their own body. */
    long versionOf(String gameId) {
        return games.findById(UUID.fromString(gameId)).map(Game::getVersion).orElse(0L);
    }

    Response move(String gameId, String token, String uci, int expectedPly) throws Exception {
        return call(post("/api/games/{id}/moves", gameId), token,
                java.util.Map.of("uci", uci, "expectedPly", expectedPly, "expectedVersion", versionOf(gameId)));
    }

    Response undo(String gameId, String token, int expectedPly) throws Exception {
        return call(post("/api/games/{id}/undo", gameId), token,
                java.util.Map.of("expectedPly", expectedPly, "expectedVersion", versionOf(gameId)));
    }

    JsonNode playAll(String gameId, String token, String... ucis) throws Exception {
        JsonNode state = call(get("/api/games/{id}", gameId), token, null).body();
        for (String uci : ucis) {
            Response r = move(gameId, token, uci, state.path("ply").asInt());
            assertThat(r.status()).as("move %s: %s", uci, r.body()).isEqualTo(200);
            state = r.body();
        }
        return state;
    }

    @Nested
    class CreatingAndPersisting {

        @Test
        void createsAGameAtTheStartingPosition() throws Exception {
            String token = newToken();
            JsonNode game = createLocal(token);
            assertThat(game.path("fen").asString()).isEqualTo("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
            assertThat(game.path("status").asString()).isEqualTo("ACTIVE");
            assertThat(game.path("white").path("name").asString()).isEqualTo("Alice");
            assertThat(game.path("yourColors")).hasSize(2);
            assertThat(game.path("sideToMove").asString()).isEqualTo("WHITE");
        }

        @Test
        void savesMovesAndRestoresTheGameFromTheDatabase() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            playAll(id, token, "e2e4", "e7e5", "g1f3", "b8c6", "f1b5");

            JsonNode restored = call(get("/api/games/{id}", id), token, null).body();
            assertThat(restored.path("ply").asInt()).isEqualTo(5);
            assertThat(restored.path("fen").asString())
                    .isEqualTo("r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3");
            List<String> sans = new ArrayList<>();
            restored.path("moves").forEach(m -> sans.add(m.path("san").asString()));
            assertThat(sans).containsExactly("e4", "e5", "Nf3", "Nc6", "Bb5");

            List<GameMove> rows = moves.findByGameIdOrderByPlyAsc(UUID.fromString(id));
            assertThat(rows).extracting(GameMove::getPly).containsExactly(1, 2, 3, 4, 5);
            assertThat(games.findById(UUID.fromString(id)).orElseThrow().getPlyCount()).isEqualTo(5);
        }

        @Test
        void listsOnlyTheCallersGames() throws Exception {
            String mine = newToken();
            String theirs = newToken();
            String id = createLocal(mine).path("id").asString();
            createLocal(theirs);

            JsonNode list = call(get("/api/games"), mine, null).body();
            assertThat(list).hasSize(1);
            assertThat(list.get(0).path("id").asString()).isEqualTo(id);
        }
    }

    @Nested
    class Validation {

        @Test
        void rejectsIllegalMovesWithoutChangingTheGame() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();

            Response illegal = move(id, token, "e2e5", 0);
            assertThat(illegal.status()).isEqualTo(422);
            assertThat(illegal.code()).isEqualTo("ILLEGAL_MOVE");

            Response wrongTurn = move(id, token, "e7e5", 0);
            assertThat(wrongTurn.status()).isEqualTo(422);
            assertThat(wrongTurn.code()).isEqualTo("WRONG_TURN");

            assertThat(moves.findByGameIdOrderByPlyAsc(UUID.fromString(id))).isEmpty();
        }

        @Test
        void reportsUnknownAndMalformedGameIds() throws Exception {
            String token = newToken();
            assertThat(call(get("/api/games/{id}", UUID.randomUUID()), token, null).status()).isEqualTo(404);
            assertThat(call(get("/api/games/not-a-uuid"), token, null).status()).isEqualTo(400);
            assertThat(move(UUID.randomUUID().toString(), token, "e2e4", 0).status()).isEqualTo(404);
        }

        @Test
        void rejectsMalformedRequests() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();

            assertThat(call(post("/api/games/{id}/moves", id), token, "{not json").code()).isEqualTo("MALFORMED_REQUEST");
            assertThat(call(post("/api/games/{id}/moves", id), token, "{\"uci\":\"e2e4\"}").code()).isEqualTo("VALIDATION_FAILED");
            assertThat(call(post("/api/games/{id}/moves", id), token, "{\"uci\":\"e2e4\",\"expectedPly\":-1}").status()).isEqualTo(400);
            assertThat(move(id, token, "e2", 0).code()).isEqualTo("MALFORMED_MOVE");
            assertThat(call(post("/api/games"), token, "{\"mode\":\"CHECKERS\"}").status()).isEqualTo(400);
            assertThat(call(post("/api/games"), token,
                    java.util.Map.of("mode", "COMPUTER", "computerLevel", 12)).code()).isEqualTo("VALIDATION_FAILED");
        }

        @Test
        void requiresAndChecksThePlayerToken() throws Exception {
            String owner = newToken();
            String id = createLocal(owner).path("id").asString();

            assertThat(move(id, null, "e2e4", 0).code()).isEqualTo("MISSING_PLAYER_TOKEN");
            assertThat(move(id, "short", "e2e4", 0).code()).isEqualTo("INVALID_PLAYER_TOKEN");

            // Someone else's game looks the same as one that does not exist.
            Response stranger = move(id, newToken(), "e2e4", 0);
            assertThat(stranger.status()).isEqualTo(404);
        }

        @Test
        void rejectsMovesAfterTheGameHasEnded() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            JsonNode finished = playAll(id, token, "f2f3", "e7e5", "g2g4", "d8h4");
            assertThat(finished.path("status").asString()).isEqualTo("FINISHED");
            assertThat(finished.path("result").asString()).isEqualTo("BLACK_WIN");
            assertThat(finished.path("termination").asString()).isEqualTo("CHECKMATE");

            Response after = move(id, token, "a2a3", 4);
            assertThat(after.status()).isEqualTo(409);
            assertThat(after.code()).isEqualTo("GAME_FINISHED");
        }
    }

    @Nested
    class StaleAndConcurrentRequests {

        @Test
        void rejectsMovesBasedOnAnOutdatedPosition() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            playAll(id, token, "e2e4", "e7e5");

            Response stale = move(id, token, "g1f3", 1);
            assertThat(stale.status()).isEqualTo(409);
            assertThat(stale.code()).isEqualTo("STALE_STATE");
        }

        @Test
        void rejectsAMoveForAPositionThatWasUndoneAndReplayedToTheSamePly() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            JsonNode afterE4 = move(id, token, "e2e4", 0).body();
            long seenVersion = afterE4.path("version").asLong();

            // Elsewhere (another tab), the move is taken back and a different one is played: same ply, new position.
            assertThat(undo(id, token, 1).status()).isEqualTo(200);
            JsonNode afterD4 = move(id, token, "d2d4", 0).body();
            assertThat(afterD4.path("ply").asInt()).isEqualTo(1);
            assertThat(afterD4.path("version").asLong()).isGreaterThan(seenVersion);

            // The first tab still believes 1. e4 was played. Its ply matches, but its version does not.
            Response stale = call(post("/api/games/{id}/moves", id), token,
                    java.util.Map.of("uci", "e7e5", "expectedPly", 1, "expectedVersion", seenVersion));
            assertThat(stale.status()).isEqualTo(409);
            assertThat(stale.code()).isEqualTo("STALE_STATE");

            Response current = call(post("/api/games/{id}/moves", id), token,
                    java.util.Map.of("uci", "d7d5", "expectedPly", 1, "expectedVersion", afterD4.path("version").asLong()));
            assertThat(current.status()).isEqualTo(200);
        }

        @Test
        void treatsARetriedMoveAsIdempotent() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            assertThat(move(id, token, "e2e4", 0).status()).isEqualTo(200);

            Response retry = move(id, token, "e2e4", 0);
            assertThat(retry.status()).isEqualTo(200);
            assertThat(retry.body().path("ply").asInt()).isEqualTo(1);
            assertThat(moves.findByGameIdOrderByPlyAsc(UUID.fromString(id))).hasSize(1);
        }

        @Test
        void onlyOneOfManySimultaneousMovesIsApplied() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            String[] candidates = {"e2e4", "d2d4", "c2c4", "g1f3", "b1c3", "g2g3"};

            ExecutorService pool = Executors.newFixedThreadPool(candidates.length);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<Response>> results = new ArrayList<>();
            for (String uci : candidates) {
                Callable<Response> task = () -> {
                    start.await();
                    return move(id, token, uci, 0);
                };
                results.add(pool.submit(task));
            }
            start.countDown();
            int ok = 0;
            int conflicts = 0;
            for (Future<Response> f : results) {
                Response r = f.get();
                if (r.status() == 200) {
                    ok++;
                } else {
                    assertThat(r.status()).isEqualTo(409);
                    assertThat(r.code()).isIn("STALE_STATE", "CONCURRENT_UPDATE");
                    conflicts++;
                }
            }
            pool.shutdown();

            assertThat(ok).isEqualTo(1);
            assertThat(conflicts).isEqualTo(candidates.length - 1);
            assertThat(moves.findByGameIdOrderByPlyAsc(UUID.fromString(id))).hasSize(1);
            assertThat(games.findById(UUID.fromString(id)).orElseThrow().getPlyCount()).isEqualTo(1);
        }

        @Test
        void optimisticLockRejectsAWriteBasedOnAStaleVersion() throws Exception {
            String token = newToken();
            UUID id = UUID.fromString(createLocal(token).path("id").asString());
            Game stale = games.findById(id).orElseThrow();
            move(id.toString(), token, "e2e4", 0);

            stale.setCurrentFen("8/8/8/8/8/8/8/8 w - - 0 1");
            assertThatThrownBy(() -> games.saveAndFlush(stale)).isInstanceOf(ObjectOptimisticLockingFailureException.class);
            assertThat(games.findById(id).orElseThrow().getPlyCount()).isEqualTo(1);
        }
    }

    @Nested
    class UndoAndDraws {

        @Test
        void undoRestoresPositionTurnCastlingRightsAndRepetitionHistory() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            JsonNode before = playAll(id, token, "e2e4", "e7e5", "e1e2");
            assertThat(before.path("fen").asString()).contains(" b kq ");

            Response undone = undo(id, token, 3);
            assertThat(undone.status()).isEqualTo(200);
            assertThat(undone.body().path("fen").asString())
                    .isEqualTo("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2");
            assertThat(undone.body().path("sideToMove").asString()).isEqualTo("WHITE");
            assertThat(moves.findByGameIdOrderByPlyAsc(UUID.fromString(id))).hasSize(2);
        }

        @Test
        void threefoldRepetitionIsClaimedFromStoredHistory() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            JsonNode state = playAll(id, token, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1");
            assertThat(state.path("threefoldClaimable").asBoolean()).isFalse();
            assertThat(call(post("/api/games/{id}/draw/claim", id), token, null).code()).isEqualTo("DRAW_NOT_CLAIMABLE");

            // Undo and replay the same move: the repetition count is rebuilt from the database, not from memory.
            undo(id, token, 7);
            state = playAll(id, token, "f3g1", "f6g8");
            assertThat(state.path("threefoldClaimable").asBoolean()).isTrue();

            JsonNode drawn = call(post("/api/games/{id}/draw/claim", id), token, null).body();
            assertThat(drawn.path("result").asString()).isEqualTo("DRAW");
            assertThat(drawn.path("termination").asString()).isEqualTo("THREEFOLD_REPETITION");
        }

        @Test
        void drawOfferMustBeAcceptedByTheOtherSide() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            call(post("/api/games/{id}/draw/offer", id), token, java.util.Map.of("color", "WHITE"));

            assertThat(call(post("/api/games/{id}/draw/accept", id), token, java.util.Map.of("color", "WHITE")).code())
                    .isEqualTo("NO_DRAW_OFFER");
            JsonNode drawn = call(post("/api/games/{id}/draw/accept", id), token, java.util.Map.of("color", "BLACK")).body();
            assertThat(drawn.path("termination").asString()).isEqualTo("DRAW_AGREEMENT");
        }

        @Test
        void resignationEndsTheGameForTheResigningSide() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            JsonNode resigned = call(post("/api/games/{id}/resign", id), token, java.util.Map.of("color", "BLACK")).body();
            assertThat(resigned.path("result").asString()).isEqualTo("WHITE_WIN");
            assertThat(resigned.path("termination").asString()).isEqualTo("RESIGNATION");
        }
    }

    @Nested
    class ComputerGames {

        @Test
        void undoTakesBackTheEngineReplyAndTheHumanMove() throws Exception {
            String token = newToken();
            JsonNode game = call(post("/api/games"), token, java.util.Map.of(
                    "mode", "COMPUTER", "playerName", "Pardhav", "color", "WHITE", "computerLevel", 3)).body();
            String id = game.path("id").asString();
            assertThat(game.path("black").path("computer").asBoolean()).isTrue();
            playAll(id, token, "e2e4", "c7c5");

            JsonNode undone = undo(id, token, 2).body();
            assertThat(undone.path("ply").asInt()).isZero();
            assertThat(undone.path("sideToMove").asString()).isEqualTo("WHITE");
        }

        @Test
        void humanResignsAsTheirOwnColour() throws Exception {
            String token = newToken();
            String id = call(post("/api/games"), token, java.util.Map.of(
                    "mode", "COMPUTER", "color", "BLACK", "computerLevel", 1)).body().path("id").asString();
            JsonNode resigned = call(post("/api/games/{id}/resign", id), token, null).body();
            assertThat(resigned.path("result").asString()).isEqualTo("WHITE_WIN");
        }
    }

    @Nested
    class Clocks {

        JsonNode createTimed(String token, int initialSeconds, int incrementSeconds) throws Exception {
            return call(post("/api/games"), token, java.util.Map.of("mode", "LOCAL",
                    "timeControl", java.util.Map.of("initialSeconds", initialSeconds, "incrementSeconds", incrementSeconds))).body();
        }

        @Test
        void chargesThinkingTimeAndAddsIncrementOnceBothSidesHaveMoved() throws Exception {
            String token = newToken();
            String id = createTimed(token, 180, 2).path("id").asString();
            playAll(id, token, "e2e4");
            clock.advance(Duration.ofSeconds(10));
            JsonNode afterBlack = playAll(id, token, "e7e5");
            // First moves are free: no time charged, no increment, and White's clock now runs.
            assertThat(afterBlack.path("clock").path("whiteMs").asLong()).isEqualTo(180_000);
            assertThat(afterBlack.path("clock").path("blackMs").asLong()).isEqualTo(180_000);
            assertThat(afterBlack.path("clock").path("running").asString()).isEqualTo("WHITE");

            clock.advance(Duration.ofSeconds(7));
            JsonNode afterWhite = playAll(id, token, "g1f3");
            assertThat(afterWhite.path("clock").path("whiteMs").asLong()).isEqualTo(180_000 - 7_000 + 2_000);
        }

        @Test
        void flagFallEndsTheGameAndRefreshDoesNotResetTheClock() throws Exception {
            String token = newToken();
            String id = createTimed(token, 60, 0).path("id").asString();
            playAll(id, token, "e2e4", "e7e5");
            clock.advance(Duration.ofSeconds(45));

            JsonNode refreshed = call(get("/api/games/{id}", id), token, null).body();
            assertThat(refreshed.path("clock").path("whiteMs").asLong()).isEqualTo(15_000);

            clock.advance(Duration.ofSeconds(16));
            Response late = move(id, token, "g1f3", 2);
            assertThat(late.status()).isEqualTo(200);
            assertThat(late.body().path("termination").asString()).isEqualTo("TIMEOUT");
            assertThat(late.body().path("result").asString()).isEqualTo("BLACK_WIN");
            assertThat(late.body().path("ply").asInt()).isEqualTo(2);
        }

        @Test
        void flagCheckIsIgnoredWhileTimeRemains() throws Exception {
            String token = newToken();
            String id = createTimed(token, 60, 0).path("id").asString();
            playAll(id, token, "e2e4", "e7e5");
            assertThat(call(post("/api/games/{id}/flag", id), token, null).body().path("status").asString()).isEqualTo("ACTIVE");
        }

        @Test
        void undoRestoresTheClocks() throws Exception {
            String token = newToken();
            String id = createTimed(token, 300, 0).path("id").asString();
            playAll(id, token, "e2e4", "e7e5");
            clock.advance(Duration.ofSeconds(20));
            playAll(id, token, "g1f3");
            JsonNode undone = undo(id, token, 3).body();
            assertThat(undone.path("clock").path("whiteMs").asLong()).isEqualTo(300_000);
        }
    }

    @Nested
    class OnlineRooms {

        @Test
        void secondPlayerJoinsAndEachSideMayOnlyMoveTheirOwnPieces() throws Exception {
            String host = newToken();
            String guest = newToken();
            JsonNode created = call(post("/api/games"), host, java.util.Map.of("mode", "ONLINE", "playerName", "Host", "color", "WHITE")).body();
            String id = created.path("id").asString();
            String code = created.path("roomCode").asString();
            assertThat(created.path("status").asString()).isEqualTo("WAITING_FOR_OPPONENT");
            assertThat(move(id, host, "e2e4", 0).code()).isEqualTo("WAITING_FOR_OPPONENT");

            JsonNode joined = call(post("/api/rooms/{code}/join", code.toLowerCase()), guest, java.util.Map.of("playerName", "Guest")).body();
            assertThat(joined.path("status").asString()).isEqualTo("ACTIVE");
            assertThat(joined.path("yourColors").get(0).asString()).isEqualTo("BLACK");

            assertThat(move(id, guest, "e2e4", 0).code()).isEqualTo("NOT_YOUR_TURN");
            assertThat(move(id, host, "e2e4", 0).status()).isEqualTo(200);
            assertThat(move(id, host, "e7e5", 1).code()).isEqualTo("NOT_YOUR_TURN");
            assertThat(move(id, guest, "e7e5", 1).status()).isEqualTo(200);
            assertThat(undo(id, host, 2).code())
                    .isEqualTo("UNDO_NOT_ALLOWED");
        }

        @Test
        void rejectsThirdPlayersAndUnknownRoomsButAllowsRejoining() throws Exception {
            String host = newToken();
            String guest = newToken();
            String code = call(post("/api/games"), host, java.util.Map.of("mode", "ONLINE", "color", "BLACK")).body()
                    .path("roomCode").asString();
            call(post("/api/rooms/{code}/join", code), guest, null);

            assertThat(call(post("/api/rooms/{code}/join", code), newToken(), null).code()).isEqualTo("ROOM_FULL");
            assertThat(call(post("/api/rooms/{code}/join", code), guest, null).status()).isEqualTo(200);
            assertThat(call(post("/api/rooms/{code}/join", "ZZZZZZ"), guest, null).status()).isEqualTo(404);
            assertThat(call(post("/api/rooms/{code}/join", "bad!"), guest, null).status()).isEqualTo(400);
        }

        @Test
        void resignationIsAttributedByTokenNotByRequestBody() throws Exception {
            String host = newToken();
            String guest = newToken();
            JsonNode created = call(post("/api/games"), host, java.util.Map.of("mode", "ONLINE", "color", "WHITE")).body();
            call(post("/api/rooms/{code}/join", created.path("roomCode").asString()), guest, null);

            // The guest (Black) cannot resign on White's behalf by naming White in the body.
            JsonNode result = call(post("/api/games/{id}/resign", created.path("id").asString()), guest,
                    java.util.Map.of("color", "WHITE")).body();
            assertThat(result.path("result").asString()).isEqualTo("WHITE_WIN");
        }
    }

    @Nested
    class Privacy {

        @Test
        void gamesAndTheirPgnAreVisibleOnlyToTheirPlayers() throws Exception {
            String owner = newToken();
            String stranger = newToken();
            String id = createLocal(owner).path("id").asString();
            move(id, owner, "e2e4", 0);

            assertThat(call(get("/api/games/{id}", id), owner, null).status()).isEqualTo(200);
            // A stranger gets the same answer as for a game that does not exist.
            Response other = call(get("/api/games/{id}", id), stranger, null);
            assertThat(other.status()).isEqualTo(404);
            assertThat(call(get("/api/games/{id}", id), null, null).status()).isEqualTo(401);
            assertThat(call(get("/api/games/{id}/pgn", id), stranger, null).status()).isEqualTo(404);
            assertThat(call(get("/api/games/{id}/legal-moves", id), stranger, null).status()).isEqualTo(404);
            assertThat(call(post("/api/games/{id}/flag", id), stranger, null).status()).isEqualTo(404);
        }

        @Test
        void aRetryOfTheLastMoveDoesNotLeakTheGameToAStranger() throws Exception {
            String owner = newToken();
            String id = createLocal(owner).path("id").asString();
            move(id, owner, "e2e4", 0);
            // Same body the owner's retry would send, but another token: no game data comes back.
            Response stranger = move(id, newToken(), "e2e4", 0);
            assertThat(stranger.status()).isEqualTo(404);
            assertThat(stranger.body().has("moves")).isFalse();
        }

        @Test
        void onlyThePlayerWhoMadeAMoveGetsTheRetryAnswerForIt() throws Exception {
            String host = newToken();
            String guest = newToken();
            String id = onlineGame(host, guest);
            assertThat(move(id, host, "e2e4", 0).status()).isEqualTo(200);
            // The guest replays White's move as if it were a retry: it is stale, not a success.
            Response replay = move(id, guest, "e2e4", 0);
            assertThat(replay.status()).isEqualTo(409);
            assertThat(replay.code()).isEqualTo("STALE_STATE");
            assertThat(move(id, host, "e2e4", 0).status()).isEqualTo(200);
        }

        @Test
        void strangersCannotChangeAGameAndTheGameIsUnchanged() throws Exception {
            String owner = newToken();
            String stranger = newToken();
            String id = createLocal(owner).path("id").asString();
            move(id, owner, "e2e4", 0);
            long before = versionOf(id);

            assertThat(move(id, stranger, "e7e5", 1).status()).isEqualTo(404);
            assertThat(undo(id, stranger, 1).status()).isEqualTo(404);
            for (String action : STRANGER_ACTIONS) {
                int status = call(post("/api/games/{id}/" + action, id), stranger, null).status();
                assertThat(status).as(action).isEqualTo(404);
            }
            assertThat(versionOf(id)).isEqualTo(before);
            JsonNode game = call(get("/api/games/{id}", id), owner, null).body();
            assertThat(game.path("status").asString()).isEqualTo("ACTIVE");
            assertThat(game.path("ply").asInt()).isEqualTo(1);
        }

        static final List<String> STRANGER_ACTIONS = List.of("resign", "draw/offer", "draw/accept", "draw/decline",
                "draw/claim", "flag", "rematch", "rematch/decline");

        @Test
        void aFinishedGameAnswersStrangersWithTheSame404AsAMissingOne() throws Exception {
            String owner = newToken();
            String id = createLocal(owner).path("id").asString();
            call(post("/api/games/{id}/resign", id), owner, null);
            for (String action : STRANGER_ACTIONS) {
                assertThat(call(post("/api/games/{id}/" + action, id), newToken(), null).status()).as(action).isEqualTo(404);
            }
        }

        @Test
        void aStrangerCannotTriggerOrReadAFlagFall() throws Exception {
            String owner = newToken();
            String id = call(post("/api/games"), owner, java.util.Map.of("mode", "LOCAL",
                    "timeControl", java.util.Map.of("initialSeconds", 60, "incrementSeconds", 0))).body().path("id").asString();
            move(id, owner, "e2e4", 0);
            move(id, owner, "e7e5", 1);
            clock.advance(Duration.ofSeconds(61)); // White has run out of time, but nobody has asked yet.
            long before = versionOf(id);
            for (String action : STRANGER_ACTIONS) {
                assertThat(call(post("/api/games/{id}/" + action, id), newToken(), null).status()).as(action).isEqualTo(404);
            }
            assertThat(versionOf(id)).isEqualTo(before);
            assertThat(call(post("/api/games/{id}/flag", id), owner, null).body().path("termination").asString()).isEqualTo("TIMEOUT");
        }

        @Test
        void aRoomCodeRevealsOnlyWhatIsNeededToJoin() throws Exception {
            String host = newToken();
            JsonNode created = call(post("/api/games"), host, java.util.Map.of("mode", "ONLINE", "playerName", "Host", "color", "WHITE")).body();
            String code = created.path("roomCode").asString();

            JsonNode open = call(get("/api/rooms/{code}", code), newToken(), null).body();
            assertThat(open.path("hostName").asString()).isEqualTo("Host");
            assertThat(open.path("openSeat").asString()).isEqualTo("BLACK");
            assertThat(open.path("seated").asBoolean()).isFalse();
            assertThat(open.path("gameId").isNull()).isTrue();
            assertThat(open.has("moves")).isFalse();
            assertThat(open.has("fen")).isFalse();

            // The host's own link leads back to the game.
            JsonNode mine = call(get("/api/rooms/{code}", code), host, null).body();
            assertThat(mine.path("gameId").asString()).isEqualTo(created.path("id").asString());

            // After the game starts a stranger learns only that the room is full.
            String guest = newToken();
            call(post("/api/rooms/{code}/join", code), guest, null);
            move(created.path("id").asString(), host, "e2e4", 0);
            JsonNode full = call(get("/api/rooms/{code}", code), newToken(), null).body();
            assertThat(full.path("status").asString()).isEqualTo("ACTIVE");
            assertThat(full.path("openSeat").isNull()).isTrue();
            assertThat(full.path("hostName").isNull()).isTrue();
            assertThat(full.path("gameId").isNull()).isTrue();
            assertThat(full.has("moves")).isFalse();
        }

        @Test
        void movesAndUndoMustCarryTheGameVersion() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            assertThat(call(post("/api/games/{id}/moves", id), token, java.util.Map.of("uci", "e2e4", "expectedPly", 0)).status())
                    .isEqualTo(400);
            move(id, token, "e2e4", 0);
            assertThat(call(post("/api/games/{id}/undo", id), token, java.util.Map.of("expectedPly", 1)).status()).isEqualTo(400);
            assertThat(versionOf(id)).isEqualTo(call(get("/api/games/{id}", id), token, null).body().path("version").asLong());
        }

        @Test
        void badInputGetsAClientErrorNotAServerError() throws Exception {
            String token = newToken();
            assertThat(call(post("/api/games"), token, java.util.Map.of("mode", "LOCAL", "whiteName", "a\u0000b")).code())
                    .isEqualTo("VALIDATION_FAILED");
            assertThat(call(post("/api/games"), token, java.util.Map.of("mode", "LOCAL", "whiteName", "evil\u202Eeman")).code())
                    .isEqualTo("VALIDATION_FAILED");
            String id = createLocal(token).path("id").asString();
            MvcResult wrongType = mvc.perform(post("/api/games/{id}/moves", id).header("X-Player-Token", token)
                    .contentType(MediaType.TEXT_PLAIN).content("e2e4")).andReturn();
            assertThat(wrongType.getResponse().getStatus()).isEqualTo(415);
            MvcResult wrongAccept = mvc.perform(get("/api/games/{id}/pgn", id).header("X-Player-Token", token)
                    .accept(MediaType.APPLICATION_JSON)).andReturn();
            assertThat(wrongAccept.getResponse().getStatus()).isEqualTo(406);
            MvcResult missing = mvc.perform(get("/api/games/{id}", UUID.randomUUID()).header("X-Player-Token", token)
                    .accept(MediaType.TEXT_HTML)).andReturn();
            assertThat(missing.getResponse().getStatus()).isEqualTo(404);
        }

        @Test
        void onlyThePlayerToMoveSeesAndMayUseADrawClaim() throws Exception {
            String host = newToken();
            String guest = newToken();
            String id = onlineGame(host, guest);
            String[] shuffle = {"g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"};
            for (int ply = 0; ply < shuffle.length; ply++) {
                assertThat(move(id, ply % 2 == 0 ? host : guest, shuffle[ply], ply).status()).isEqualTo(200);
            }
            // White (the host) is to move in a position that has now occurred three times.
            assertThat(call(get("/api/games/{id}", id), host, null).body().path("threefoldClaimable").asBoolean()).isTrue();
            assertThat(call(get("/api/games/{id}", id), guest, null).body().path("threefoldClaimable").asBoolean()).isFalse();
            assertThat(call(post("/api/games/{id}/draw/claim", id), guest, null).code()).isEqualTo("NOT_YOUR_TURN");
        }

        @Test
        void aDrawCannotBeClaimedOnTheComputersTurn() throws Exception {
            String token = newToken();
            String id = call(post("/api/games"), token, java.util.Map.of("mode", "COMPUTER", "color", "WHITE", "computerLevel", 1))
                    .body().path("id").asString();
            JsonNode state = playAll(id, token, "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1");
            // Black (the computer) is to move in a position seen for the third time.
            assertThat(state.path("threefoldClaimable").asBoolean()).isFalse();
            assertThat(call(post("/api/games/{id}/draw/claim", id), token, null).code()).isEqualTo("NOT_YOUR_TURN");
            assertThat(call(get("/api/games/{id}", id), token, null).body().path("status").asString()).isEqualTo("ACTIVE");
        }

        @Test
        void aDrawOfferStandsUntilTheOpponentAnswersOrMoves() throws Exception {
            String host = newToken();
            String guest = newToken();
            String id = onlineGame(host, guest);
            call(post("/api/games/{id}/draw/offer", id), host, null);
            assertThat(move(id, host, "e2e4", 0).body().path("drawOfferedBy").asString()).isEqualTo("WHITE");
            assertThat(move(id, guest, "e7e5", 1).body().path("drawOfferedBy").isNull()).isTrue();
        }

        private String onlineGame(String host, String guest) throws Exception {
            JsonNode created = call(post("/api/games"), host, java.util.Map.of("mode", "ONLINE", "playerName", "Host", "color", "WHITE")).body();
            call(post("/api/rooms/{code}/join", created.path("roomCode").asString()), guest, null);
            return created.path("id").asString();
        }
    }

    @Nested
    class Rematch {

        private String[] finishedOnlineGame(String host, String guest) throws Exception {
            JsonNode created = call(post("/api/games"), host, java.util.Map.of("mode", "ONLINE", "playerName", "Host", "color", "WHITE",
                    "timeControl", java.util.Map.of("initialSeconds", 180, "incrementSeconds", 2))).body();
            String id = created.path("id").asString();
            call(post("/api/rooms/{code}/join", created.path("roomCode").asString()), guest, java.util.Map.of("playerName", "Guest"));
            assertThat(call(post("/api/games/{id}/resign", id), guest, null).status()).isEqualTo(200);
            return new String[] {id};
        }

        @Test
        void bothPlayersMustAgreeAndColoursAreSwapped() throws Exception {
            String host = newToken();
            String guest = newToken();
            String id = finishedOnlineGame(host, guest)[0];

            JsonNode asked = call(post("/api/games/{id}/rematch", id), host, null).body();
            assertThat(asked.path("rematchOfferedBy").asString()).isEqualTo("WHITE");
            assertThat(asked.path("rematchGameId").isNull()).isTrue();
            // Asking twice changes nothing; strangers cannot ask.
            assertThat(call(post("/api/games/{id}/rematch", id), host, null).body().path("rematchGameId").isNull()).isTrue();
            assertThat(call(post("/api/games/{id}/rematch", id), newToken(), null).status()).isEqualTo(404);
            // The requester cannot decline their own request.
            assertThat(call(post("/api/games/{id}/rematch/decline", id), host, null).code()).isEqualTo("NO_REMATCH_OFFER");

            JsonNode accepted = call(post("/api/games/{id}/rematch", id), guest, null).body();
            String nextId = accepted.path("rematchGameId").asString();
            assertThat(nextId).isNotBlank();
            assertThat(accepted.path("status").asString()).isEqualTo("FINISHED");
            assertThat(accepted.path("result").asString()).isEqualTo("WHITE_WIN");

            JsonNode next = call(get("/api/games/{id}", nextId), guest, null).body();
            assertThat(next.path("status").asString()).isEqualTo("ACTIVE");
            assertThat(next.path("white").path("name").asString()).isEqualTo("Guest");
            assertThat(next.path("black").path("name").asString()).isEqualTo("Host");
            assertThat(next.path("yourColors").get(0).asString()).isEqualTo("WHITE");
            assertThat(next.path("clock").path("initialMs").asLong()).isEqualTo(180_000);
            assertThat(move(nextId, guest, "e2e4", 0).status()).isEqualTo(200);
        }

        @Test
        void aDeclinedRematchCannotBeForced() throws Exception {
            String host = newToken();
            String guest = newToken();
            String id = finishedOnlineGame(host, guest)[0];
            call(post("/api/games/{id}/rematch", id), host, null);
            JsonNode declined = call(post("/api/games/{id}/rematch/decline", id), guest, null).body();
            assertThat(declined.path("rematchDeclined").asBoolean()).isTrue();
            assertThat(call(post("/api/games/{id}/rematch", id), host, null).code()).isEqualTo("REMATCH_DECLINED");
        }

        @Test
        void onlyFinishedOnlineGamesCanBeRematched() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            assertThat(call(post("/api/games/{id}/rematch", id), token, null).code()).isEqualTo("REMATCH_NOT_AVAILABLE");
        }
    }

    @Nested
    class ExportAndStats {

        @Test
        void exportsPgn() throws Exception {
            String token = newToken();
            String id = createLocal(token).path("id").asString();
            playAll(id, token, "f2f3", "e7e5", "g2g4", "d8h4");

            MvcResult result = mvc.perform(get("/api/games/{id}/pgn", id).header("X-Player-Token", token)).andReturn();
            String pgn = result.getResponse().getContentAsString();
            assertThat(result.getResponse().getHeader("Content-Disposition")).contains("attachment");
            assertThat(pgn).contains("[White \"Alice\"]", "[Result \"0-1\"]", "[Termination \"Checkmate\"]");
            assertThat(pgn).contains("1. f3 e5 2. g4 Qh4# 0-1");
        }

        @Test
        void computesStatisticsFromStoredGames() throws Exception {
            String token = newToken();
            String won = call(post("/api/games"), token, java.util.Map.of("mode", "COMPUTER", "color", "WHITE", "computerLevel", 1))
                    .body().path("id").asString();
            playAll(won, token, "e2e4", "f7f6", "d2d4", "g7g5", "d1h5");
            String lost = call(post("/api/games"), token, java.util.Map.of("mode", "COMPUTER", "color", "WHITE", "computerLevel", 1))
                    .body().path("id").asString();
            call(post("/api/games/{id}/resign", lost), token, null);
            createLocal(token);

            JsonNode stats = call(get("/api/stats"), token, null).body();
            assertThat(stats.path("totalGames").asInt()).isEqualTo(3);
            assertThat(stats.path("activeGames").asInt()).isEqualTo(1);
            assertThat(stats.path("vsComputer").path("wins").asInt()).isEqualTo(1);
            assertThat(stats.path("vsComputer").path("losses").asInt()).isEqualTo(1);
        }
    }
}
