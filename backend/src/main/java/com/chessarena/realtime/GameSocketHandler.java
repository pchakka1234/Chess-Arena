package com.chessarena.realtime;

import com.chessarena.chess.PieceColor;
import com.chessarena.common.ApiException;
import com.chessarena.game.Game;
import com.chessarena.game.GameChangedEvent;
import com.chessarena.game.GameService;
import com.chessarena.game.GameViews;
import com.chessarena.player.PlayerTokens;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pushes game state to the players of a game. Commands (moves, resignations...) still go through the REST API so
 * that they share one validated, transactional code path; this socket only broadcasts the committed result and tracks
 * which players are connected.
 *
 * <p>Protocol: the client connects to {@code /ws/games/{id}} and sends {@code {"type":"hello","token":"..."}}. Nothing
 * is sent before that. If the token holds a seat in the game, the server sends the current {@code game}, then a
 * {@code game} message after every committed change and {@code presence} messages when a player connects or
 * disconnects. Any other token gets a {@code NOT_YOUR_GAME} error and the socket is closed.
 */
@Component
public class GameSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(GameSocketHandler.class);
    private static final int MAX_MESSAGE_LENGTH = 1024;
    private static final String GAME_ID = "gameId";
    private static final String SEATS = "seats";
    private static final String PLAYER = "playerHash";
    static final long HELLO_TIMEOUT_SECONDS = 10;
    private static final ScheduledExecutorService HELLO_DEADLINES = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread = new Thread(r, "ws-hello-deadline");
        thread.setDaemon(true);
        return thread;
    });

    private final GameService service;
    private final GameViews views;
    private final ObjectMapper json;
    private final Map<UUID, Set<WebSocketSession>> sessionsByGame = new ConcurrentHashMap<>();

    public GameSocketHandler(GameService service, GameViews views, ObjectMapper json) {
        this.service = service;
        this.views = views;
        this.json = json;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession rawSession) throws IOException {
        WebSocketSession session = new ConcurrentWebSocketSessionDecorator(rawSession, 5000, 256 * 1024);
        UUID gameId = parseGameId(rawSession);
        if (gameId == null) {
            rawSession.close(CloseStatus.BAD_DATA.withReason("Unknown game"));
            return;
        }
        // Existence is not checked here: a missing game and someone else's game must look the same, so both are refused
        // at "hello".
        rawSession.getAttributes().put(GAME_ID, gameId);
        rawSession.getAttributes().put(SEATS, EnumSet.noneOf(PieceColor.class));
        sessionsByGame.computeIfAbsent(gameId, id -> ConcurrentHashMap.newKeySet()).add(session);
        // Nothing is sent until the client proves with "hello" that it holds a seat in this game. A socket that never
        // does is closed after a short deadline, so idle unauthenticated connections can't pile up.
        HELLO_DEADLINES.schedule(() -> closeIfAnonymous(rawSession), HELLO_TIMEOUT_SECONDS, TimeUnit.SECONDS);
    }

    private static void closeIfAnonymous(WebSocketSession rawSession) {
        if (rawSession.isOpen() && rawSession.getAttributes().get(PLAYER) == null) {
            try {
                rawSession.close(CloseStatus.POLICY_VIOLATION.withReason("No hello received"));
            } catch (IOException e) {
                log.debug("Could not close an unauthenticated socket", e);
            }
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession rawSession, TextMessage message) throws IOException {
        if (message.getPayloadLength() > MAX_MESSAGE_LENGTH) {
            rawSession.close(CloseStatus.TOO_BIG_TO_PROCESS);
            return;
        }
        UUID gameId = (UUID) rawSession.getAttributes().get(GAME_ID);
        WebSocketSession session = find(gameId, rawSession);
        if (gameId == null || session == null) {
            return;
        }
        JsonNode node;
        try {
            node = json.readTree(message.getPayload());
        } catch (RuntimeException e) {
            send(session, Map.of("type", "error", "code", "MALFORMED_MESSAGE"));
            return;
        }
        String type = node.path("type").asString("");
        if ("hello".equals(type)) {
            String hash;
            try {
                hash = PlayerTokens.hash(node.path("token").asString(null));
            } catch (ApiException e) {
                send(session, Map.of("type", "error", "code", "INVALID_PLAYER_TOKEN"));
                rawSession.close(CloseStatus.POLICY_VIOLATION.withReason("Invalid player token"));
                return;
            }
            Game game;
            try {
                game = service.getForPlayer(gameId, hash);
            } catch (ApiException e) {
                game = null;
            }
            Set<PieceColor> seats = game == null ? Set.of() : service.seatsOf(game, hash);
            if (seats.isEmpty()) {
                send(session, Map.of("type", "error", "code", "NOT_YOUR_GAME"));
                rawSession.close(CloseStatus.POLICY_VIOLATION.withReason("Not a player in this game"));
                return;
            }
            @SuppressWarnings("unchecked")
            Set<PieceColor> stored = (Set<PieceColor>) rawSession.getAttributes().get(SEATS);
            stored.clear();
            stored.addAll(seats);
            rawSession.getAttributes().put(PLAYER, hash);
            send(session, Map.of("type", "game", "game", views.view(game, hash)));
            broadcastPresence(gameId);
        } else if ("ping".equals(type)) {
            send(session, Map.of("type", "pong"));
        } else {
            send(session, Map.of("type", "error", "code", "UNKNOWN_MESSAGE_TYPE"));
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession rawSession, CloseStatus status) {
        UUID gameId = (UUID) rawSession.getAttributes().get(GAME_ID);
        if (gameId == null) {
            return;
        }
        Set<WebSocketSession> sessions = sessionsByGame.get(gameId);
        if (sessions != null) {
            sessions.removeIf(s -> s.getId().equals(rawSession.getId()));
            if (sessions.isEmpty()) {
                sessionsByGame.remove(gameId, sessions);
            }
        }
        broadcastPresence(gameId);
    }

    /** Runs only after the transaction that changed the game has committed, so clients never see rolled-back state. */
    @TransactionalEventListener
    public void onGameChanged(GameChangedEvent event) {
        Set<WebSocketSession> sessions = sessionsByGame.get(event.gameId());
        if (sessions == null || sessions.isEmpty()) {
            return;
        }
        Game game = service.get(event.gameId());
        // Each player gets the view for their own seat (yourColors, canUndo), like a REST response.
        sessions.stream().filter(GameSocketHandler::authenticated).forEach(s ->
                send(s, Map.of("type", "game", "game", views.view(game, (String) s.getAttributes().get(PLAYER)))));
    }

    private void broadcastPresence(UUID gameId) {
        Set<WebSocketSession> sessions = sessionsByGame.getOrDefault(gameId, Set.of());
        boolean white = false;
        boolean black = false;
        for (WebSocketSession s : sessions) {
            @SuppressWarnings("unchecked")
            Set<PieceColor> seats = (Set<PieceColor>) s.getAttributes().get(SEATS);
            white |= seats != null && seats.contains(PieceColor.WHITE);
            black |= seats != null && seats.contains(PieceColor.BLACK);
        }
        Map<String, Object> message = Map.of("type", "presence", "white", white, "black", black);
        sessions.stream().filter(GameSocketHandler::authenticated).forEach(s -> send(s, message));
    }

    @SuppressWarnings("unchecked")
    private static boolean authenticated(WebSocketSession session) {
        Set<PieceColor> seats = (Set<PieceColor>) session.getAttributes().get(SEATS);
        return seats != null && !seats.isEmpty();
    }

    private WebSocketSession find(UUID gameId, WebSocketSession raw) {
        if (gameId == null) {
            return null;
        }
        return sessionsByGame.getOrDefault(gameId, Set.of()).stream()
                .filter(s -> s.getId().equals(raw.getId())).findFirst().orElse(null);
    }

    private void send(WebSocketSession session, Object payload) {
        if (!session.isOpen()) {
            return;
        }
        try {
            session.sendMessage(new TextMessage(json.writeValueAsString(payload)));
        } catch (IOException | RuntimeException e) {
            log.debug("Dropping message to closed socket {}", session.getId());
        }
    }

    private static UUID parseGameId(WebSocketSession session) {
        if (session.getUri() == null) {
            return null;
        }
        String path = session.getUri().getPath();
        try {
            return UUID.fromString(path.substring(path.lastIndexOf('/') + 1));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
