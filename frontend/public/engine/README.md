# Stockfish engine files

`stockfish-19-lite-single.js` and `stockfish-19-lite-single.wasm` are the unmodified
"lite, single-threaded" build of [Stockfish.js](https://github.com/nmrugg/stockfish.js) v19.0.2
(npm package `stockfish@19.0.2`), a WebAssembly port of the [Stockfish](https://stockfishchess.org)
chess engine. They run inside a Web Worker in the player's browser.

Copyright notices are kept unchanged in the files: Stockfish.js is (c) Chess.com, LLC and contributors
(maintained by Nathan Rugg), and Stockfish is (c) the Stockfish developers (see the AUTHORS file in its repository).

Stockfish and Stockfish.js are free software licensed under the GNU General Public License v3;
see `COPYING.txt`. The corresponding source code for this exact build, including the modified Stockfish C++
sources and the Emscripten build scripts, is the `v19.0.2` tag of Stockfish.js:
https://github.com/nmrugg/stockfish.js/tree/v19.0.2 (checked to exist on 2026-12-13). The same release is
published on npm as `stockfish@19.0.2`. Upstream Stockfish is at https://github.com/official-stockfish/Stockfish.
The embedded evaluation network is `nn-61e7af4bb97d` (https://tests.stockfishchess.org/nns), as named in the
header of `stockfish-19-lite-single.js`.

Chess Arena does not modify, recompile or link these files. It loads them as a separate program in a Web
Worker and talks to it over the UCI text protocol, so the rest of Chess Arena is not a derivative work.
