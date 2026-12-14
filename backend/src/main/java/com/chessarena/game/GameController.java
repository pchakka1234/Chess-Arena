package com.chessarena.game;

import com.chessarena.chess.ChessRules;
import com.chessarena.game.dto.ColorActionRequest;
import com.chessarena.game.dto.CreateGameRequest;
import com.chessarena.game.dto.ExpectedPlyRequest;
import com.chessarena.game.dto.GameSummary;
import com.chessarena.game.dto.GameView;
import com.chessarena.game.dto.JoinRoomRequest;
import com.chessarena.game.dto.MoveRequest;
import com.chessarena.game.dto.RoomView;
import com.chessarena.player.PlayerTokens;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
@Validated
public class GameController {

    private final GameService service;
    private final GameViews views;
    private final ChessRules rules;

    public GameController(GameService service, GameViews views, ChessRules rules) {
        this.service = service;
        this.views = views;
        this.rules = rules;
    }

    @PostMapping("/games")
    @ResponseStatus(HttpStatus.CREATED)
    public GameView create(@Valid @RequestBody CreateGameRequest request,
                           @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.create(request, hash), hash);
    }

    @GetMapping("/games")
    public List<GameSummary> list(@RequestHeader(PlayerTokens.HEADER) String token,
                                  @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        String hash = PlayerTokens.hash(token);
        return service.gamesFor(hash, limit).stream().map(g -> views.summary(g, hash)).toList();
    }

    @GetMapping("/games/{id}")
    public GameView get(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.getForPlayer(id, hash), hash);
    }

    @GetMapping("/games/{id}/legal-moves")
    public List<String> legalMoves(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        Game game = service.getForPlayer(id, PlayerTokens.hash(token));
        return game.isActive() ? rules.legalMovesUci(game.getCurrentFen()) : List.of();
    }

    @PostMapping("/games/{id}/moves")
    public GameView move(@PathVariable UUID id, @Valid @RequestBody MoveRequest request,
                         @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.move(id, request.uci(), request.expectedPly(), request.expectedVersion(), hash), hash);
    }

    @PostMapping("/games/{id}/undo")
    public GameView undo(@PathVariable UUID id, @Valid @RequestBody ExpectedPlyRequest request,
                         @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.undo(id, request.expectedPly(), request.expectedVersion(), hash), hash);
    }

    @PostMapping("/games/{id}/resign")
    public GameView resign(@PathVariable UUID id, @RequestBody(required = false) ColorActionRequest request,
                           @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.resign(id, colorOf(request), hash), hash);
    }

    @PostMapping("/games/{id}/draw/offer")
    public GameView offerDraw(@PathVariable UUID id, @RequestBody(required = false) ColorActionRequest request,
                              @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.offerDraw(id, colorOf(request), hash), hash);
    }

    @PostMapping("/games/{id}/draw/accept")
    public GameView acceptDraw(@PathVariable UUID id, @RequestBody(required = false) ColorActionRequest request,
                               @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.respondToDraw(id, colorOf(request), true, hash), hash);
    }

    @PostMapping("/games/{id}/draw/decline")
    public GameView declineDraw(@PathVariable UUID id, @RequestBody(required = false) ColorActionRequest request,
                                @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.respondToDraw(id, colorOf(request), false, hash), hash);
    }

    @PostMapping("/games/{id}/draw/claim")
    public GameView claimDraw(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.claimDraw(id, hash), hash);
    }

    @PostMapping("/games/{id}/flag")
    public GameView flag(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        service.getForPlayer(id, hash);
        return views.view(service.checkFlag(id), hash);
    }

    @PostMapping("/games/{id}/rematch")
    public GameView requestRematch(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.requestRematch(id, hash), hash);
    }

    @PostMapping("/games/{id}/rematch/decline")
    public GameView declineRematch(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        return views.view(service.declineRematch(id, hash), hash);
    }

    @GetMapping(value = "/games/{id}/pgn", produces = "application/x-chess-pgn")
    public ResponseEntity<String> pgn(@PathVariable UUID id, @RequestHeader(PlayerTokens.HEADER) String token) {
        Game game = service.getForPlayer(id, PlayerTokens.hash(token));
        String pgn = PgnWriter.write(game, service.history(id));
        String filename = "chess-arena-" + id.toString().substring(0, 8) + ".pgn";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(filename).build().toString())
                .contentType(new MediaType("application", "x-chess-pgn", StandardCharsets.UTF_8))
                .body(pgn);
    }

    @GetMapping("/rooms/{code}")
    public RoomView room(@PathVariable @Pattern(regexp = "[A-Za-z0-9]{4,12}") String code,
                         @RequestHeader(value = PlayerTokens.HEADER, required = false) String token) {
        return views.room(service.findRoom(code), PlayerTokens.hashOrNull(token));
    }

    @PostMapping("/rooms/{code}/join")
    public GameView join(@PathVariable @Pattern(regexp = "[A-Za-z0-9]{4,12}") String code, @Valid @RequestBody(required = false) JoinRoomRequest request,
                         @RequestHeader(PlayerTokens.HEADER) String token) {
        String hash = PlayerTokens.hash(token);
        String name = request == null ? null : request.playerName();
        return views.view(service.joinRoom(code, name, hash), hash);
    }

    private static com.chessarena.chess.PieceColor colorOf(ColorActionRequest request) {
        return request == null ? null : request.color();
    }
}
