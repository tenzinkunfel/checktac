/**
 * CheckTac Tactics Engine
 * Exact minimax solver for Classic 3x3 and depth-limited alpha-beta solver
 * with Threefold Repetition for Decay/Threefold 3x3 mode.
 * Exposes window.CheckTacEngine in browsers and module.exports in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CheckTacEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows (rank 3, 2, 1)
    [0, 3, 6], [1, 4, 7], [2, 5, 8], // cols (file a, b, c)
    [0, 4, 8], [2, 4, 6],            // diagonals
  ];

  // Algebraic coordinates: row 0 = rank 3 (top), row 2 = rank 1 (bottom)
  const COORDS = ['a3', 'b3', 'c3', 'a2', 'b2', 'c2', 'a1', 'b1', 'c1'];

  const MATE_SCORE = 100;
  const THREEFOLD_MAX_PIECES = 3;
  const THREEFOLD_DEPTH = 6;

  const CLASSIFICATION_META = {
    brilliant:  { symbol: '!!', label: 'Brilliant',  color: '#1bb39a', score: 100, tier: 6 },
    great:      { symbol: '!',  label: 'Great',      color: '#5c9ce6', score: 100, tier: 5 },
    best:       { symbol: '★',  label: 'Best',       color: '#73b84b', score: 100, tier: 4 },
    good:       { symbol: '✓',  label: 'Good',       color: '#96b082', score: 86,  tier: 3 },
    inaccuracy: { symbol: '?!', label: 'Inaccuracy', color: '#e0a838', score: 62,  tier: 2 },
    mistake:    { symbol: '?',  label: 'Mistake',    color: '#e07b39', score: 34,  tier: 1 },
    blunder:    { symbol: '??', label: 'Blunder',    color: '#dc4a4a', score: 8,   tier: 0 },
    checkmate:  { symbol: '#',  label: 'Checkmate',  color: '#e6c25b', score: 100, tier: 7 },
    stalemate:  { symbol: '½',  label: 'Stalemate',  color: '#9b9ea8', score: 90,  tier: 3 },
  };

  function opponent(player) {
    return player === 'X' ? 'O' : 'X';
  }

  function coord(index) {
    return COORDS[index] || '?';
  }

  function emptyBoard() {
    return Array(9).fill(null);
  }

  function findWinner(board) {
    for (let i = 0; i < WIN_LINES.length; i++) {
      const [a, b, c] = WIN_LINES[i];
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], line: [a, b, c] };
      }
    }
    return null;
  }

  function emptySquares(board) {
    const out = [];
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) out.push(i);
    }
    return out;
  }

  /**
   * Returns immediate winning threats for `player`.
   * Each entry: { target, from: [idx1, idx2], line }
   * In Threefold mode, ignores threats that rely on the player's oldest piece
   * (since placing the winning 4th piece would lift that piece!).
   */
  function getImmediateThreats(board, player, mode = 'classic', queues = null) {
    const fadingIdx =
      mode === 'threefold' && queues && queues[player] && queues[player].length >= THREEFOLD_MAX_PIECES
        ? queues[player][0]
        : -1;

    const threats = [];
    const seenTargets = new Set();

    for (let i = 0; i < WIN_LINES.length; i++) {
      const line = WIN_LINES[i];
      let pCount = 0;
      let emptyIdx = -1;
      const from = [];
      let usesFading = false;

      for (let j = 0; j < 3; j++) {
        const idx = line[j];
        if (board[idx] === player) {
          if (idx === fadingIdx) {
            usesFading = true;
          } else {
            pCount++;
            from.push(idx);
          }
        } else if (board[idx] === null) {
          emptyIdx = idx;
        }
      }

      if (pCount === 2 && emptyIdx !== -1 && !usesFading) {
        if (!seenTargets.has(emptyIdx)) {
          seenTargets.add(emptyIdx);
          threats.push({ target: emptyIdx, from, line });
        }
      }
    }
    return threats;
  }

  /**
   * Counts remaining live winning lines for each player (Classic mode).
   */
  function countLiveLines(board, player) {
    const opp = opponent(player);
    let count = 0;
    for (let i = 0; i < WIN_LINES.length; i++) {
      const [a, b, c] = WIN_LINES[i];
      if (board[a] !== opp && board[b] !== opp && board[c] !== opp) {
        count++;
      }
    }
    return count;
  }

  /**
   * Detects terminal game state for either mode.
   */
  function getGameStatus(board, turn, mode = 'classic', queues = null, positionCounts = null) {
    const win = findWinner(board);
    if (win) {
      return {
        over: true,
        result: win.winner === 'X' ? '1-0' : '0-1',
        outcome: 'checkmate',
        winner: win.winner,
        line: win.line,
        label: 'Checkmate',
        reason: `${win.winner} completes ${win.line.map(coord).join('–')}`,
      };
    }

    if (mode === 'threefold' && positionCounts) {
      const key = threefoldKey(board, turn, queues);
      if ((positionCounts.get(key) || 0) >= 3) {
        return {
          over: true,
          result: '½-½',
          outcome: 'repetition',
          winner: null,
          line: null,
          label: 'Threefold Repetition',
          reason: 'Same board state reached three times',
        };
      }
    }

    if (mode === 'classic') {
      const empties = emptySquares(board);
      const xLive = countLiveLines(board, 'X');
      const oLive = countLiveLines(board, 'O');

      if (empties.length > 0 && xLive === 0 && oLive === 0) {
        return {
          over: true,
          result: '½-½',
          outcome: 'stalemate',
          winner: null,
          line: null,
          label: 'Stalemate',
          reason: 'Deadlocked position with no winning lines left',
        };
      }

      if (empties.length === 0) {
        return {
          over: true,
          result: '½-½',
          outcome: 'draw',
          winner: null,
          line: null,
          label: 'Draw',
          reason: 'Board filled with balanced play',
        };
      }
    }

    return {
      over: false,
      result: '*',
      outcome: 'ongoing',
      winner: null,
      line: null,
      label: `${turn} to move`,
      reason: '',
    };
  }

  function applyMove(board, queues, player, index, mode = 'classic') {
    const nextBoard = board.slice();
    const nextQueues = {
      X: queues && queues.X ? queues.X.slice() : [],
      O: queues && queues.O ? queues.O.slice() : [],
    };
    let removedIndex = -1;

    if (mode === 'threefold' && nextQueues[player].length >= THREEFOLD_MAX_PIECES) {
      removedIndex = nextQueues[player].shift();
      nextBoard[removedIndex] = null;
    }

    nextBoard[index] = player;
    nextQueues[player].push(index);

    return { board: nextBoard, queues: nextQueues, removedIndex };
  }

  function classicKey(board, turn) {
    let s = turn;
    for (let i = 0; i < 9; i++) {
      s += board[i] || '.';
    }
    return s;
  }

  function threefoldKey(board, turn, queues) {
    return `${turn}|${queues.X.join(',')}|${queues.O.join(',')}`;
  }

  // Exact memoized minimax cache for Classic 3x3 (from X's perspective: +X wins, -O wins, 0 draw)
  const classicMemo = new Map();

  function solveClassic(board, turn, depthFromStart) {
    const win = findWinner(board);
    if (win) {
      // Score magnitude decreases as depth grows so faster mates are strictly preferred
      return win.winner === 'X' ? MATE_SCORE - depthFromStart : -(MATE_SCORE - depthFromStart);
    }

    const empties = emptySquares(board);
    if (empties.length === 0) return 0;

    // Early dead-position draw shortcut
    if (countLiveLines(board, 'X') === 0 && countLiveLines(board, 'O') === 0) {
      return 0;
    }

    const key = classicKey(board, turn);
    const cached = classicMemo.get(key);
    if (cached !== undefined) {
      return cached;
    }

    let best = turn === 'X' ? -Infinity : Infinity;

    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      board[idx] = turn;
      const val = solveClassic(board, opponent(turn), depthFromStart + 1);
      board[idx] = null;

      if (turn === 'X') {
        if (val > best) best = val;
      } else {
        if (val < best) best = val;
      }
    }

    classicMemo.set(key, best);
    return best;
  }

  /**
   * Turn-aware heuristic for Threefold mode non-terminal leaf nodes (X positive, O negative).
   * Immediately detects mate-in-1 for the side to move so odd/even horizon artifacts vanish.
   */
  function heuristicThreefold(board, queues, turn, plyFromRoot) {
    const turnThreats = getImmediateThreats(board, turn, 'threefold', queues);
    if (turnThreats.length > 0) {
      // Side to move wins immediately on the very next ply!
      return turn === 'X' ? MATE_SCORE - (plyFromRoot + 1) : -(MATE_SCORE - (plyFromRoot + 1));
    }

    const opp = opponent(turn);
    const oppThreats = getImmediateThreats(board, opp, 'threefold', queues);
    let score = 0;

    // Opponent having 2+ threats is a fork win unless side to move blocks both (impossible)
    if (oppThreats.length >= 2) {
      return opp === 'X' ? MATE_SCORE - (plyFromRoot + 2) : -(MATE_SCORE - (plyFromRoot + 2));
    }
    if (oppThreats.length === 1) {
      score += opp === 'X' ? 6 : -6;
    }

    // Center & corner positional control
    if (board[4] === 'X') score += 5;
    if (board[4] === 'O') score -= 5;
    const corners = [0, 2, 6, 8];
    for (const c of corners) {
      if (board[c] === 'X') score += 2;
      if (board[c] === 'O') score -= 2;
    }

    // Active line potential (ignoring fading pieces)
    const xFade = queues.X.length >= 3 ? queues.X[0] : -1;
    const oFade = queues.O.length >= 3 ? queues.O[0] : -1;
    for (const [a, b, c] of WIN_LINES) {
      let xC = 0;
      let oC = 0;
      for (const idx of [a, b, c]) {
        if (board[idx] === 'X' && idx !== xFade) xC++;
        if (board[idx] === 'O' && idx !== oFade) oC++;
      }
      if (xC > 0 && oC === 0) score += xC * 2;
      if (oC > 0 && xC === 0) score -= oC * 2;
    }
    return score;
  }

  function solveThreefold(board, queues, turn, depthLeft, alpha, beta, plyFromRoot, tt) {
    const win = findWinner(board);
    if (win) {
      return win.winner === 'X' ? MATE_SCORE - plyFromRoot : -(MATE_SCORE - plyFromRoot);
    }
    if (depthLeft === 0) {
      return heuristicThreefold(board, queues, turn, plyFromRoot);
    }

    const key = `${threefoldKey(board, turn, queues)}|${depthLeft}`;
    if (tt.has(key)) return tt.get(key);

    const empties = emptySquares(board);
    // Simple move ordering: center, corners, edges
    empties.sort((a, b) => {
      const w = (i) => (i === 4 ? 3 : i % 2 === 0 ? 2 : 1);
      return w(b) - w(a);
    });

    let best = turn === 'X' ? -Infinity : Infinity;
    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      const next = applyMove(board, queues, turn, idx, 'threefold');
      const val = solveThreefold(
        next.board,
        next.queues,
        opponent(turn),
        depthLeft - 1,
        alpha,
        beta,
        plyFromRoot + 1,
        tt
      );

      if (turn === 'X') {
        if (val > best) best = val;
        if (best > alpha) alpha = best;
      } else {
        if (val < best) best = val;
        if (best < beta) beta = best;
      }
      if (beta <= alpha) break;
    }

    tt.set(key, best);
    return best;
  }

  /**
   * Evaluates every legal move from the current state.
   * Returns { evalBefore, moves: [{ index, score, moverScore, pliesToMate, nextBoard, nextQueues, removedIndex }] }
   * Scores are always from X's perspective; moverScore is from `turn`'s perspective.
   */
  function analyzePosition(board, turn, mode = 'classic', queues = null) {
    const q = queues || { X: [], O: [] };
    const empties = emptySquares(board);
    const ply = board.filter(Boolean).length;
    const moves = [];
    const tt = mode === 'threefold' ? new Map() : null;

    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      const next = applyMove(board, q, turn, idx, mode);

      let score;
      const win = findWinner(next.board);
      if (win) {
        score = win.winner === 'X' ? MATE_SCORE - (ply + 1) : -(MATE_SCORE - (ply + 1));
      } else if (mode === 'classic') {
        score = solveClassic(next.board.slice(), opponent(turn), ply + 1);
      } else {
        score = solveThreefold(
          next.board,
          next.queues,
          opponent(turn),
          THREEFOLD_DEPTH - 1,
          -Infinity,
          Infinity,
          ply + 1,
          tt
        );
      }

      const moverScore = turn === 'X' ? score : -score;
      const isForcedMate = Math.abs(score) >= 75;
      const pliesToMate = isForcedMate ? Math.max(1, MATE_SCORE - Math.abs(score) - ply) : null;

      moves.push({
        index: idx,
        coord: coord(idx),
        score,
        moverScore,
        isForcedMate,
        mateWinner: isForcedMate ? (score > 0 ? 'X' : 'O') : null,
        pliesToMate,
        nextBoard: next.board,
        nextQueues: next.queues,
        removedIndex: next.removedIndex,
      });
    }

    moves.sort((a, b) => b.moverScore - a.moverScore);
    const bestMove = moves[0] || null;
    const evalBefore = bestMove ? bestMove.score : 0;

    return {
      turn,
      ply,
      mode,
      evalBefore,
      bestMove,
      moves,
    };
  }

  /**
   * Outcome bucket from mover's perspective:
   *  1 = forced win, 0 = draw/balanced, -1 = forced loss
   */
  function outcomeBucket(moverScore, mode = 'classic') {
    if (mode === 'classic') {
      if (moverScore > 0) return 1;
      if (moverScore < 0) return -1;
      return 0;
    }
    if (moverScore >= 70) return 1;
    if (moverScore <= -70) return -1;
    return 0;
  }

  /**
   * Converts score (X perspective) + current ply into formatted eval string & bar fill %.
   */
  function formatEval(score, ply, mode = 'classic') {
    if (Math.abs(score) >= 75) {
      const winner = score > 0 ? 'X' : 'O';
      const pliesLeft = Math.max(0, MATE_SCORE - Math.abs(score) - ply);
      const movesLeft = Math.max(1, Math.ceil(pliesLeft / 2));
      const text = pliesLeft === 0 ? (score > 0 ? '1-0' : '0-1') : `${score > 0 ? '+' : '-'}M${movesLeft}`;
      // Smoothly push bar to 90–100% for X mate, 0–10% for O mate
      const intensity = Math.max(0, Math.min(1, 1 - pliesLeft / 10));
      const pct = winner === 'X' ? 86 + intensity * 14 : 14 - intensity * 14;
      return { text, pct: Math.round(pct * 10) / 10, isMate: true, winner, pliesLeft };
    }

    if (mode === 'classic') {
      return { text: '0.0', pct: 50, isMate: false, winner: null, pliesLeft: null };
    }

    // Threefold heuristic evaluation mapped like centipawns (10 pts ~ 1.0 pawn)
    const cp = score / 10;
    const clamped = Math.max(-5, Math.min(5, cp));
    const pct = 50 + (clamped / 5) * 34;
    const sign = cp > 0.05 ? '+' : '';
    const text = Math.abs(cp) < 0.05 ? '0.0' : `${sign}${cp.toFixed(1)}`;
    return { text, pct: Math.round(pct * 10) / 10, isMate: false, winner: null, pliesLeft: null };
  }

  /**
   * Classifies a played move with chess-engine semantics and writes a crisp explanation.
   */
  function classifyMove(board, turn, moveIndex, mode = 'classic', queues = null, positionCountsBefore = null) {
    const q = queues || { X: [], O: [] };
    const analysis = analyzePosition(board, turn, mode, q);
    const played = analysis.moves.find((m) => m.index === moveIndex);
    if (!played) return null;

    const best = analysis.bestMove;
    const second = analysis.moves[1] || null;
    const opp = opponent(turn);

    const oppThreatsBefore = getImmediateThreats(board, opp, mode, q);
    const myThreatsAfter = getImmediateThreats(played.nextBoard, turn, mode, played.nextQueues);
    const oppThreatsAfter = getImmediateThreats(played.nextBoard, opp, mode, played.nextQueues);

    // Check terminal state after the move
    const nextCounts = positionCountsBefore ? new Map(positionCountsBefore) : null;
    if (nextCounts && mode === 'threefold') {
      const k = threefoldKey(played.nextBoard, opp, played.nextQueues);
      nextCounts.set(k, (nextCounts.get(k) || 0) + 1);
    }
    const statusAfter = getGameStatus(played.nextBoard, opp, mode, played.nextQueues, nextCounts);

    const evalBeforeObj = formatEval(analysis.evalBefore, analysis.ply, mode);
    const evalAfterScore = statusAfter.outcome === 'stalemate' || statusAfter.outcome === 'draw' || statusAfter.outcome === 'repetition'
      ? 0
      : played.score;
    const evalAfterObj = formatEval(evalAfterScore, analysis.ply + 1, mode);

    const bestBucket = outcomeBucket(best.moverScore, mode);
    const playedBucket = outcomeBucket(played.moverScore, mode);
    const scoreDrop = best.moverScore - played.moverScore;

    const winningMoves = analysis.moves.filter((m) => outcomeBucket(m.moverScore, mode) === 1);
    const nonLosingMoves = analysis.moves.filter((m) => outcomeBucket(m.moverScore, mode) >= 0);

    const isBestMove = played.moverScore === best.moverScore;
    const isUniqueWin = bestBucket === 1 && playedBucket === 1 && winningMoves.length === 1 && analysis.moves.length >= 2;
    const isUniqueSave = bestBucket === 0 && playedBucket === 0 && nonLosingMoves.length === 1 && analysis.moves.length >= 2;
    const bestIsMateIn1 = best.isForcedMate && best.pliesToMate === 1;
    const playedIsMateIn1 = played.isForcedMate && played.pliesToMate === 1;
    const missedMateIn1 = bestIsMateIn1 && !playedIsMateIn1;
    const createsFork = myThreatsAfter.length >= 2 && statusAfter.outcome === 'ongoing';
    const createsCheck = myThreatsAfter.length === 1 && statusAfter.outcome === 'ongoing';
    const blockedCheck = oppThreatsBefore.length >= 1 && oppThreatsAfter.length === 0;

    let type = 'good';
    let note = '';

    if (statusAfter.outcome === 'checkmate') {
      type = 'checkmate';
      note = `Delivers mate on ${coord(moveIndex)} along ${statusAfter.line.map(coord).join('–')}`;
    } else if (missedMateIn1) {
      type = 'blunder';
      note = `Misses checkmate in 1 at ${coord(best.index)}`;
    } else if (createsFork && playedBucket === 1 && !bestIsMateIn1) {
      // Genuine double-threat fork creating an unstoppable mate!
      type = 'brilliant';
      const targets = myThreatsAfter.map((t) => coord(t.target)).join(' and ');
      note = `Forks ${targets} for an unstoppable mate`;
    } else if (isUniqueWin && !bestIsMateIn1 && analysis.moves.length >= 3) {
      // Only winning move that isn't an obvious M1!
      type = 'brilliant';
      note = `Only winning move — locks in forced mate (${evalAfterObj.text})`;
    } else if (blockedCheck && createsCheck && isUniqueSave) {
      // Counter-check save!
      type = 'brilliant';
      note = `Blocks ${coord(oppThreatsBefore[0].target)} and counter-checks ${coord(myThreatsAfter[0].target)}`;
    } else if (isUniqueSave || (isUniqueWin && !bestIsMateIn1) || (isBestMove && second && (best.moverScore - second.moverScore >= 12) && bestBucket === 1)) {
      type = 'great';
      if (isUniqueSave) {
        note = blockedCheck
          ? `Only save — blocks ${opp}'s threat at ${coord(oppThreatsBefore[0].target)}`
          : `Only move that holds the draw`;
      } else {
        note = `Only move keeping the winning edge (${evalAfterObj.text})`;
      }
    } else if (playedBucket < bestBucket) {
      if (playedBucket === -1) {
        type = 'blunder';
        const punish = findBestReplyCoord(played.nextBoard, opp, mode, played.nextQueues);
        note = oppThreatsAfter.length >= 1
          ? `Walks into mate in 1 at ${coord(oppThreatsAfter[0].target)}`
          : `Allows forced mate starting at ${punish !== null ? coord(punish) : '?'}`;
      } else {
        type = 'mistake';
        note = `Gives away the forced win — ${coord(best.index)} kept ${evalBeforeObj.text}`;
      }
    } else if (bestBucket === -1 && playedBucket === -1 && scoreDrop >= 2) {
      // Already lost, check if it drops straight into immediate mate-in-1 when avoidable
      if (oppThreatsAfter.length >= 1 && !bestHangsMateIn1(board, turn, best.index, mode, q)) {
        type = 'blunder';
        note = `Hangs mate in 1 at ${coord(oppThreatsAfter[0].target)} (${coord(best.index)} resisted longer)`;
      } else {
        type = 'inaccuracy';
        note = `Shortens defense — ${coord(best.index)} held out longer`;
      }
    } else if (statusAfter.outcome === 'stalemate') {
      type = 'stalemate';
      note = 'Seals the deadlock — no winning lines remain';
    } else if (isBestMove) {
      type = 'best';
      if (createsFork) {
        const targets = myThreatsAfter.map((t) => coord(t.target)).join(' and ');
        note = `Strong double threat at ${targets}`;
      } else if (createsCheck) {
        note = `Forces ${opp} to defend ${coord(myThreatsAfter[0].target)}`;
      } else if (blockedCheck) {
        note = `Solid block stopping ${opp}'s mate threat`;
      } else if (mode === 'classic' && analysis.ply === 0 && moveIndex === 4) {
        note = 'Claims the center — strongest opening square';
      } else if (mode === 'classic' && analysis.ply === 0 && [0, 2, 6, 8].includes(moveIndex)) {
        note = 'Corner opening — maximizes tactical fork traps';
      } else {
        note = mode === 'classic' && playedBucket === 0
          ? 'Optimal move — maintains equal balance'
          : `Matches the engine's top choice`;
      }
    } else if (mode === 'threefold' && scoreDrop >= 22) {
      type = 'mistake';
      note = `Concedes key lines — ${coord(best.index)} was stronger`;
    } else if (scoreDrop >= (mode === 'classic' ? 2 : 10)) {
      type = 'inaccuracy';
      note = bestBucket === 1 && playedBucket === 1
        ? `Still winning, though ${coord(best.index)} mated faster`
        : `Slightly passive — ${coord(best.index)} applied more pressure`;
    } else {
      type = 'good';
      note = createsCheck
        ? `Keeps balance and checks ${coord(myThreatsAfter[0].target)}`
        : 'Reasonable move keeping the position intact';
    }

    const meta = CLASSIFICATION_META[type];

    return {
      index: moveIndex,
      coord: coord(moveIndex),
      player: turn,
      type,
      symbol: meta.symbol,
      label: meta.label,
      color: meta.color,
      accuracyScore: meta.score,
      note,
      bestMove: best.index,
      bestCoord: coord(best.index),
      bestScore: best.score,
      evalBefore: evalBeforeObj,
      evalAfter: evalAfterObj,
      evalBeforeRaw: analysis.evalBefore,
      evalAfterRaw: evalAfterScore,
      isCheck: createsCheck,
      isFork: createsFork,
      myThreatsAfter,
      oppThreatsAfter,
      oppThreatsBefore,
      removedIndex: played.removedIndex,
      statusAfter,
      nextBoard: played.nextBoard,
      nextQueues: played.nextQueues,
    };
  }

  function bestHangsMateIn1(board, turn, bestIdx, mode, queues) {
    const next = applyMove(board, queues, turn, bestIdx, mode);
    return getImmediateThreats(next.board, opponent(turn), mode, next.queues).length > 0;
  }

  function findBestReplyCoord(nextBoard, opp, mode, nextQueues) {
    const reply = analyzePosition(nextBoard, opp, mode, nextQueues);
    return reply.bestMove ? reply.bestMove.index : null;
  }

  /**
   * Evaluates how "trappy" a move is for Master difficulty:
   * counts how many opponent replies lose immediately or blunder into a forced win,
   * plus immediate threats and positional sharpness (center/corners).
   */
  function computeTrapScore(move, turn, mode) {
    const opp = opponent(turn);
    const nextAnalysis = analyzePosition(move.nextBoard, opp, mode, move.nextQueues);
    let trap = 0;

    // Count opponent legal replies that allow Master a forced win
    for (let i = 0; i < nextAnalysis.moves.length; i++) {
      const reply = nextAnalysis.moves[i];
      // From Master's perspective, a losing reply for opp is positive for Master
      const masterScoreAfterReply = turn === 'X' ? reply.score : -reply.score;
      if (masterScoreAfterReply >= 75) {
        trap += 10;
      } else if (mode === 'threefold' && masterScoreAfterReply >= 10) {
        trap += 3;
      }
    }

    // Extra pressure for creating immediate check/fork threats
    const threats = getImmediateThreats(move.nextBoard, turn, mode, move.nextQueues);
    trap += threats.length * 4;

    // Slight preference for sharp center and corner squares over passive edges
    if (move.index === 4) trap += 3;
    else if (move.index === 0 || move.index === 2 || move.index === 6 || move.index === 8) trap += 2;

    return trap;
  }

  /**
   * Deeper alpha-beta search specifically for Master difficulty in Threefold mode.
   */
  function analyzePositionDeep(board, turn, queues, depth) {
    const q = queues || { X: [], O: [] };
    const empties = emptySquares(board);
    const ply = board.filter(Boolean).length;
    const tt = new Map();
    const moves = [];

    for (let i = 0; i < empties.length; i++) {
      const idx = empties[i];
      const next = applyMove(board, q, turn, idx, 'threefold');
      let score;
      const win = findWinner(next.board);
      if (win) {
        score = win.winner === 'X' ? MATE_SCORE - (ply + 1) : -(MATE_SCORE - (ply + 1));
      } else {
        score = solveThreefold(
          next.board,
          next.queues,
          opponent(turn),
          depth - 1,
          -Infinity,
          Infinity,
          ply + 1,
          tt
        );
      }
      const moverScore = turn === 'X' ? score : -score;
      const isForcedMate = Math.abs(score) >= 75;
      moves.push({
        index: idx,
        coord: coord(idx),
        score,
        moverScore,
        isForcedMate,
        pliesToMate: isForcedMate ? Math.max(1, MATE_SCORE - Math.abs(score) - ply) : null,
        nextBoard: next.board,
        nextQueues: next.queues,
        removedIndex: next.removedIndex,
      });
    }

    moves.sort((a, b) => b.moverScore - a.moverScore);
    return { moves, bestMove: moves[0] || null };
  }

  /**
   * Bot move selector with three distinct personalities:
   *  - casual: mixes optimal moves with occasional inaccuracies/blunders for exciting tactics
   *  - club:   smart tactical play with rare subtle inaccuracies (great default!)
   *  - master: exact minimax + trap-maximizing tie-breaker (Classic) & depth-9 search (Threefold)
   */
  function pickBotMove(board, turn, difficulty = 'club', mode = 'classic', queues = null) {
    const analysis =
      difficulty === 'master' && mode === 'threefold'
        ? analyzePositionDeep(board, turn, queues, 9)
        : analyzePosition(board, turn, mode, queues);
    if (!analysis.moves.length) return null;

    // Always take immediate mate-in-1 on club & master; 78% on casual
    const m1 = analysis.moves.find((m) => m.isForcedMate && m.pliesToMate === 1);
    if (m1 && (difficulty !== 'casual' || Math.random() < 0.78)) {
      return m1.index;
    }

    if (difficulty === 'master') {
      const topScore = analysis.moves[0].moverScore;
      const tied = analysis.moves.filter((m) => m.moverScore === topScore);
      if (tied.length === 1) return tied[0].index;

      // Pick the move that maximizes practical blunder traps for the opponent!
      let bestTrap = -Infinity;
      let sharpest = [];
      for (const m of tied) {
        const t = computeTrapScore(m, turn, mode);
        if (t > bestTrap) {
          bestTrap = t;
          sharpest = [m];
        } else if (t === bestTrap) {
          sharpest.push(m);
        }
      }
      return sharpest[Math.floor(Math.random() * sharpest.length)].index;
    }

    const r = Math.random();
    const moves = analysis.moves;

    if (difficulty === 'club') {
      if (moves.length >= 2 && r < 0.24) {
        // Pick a playable alternative (creates tactical chances for the player!)
        const pool = moves.slice(1, Math.min(4, moves.length));
        return pool[Math.floor(Math.random() * pool.length)].index;
      }
      const topScore = moves[0].moverScore;
      const tied = moves.filter((m) => m.moverScore === topScore);
      return tied[Math.floor(Math.random() * tied.length)].index;
    }

    // casual
    if (moves.length >= 2 && r < 0.42) {
      const pool = moves.slice(1);
      return pool[Math.floor(Math.random() * pool.length)].index;
    }
    const topScore = moves[0].moverScore;
    const tied = moves.filter((m) => m.moverScore === topScore);
    return tied[Math.floor(Math.random() * tied.length)].index;
  }

  /**
   * Computes chess.com-style accuracy percentage for X and O from move history.
   */
  function computeAccuracy(history) {
    const buckets = { X: [], O: [] };
    for (const move of history) {
      if (move && move.classification && typeof move.classification.accuracyScore === 'number') {
        buckets[move.player].push(move.classification.accuracyScore);
      }
    }
    const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null);
    return { X: avg(buckets.X), O: avg(buckets.O) };
  }

  return {
    WIN_LINES,
    COORDS,
    CLASSIFICATION_META,
    opponent,
    coord,
    emptyBoard,
    findWinner,
    emptySquares,
    getImmediateThreats,
    countLiveLines,
    getGameStatus,
    applyMove,
    threefoldKey,
    analyzePosition,
    classifyMove,
    formatEval,
    pickBotMove,
    computeAccuracy,
  };
});
