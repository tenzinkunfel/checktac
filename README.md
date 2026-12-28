# CheckTac

An interactive 3×3 Tic-Tac-Toe game with a real chess-tactics minimax engine, live evaluation bar, move grading (`!!`, `!`, `★`, `✓`, `?!`, `?`, `??`), time controls, and smooth Anime.js animations.

## Features

- **Chess-tactics engine (`engine.js`)**
  - **Classic mode:** Exact memoized minimax solver with Mate-in-N (`+M1`, `-M3`), Check / Fork detection, automatic **Stalemate** (deadlocked board with empty squares remaining), and **Draw**.
  - **Threefold mode:** Max 3 pieces per side (oldest piece lifts as you place a 4th) with **Threefold Repetition** draw detection.
  - **Move classifications:** `!!` Brilliant, `!` Great, `★` Best, `✓` Good, `?!` Inaccuracy, `?` Mistake, `??` Blunder, `#` Checkmate, and `½` Stalemate / Draw.
  - **Accuracy %** and plain-language coach explanations for every move.
- **Difficulty levels**
  - `Casual`, `Club`, and `Master` (Classic: trap-maximizing unbeatable minimax; Threefold: depth-9 alpha-beta search).
- **Time controls**
  - `No limit`, `Rapid` (`30s + 3s`), `Blitz` (`10s + 1s`), and `Bullet` (`5s`) with live dual clocks and flag-fall detection.
- **Animations & audio**
  - Powered by a locally bundled [Anime.js](https://animejs.com/) build (`vendor/anime.umd.min.js`) — works 100% offline.
  - Procedural Web Audio API sound effects (`audio.js`) with a mute toggle.
- **Review & controls**
  - Move history replay (`←`/`→`), `Undo` (`Z`), `Hint` (`H`), `Draw` offer, `New game` (`R`), and numpad play (`1–9`).

## Play locally

Open `index.html` directly in any modern browser, or serve the folder over HTTP:

```bash
python -m http.server 8765
```
