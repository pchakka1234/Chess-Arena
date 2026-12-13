# Opening names

`a.tsv` to `e.tsv` are copied unchanged from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
(fetched 13 December 2026). The upstream README states: "As a collection of facts, this data set is in the public
domain" and dedicates it under CC0 1.0.

`scripts/build-openings.mjs` turns them into `public/openings.json`, keyed by position (EPD: the first four FEN
fields), so an opening is recognised however its moves were ordered.
