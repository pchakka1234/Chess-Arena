-- Online rematch: who asked, whether it was declined, and the game it created. The original game is never changed
-- otherwise, so its moves and result stay exactly as played.
ALTER TABLE games ADD COLUMN rematch_offered_by VARCHAR(5);
ALTER TABLE games ADD COLUMN rematch_declined BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE games ADD COLUMN rematch_game_id UUID REFERENCES games (id);
