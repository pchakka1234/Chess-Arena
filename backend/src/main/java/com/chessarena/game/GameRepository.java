package com.chessarena.game;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface GameRepository extends JpaRepository<Game, UUID> {

    Optional<Game> findByRoomCode(String roomCode);

    @Query("""
            select g from Game g
            where g.whitePlayerHash = :hash or g.blackPlayerHash = :hash
            order by g.updatedAt desc
            """)
    List<Game> findForPlayer(@Param("hash") String playerHash, Pageable page);
}
