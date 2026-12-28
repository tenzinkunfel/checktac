/**
 * CheckTac — Interactive Controller & Anime.js Choreography
 * Uses local Anime.js v5 (v4-compatible API): animate, createTimeline, stagger,
 * createDrawable, createSpring, random.
 */
(function () {
  'use strict';

  const E = window.CheckTacEngine;
  const AudioFX = window.CheckTacAudio;
  const { animate, createTimeline, stagger, createDrawable, createSpring, random } = window.anime;

  // Coordinates of each cell center inside the 300x300 SVG overlay
  const CELL_CENTERS = [
    [50, 50], [150, 50], [250, 50],
    [50, 150], [150, 150], [250, 150],
    [50, 250], [150, 250], [250, 250],
  ];

  // Keyboard mapping: intuitive 1-9 keypad (7,8,9 top -> a3,b3,c3) plus top-down fallback
  const KEY_TO_CELL = {
    '7': 0, '8': 1, '9': 2,
    '4': 3, '5': 4, '6': 5,
    '1': 6, '2': 7, '3': 8,
  };

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const TIME_CONTROLS = {
    unlimited: { label: 'No limit', initialMs: 0, incMs: 0, botDelayMs: 520 },
    rapid:     { label: 'Rapid',    initialMs: 30000, incMs: 3000, botDelayMs: 420 },
    blitz:     { label: 'Blitz',    initialMs: 10000, incMs: 1000, botDelayMs: 240 },
    bullet:    { label: 'Bullet',   initialMs: 5000,  incMs: 0,    botDelayMs: 160 },
  };

  const state = {
    mode: 'classic',       // 'classic' | 'threefold'
    clockMode: 'unlimited', // 'unlimited' | 'rapid' | 'blitz' | 'bullet'
    opponent: 'bot',       // 'bot' | 'pvp'
    difficulty: 'club',    // 'casual' | 'club' | 'master'
    humanSide: 'X',        // 'X' | 'O' (when vs Bot)

    board: E.emptyBoard(),
    queues: { X: [], O: [] },
    turn: 'X',
    history: [],          // Array of move records
    positionCounts: new Map(),
    status: null,
    viewIndex: -1,        // -1 = live head, 0..history.length-1 = scrubbed ply
    scores: { X: 0, O: 0, draw: 0 },
    tallies: {
      brilliant: 0,
      great: 0,
      best: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
    },
    clockMs: { X: 0, O: 0 },
    clockStarted: false,
    clockLastTs: 0,
    clockRaf: null,
    lowTimeSec: { X: null, O: null },
    hintMove: null,
    showBestArrow: false,
    botTimer: null,
    toastTimer: null,
    isLocked: false,      // Prevents clicks while bot is thinking
  };

  // DOM References
  const dom = {
    boardFrame: document.getElementById('boardFrame'),
    boardGrid: document.getElementById('boardGrid'),
    overlayEffects: document.getElementById('overlayEffects'),
    overlayArrows: document.getElementById('overlayArrows'),
    overlayWinBeam: document.getElementById('overlayWinBeam'),
    overlayParticles: document.getElementById('overlayParticles'),
    boardToast: document.getElementById('boardToast'),
    evalBar: document.getElementById('evalBar'),
    evalFillLight: document.getElementById('evalFillLight'),
    evalLabelTop: document.getElementById('evalLabelTop'),
    evalLabelBottom: document.getElementById('evalLabelBottom'),

    stripX: document.getElementById('stripX'),
    stripO: document.getElementById('stripO'),
    nameX: document.getElementById('nameX'),
    nameO: document.getElementById('nameO'),
    roleX: document.getElementById('roleX'),
    roleO: document.getElementById('roleO'),
    clockX: document.getElementById('clockX'),
    clockO: document.getElementById('clockO'),
    accX: document.getElementById('accX'),
    accO: document.getElementById('accO'),
    scoreX: document.getElementById('scoreX'),
    scoreO: document.getElementById('scoreO'),

    verdictBadge: document.getElementById('verdictBadge'),
    verdictSymbol: document.getElementById('verdictSymbol'),
    verdictTitle: document.getElementById('verdictTitle'),
    verdictEval: document.getElementById('verdictEval'),
    verdictDesc: document.getElementById('verdictDesc'),
    verdictFooter: document.getElementById('verdictFooter'),
    verdictShift: document.getElementById('verdictShift'),
    showBestBtn: document.getElementById('showBestBtn'),

    botSettingsCard: document.getElementById('botSettingsCard'),
    moveCounter: document.getElementById('moveCounter'),
    stepBackBtn: document.getElementById('stepBackBtn'),
    stepFwdBtn: document.getElementById('stepFwdBtn'),
    historyScroll: document.getElementById('historyScroll'),
    historyEmpty: document.getElementById('historyEmpty'),
    historyList: document.getElementById('historyList'),

    undoBtn: document.getElementById('undoBtn'),
    hintBtn: document.getElementById('hintBtn'),
    drawBtn: document.getElementById('drawBtn'),
    newGameBtn: document.getElementById('newGameBtn'),
    soundToggle: document.getElementById('soundToggle'),
    soundIconOn: document.getElementById('soundIconOn'),
    soundIconOff: document.getElementById('soundIconOff'),
    modeHint: document.getElementById('modeHint'),
  };

  let cellEls = [];

  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function createPieceSvg(player) {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 100 100',
      class: `piece-svg piece-${player.toLowerCase()}`,
      'aria-hidden': 'true',
    });

    if (player === 'X') {
      svg.appendChild(createSvgEl('path', { d: 'M24 24 L76 76', class: 'piece-stroke' }));
      svg.appendChild(createSvgEl('path', { d: 'M76 24 L24 76', class: 'piece-stroke' }));
    } else {
      svg.appendChild(createSvgEl('circle', { cx: '50', cy: '50', r: '30', class: 'piece-stroke' }));
    }
    return svg;
  }

  function createGhostSvg(player) {
    const svg = createSvgEl('svg', {
      viewBox: '0 0 100 100',
      class: `cell-hover-ghost piece-${player.toLowerCase()}`,
      'aria-hidden': 'true',
    });
    if (player === 'X') {
      svg.appendChild(createSvgEl('path', { d: 'M24 24 L76 76' }));
      svg.appendChild(createSvgEl('path', { d: 'M76 24 L24 76' }));
    } else {
      svg.appendChild(createSvgEl('circle', { cx: '50', cy: '50', r: '30' }));
    }
    return svg;
  }

  function buildBoardCells() {
    dom.boardGrid.innerHTML = '';
    cellEls = [];
    const files = ['a', 'b', 'c'];
    const ranks = ['3', '2', '1'];

    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3);
      const col = i % 3;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cell ${(row + col) % 2 === 1 ? 'is-alt' : ''}`;
      btn.dataset.index = String(i);
      btn.setAttribute('aria-label', `Square ${E.coord(i)}`);

      if (col === 0) {
        const rank = document.createElement('span');
        rank.className = 'coord-rank';
        rank.textContent = ranks[row];
        btn.appendChild(rank);
      }
      if (row === 2) {
        const file = document.createElement('span');
        file.className = 'coord-file';
        file.textContent = files[col];
        btn.appendChild(file);
      }

      btn.addEventListener('click', () => handleCellClick(i));
      dom.boardGrid.appendChild(btn);
      cellEls.push(btn);
    }
  }

  function clearOverlay() {
    dom.overlayEffects.innerHTML = '';
    dom.overlayArrows.innerHTML = '';
    dom.overlayWinBeam.innerHTML = '';
    dom.overlayParticles.innerHTML = '';
  }

  function showToast(text, color = '#9b9ea8') {
    if (state.toastTimer) clearTimeout(state.toastTimer);
    dom.boardToast.innerHTML = `<span class="board-toast-dot" style="background:${color}"></span><span>${text}</span>`;

    animate(dom.boardToast, {
      opacity: [0, 1],
      translateY: [10, 0],
      duration: 240,
      ease: 'outExpo',
    });

    state.toastTimer = setTimeout(() => {
      animate(dom.boardToast, {
        opacity: [1, 0],
        translateY: [0, 6],
        duration: 220,
        ease: 'inQuad',
      });
    }, 2000);
  }

  function formatClock(ms) {
    const clamped = Math.max(0, ms);
    const totalSec = clamped / 1000;
    if (totalSec < 10) {
      return `0:0${totalSec.toFixed(1)}`;
    }
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }

  function renderClocks() {
    const isTimed = state.clockMode !== 'unlimited';
    dom.clockX.classList.toggle('is-hidden', !isTimed);
    dom.clockO.classList.toggle('is-hidden', !isTimed);
    if (!isTimed) return;

    const over = Boolean(state.status && state.status.over);
    dom.clockX.textContent = formatClock(state.clockMs.X);
    dom.clockO.textContent = formatClock(state.clockMs.O);

    dom.clockX.classList.toggle('is-active-clock', !over && state.clockStarted && state.turn === 'X');
    dom.clockO.classList.toggle('is-active-clock', !over && state.clockStarted && state.turn === 'O');

    dom.clockX.classList.toggle('is-low-time', state.clockMs.X <= 3000 && state.clockMs.X > 0 && !over);
    dom.clockO.classList.toggle('is-low-time', state.clockMs.O <= 3000 && state.clockMs.O > 0 && !over);
  }

  function flashIncrement(player, incMs) {
    if (!incMs) return;
    const target = player === 'X' ? dom.clockX : dom.clockO;
    const pop = document.createElement('span');
    pop.className = 'clock-inc';
    pop.textContent = `+${incMs / 1000}s`;
    target.appendChild(pop);
    animate(pop, {
      opacity: [1, 0],
      translateY: [0, -14],
      duration: 620,
      ease: 'outExpo',
      onComplete: () => pop.remove(),
    });
  }

  function stopClock() {
    if (state.clockRaf !== null) {
      cancelAnimationFrame(state.clockRaf);
      state.clockRaf = null;
    }
  }

  function startClockIfNeeded() {
    if (state.clockMode === 'unlimited') return;
    if (state.status && state.status.over) return;
    if (!state.clockStarted) {
      state.clockStarted = true;
    }
    if (state.clockRaf !== null) return;
    state.clockLastTs = performance.now();

    const tick = (now) => {
      if (state.clockMode === 'unlimited' || (state.status && state.status.over)) {
        stopClock();
        return;
      }
      const dt = Math.min(250, Math.max(0, now - state.clockLastTs));
      state.clockLastTs = now;

      const active = state.turn;
      state.clockMs[active] = Math.max(0, state.clockMs[active] - dt);

      // Subtle low-time audio tick at 3, 2, 1 seconds left
      if (state.clockMs[active] > 0 && state.clockMs[active] <= 3000) {
        const sec = Math.ceil(state.clockMs[active] / 1000);
        if (state.lowTimeSec[active] !== sec) {
          state.lowTimeSec[active] = sec;
          AudioFX.lowTimeTick();
        }
      }

      if (state.clockMs[active] <= 0) {
        stopClock();
        handleTimeOut(active);
        return;
      }

      renderClocks();
      state.clockRaf = requestAnimationFrame(tick);
    };

    state.clockRaf = requestAnimationFrame(tick);
  }

  function handleTimeOut(flaggedPlayer) {
    if (state.botTimer) clearTimeout(state.botTimer);
    state.isLocked = false;
    const winner = E.opponent(flaggedPlayer);
    const tc = TIME_CONTROLS[state.clockMode];

    state.status = {
      over: true,
      result: winner === 'X' ? '1-0' : '0-1',
      outcome: 'timeout',
      winner,
      line: null,
      label: 'Time out',
      reason: `${flaggedPlayer} ran out of time in ${tc.label} — ${winner} wins`,
    };
    state.scores[winner]++;
    updatePlayerNames();
    renderClocks();
    renderBoard();
    updateAnalysisPanel();
    shakeBoard();
    showToast(`${flaggedPlayer} flagged · ${state.status.result}`, '#dc4a4a');
    AudioFX.flagFall();
  }

  function updateModeHint() {
    const tc = TIME_CONTROLS[state.clockMode];
    const modePart =
      state.mode === 'classic'
        ? 'Exact minimax · Stalemate detected automatically'
        : 'Threefold · Max 3 pieces per side with repetition draw';
    const timePart =
      state.clockMode === 'unlimited'
        ? ''
        : ` · ${tc.label} (${tc.initialMs / 1000}s${tc.incMs ? ` +${tc.incMs / 1000}s` : ''})`;
    dom.modeHint.textContent = modePart + timePart;
  }

  function updatePlayerNames() {
    if (state.opponent === 'bot') {
      const botLabel =
        state.difficulty === 'master' ? 'Master Bot'
        : state.difficulty === 'casual' ? 'Casual Bot'
        : 'Club Bot';

      if (state.humanSide === 'X') {
        dom.nameX.textContent = 'You';
        dom.nameO.textContent = botLabel;
      } else {
        dom.nameX.textContent = botLabel;
        dom.nameO.textContent = 'You';
      }
      dom.botSettingsCard.classList.remove('is-hidden');
    } else {
      dom.nameX.textContent = 'Player X';
      dom.nameO.textContent = 'Player O';
      dom.botSettingsCard.classList.add('is-hidden');
    }

    dom.scoreX.textContent = String(state.scores.X);
    dom.scoreO.textContent = String(state.scores.O);
  }

  function getDisplaySnapshot() {
    if (state.viewIndex >= 0 && state.viewIndex < state.history.length) {
      const rec = state.history[state.viewIndex];
      return {
        isLive: state.viewIndex === state.history.length - 1,
        board: rec.boardAfter,
        queues: rec.queuesAfter,
        turn: E.opponent(rec.player),
        lastMove: rec,
        status: rec.classification.statusAfter,
        ply: state.viewIndex + 1,
      };
    }
    const last = state.history[state.history.length - 1] || null;
    return {
      isLive: true,
      board: state.board,
      queues: state.queues,
      turn: state.turn,
      lastMove: last,
      status: state.status,
      ply: state.history.length,
    };
  }

  function animateEvalBar(evalObj) {
    const pct = evalObj ? evalObj.pct : 50;
    const text = evalObj ? evalObj.text : '0.0';

    dom.evalBar.setAttribute('aria-valuenow', String(Math.round(pct)));

    animate(dom.evalFillLight, {
      height: `${pct}%`,
      duration: 520,
      ease: 'outExpo',
    });

    if (pct >= 50) {
      dom.evalLabelBottom.textContent = text;
      dom.evalLabelTop.textContent = '';
    } else {
      dom.evalLabelTop.textContent = text;
      dom.evalLabelBottom.textContent = '';
    }
  }

  function drawArrow(fromIdx, toIdx, color, markerId, dashed = false, strokeWidth = 4.5, animateDraw = true) {
    const [x1, y1] = CELL_CENTERS[fromIdx];
    const [x2, y2] = CELL_CENTERS[toIdx];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const padStart = 18;
    const padEnd = 20;
    const sx = x1 + (dx / len) * padStart;
    const sy = y1 + (dy / len) * padStart;
    const ex = x2 - (dx / len) * padEnd;
    const ey = y2 - (dy / len) * padEnd;

    const line = createSvgEl('path', {
      d: `M ${sx} ${sy} L ${ex} ${ey}`,
      stroke: color,
      'stroke-width': strokeWidth,
      'stroke-linecap': 'round',
      fill: 'none',
      opacity: dashed ? '0.82' : '0.78',
      'marker-end': `url(#${markerId})`,
    });
    if (dashed) line.setAttribute('stroke-dasharray', '6 6');
    dom.overlayArrows.appendChild(line);

    if (animateDraw && !dashed) {
      animate(createDrawable(line), {
        draw: ['0 0', '0 1'],
        duration: 380,
        ease: 'outCubic',
      });
    } else if (animateDraw) {
      animate(line, {
        opacity: [0, 0.85],
        duration: 280,
        ease: 'outQuad',
      });
    }
    return line;
  }

  function spawnRipple(index, color, maxRadius = 46, strokeWidth = 3.5) {
    const [cx, cy] = CELL_CENTERS[index];
    const circle = createSvgEl('circle', {
      cx,
      cy,
      r: 12,
      fill: 'none',
      stroke: color,
      'stroke-width': strokeWidth,
      opacity: 0.9,
    });
    dom.overlayEffects.appendChild(circle);

    animate(circle, {
      r: [12, maxRadius],
      opacity: [0.95, 0],
      'stroke-width': [strokeWidth, 0.5],
      duration: 620,
      ease: 'outExpo',
      onComplete: () => circle.remove(),
    });
  }

  function spawnBurst(index, color, count = 14, radius = 58) {
    const [cx, cy] = CELL_CENTERS[index];
    const shards = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + random(-0.18, 0.18);
      const dist = radius * random(0.68, 1.28);
      const isDiamond = i % 2 === 0;
      const el = isDiamond
        ? createSvgEl('rect', {
            x: cx - 3,
            y: cy - 3,
            width: 6,
            height: 6,
            rx: 1,
            fill: color,
          })
        : createSvgEl('circle', {
            cx,
            cy,
            r: random(2, 3.6),
            fill: color,
          });
      el.dataset.tx = String(Math.cos(angle) * dist);
      el.dataset.ty = String(Math.sin(angle) * dist);
      dom.overlayParticles.appendChild(el);
      shards.push(el);
    }

    animate(shards, {
      translateX: (el) => parseFloat(el.dataset.tx),
      translateY: (el) => parseFloat(el.dataset.ty),
      rotate: () => random(-140, 140),
      scale: [1.1, 0],
      opacity: [1, 0],
      duration: () => random(520, 780),
      ease: 'outExpo',
      onComplete: () => shards.forEach((s) => s.remove()),
    });
  }

  function shakeBoard() {
    animate(dom.boardFrame, {
      translateX: [0, -7, 7, -5, 4, -2, 0],
      duration: 380,
      ease: 'inOutSine',
    });
  }

  function animateCheckmate(winLine) {
    const [a, , c] = winLine;
    const [x1, y1] = CELL_CENTERS[a];
    const [x2, y2] = CELL_CENTERS[c];

    const beam = createSvgEl('path', {
      d: `M ${x1} ${y1} L ${x2} ${y2}`,
      stroke: '#e6c25b',
      'stroke-width': 8,
      'stroke-linecap': 'round',
      fill: 'none',
      opacity: 0.92,
    });
    dom.overlayWinBeam.appendChild(beam);

    animate(createDrawable(beam), {
      draw: ['0 0', '0 1'],
      duration: 520,
      ease: 'outExpo',
    });

    const winSet = new Set(winLine);
    const winCells = winLine.map((i) => cellEls[i]);
    const loseCells = cellEls.filter((_, i) => !winSet.has(i));

    animate(winCells, {
      scale: [1, 1.04, 1],
      delay: stagger(70),
      duration: 460,
      ease: 'outBack',
    });

    animate(loseCells, {
      opacity: [1, 0.36],
      duration: 420,
      ease: 'outQuad',
    });

    // Gold celebration flecks from the winning middle square
    spawnBurst(winLine[1], '#e6c25b', 20, 96);
    spawnRipple(winLine[1], '#e6c25b', 88, 4);
  }

  function animateStalemateOrDraw(kind) {
    const color = kind === 'stalemate' ? '#9b9ea8' : '#a6a39c';

    // Subtle steel ring locking the center
    const lock = createSvgEl('circle', {
      cx: 150,
      cy: 150,
      r: 108,
      fill: 'none',
      stroke: color,
      'stroke-width': 2.5,
      'stroke-dasharray': '10 8',
      opacity: 0.6,
    });
    dom.overlayWinBeam.appendChild(lock);

    animate(lock, {
      scale: [0.6, 1],
      rotate: [0, 30],
      opacity: [0, 0.65],
      duration: 720,
      ease: 'outExpo',
    });

    animate(cellEls, {
      scale: [1, 0.95, 1],
      delay: stagger(45, { grid: [3, 3], from: 'center' }),
      duration: 460,
      ease: 'outQuad',
    });
  }

  function renderBoard(options = {}) {
    const { animatedMove = null, isScrub = false } = options;
    const snap = getDisplaySnapshot();
    const { board, queues, turn, lastMove, status } = snap;
    const isOver = status && status.over;
    const winSet = new Set(status && status.line ? status.line : []);

    // Identify fading pieces in Threefold mode
    const fadingSet = new Set();
    if (state.mode === 'threefold' && !isOver) {
      for (const p of ['X', 'O']) {
        if (queues[p] && queues[p].length >= 3) {
          fadingSet.add(queues[p][0]);
        }
      }
    }

    // Immediate threat squares for subtle check reticle
    const activeThreats = !isOver && lastMove ? lastMove.classification.myThreatsAfter || [] : [];
    const threatTargets = new Set(activeThreats.map((t) => t.target));
    const isFork = activeThreats.length >= 2;

    // Clear old overlay drawings
    clearOverlay();

    for (let i = 0; i < 9; i++) {
      const cell = cellEls[i];
      const occupant = board[i];

      // Preserve coordinate labels while resetting piece/badge/ghost
      const oldPiece = cell.querySelector('.piece-svg');
      const oldBadge = cell.querySelector('.move-badge');
      const oldGhost = cell.querySelector('.cell-hover-ghost');
      if (oldPiece) oldPiece.remove();
      if (oldBadge) oldBadge.remove();
      if (oldGhost) oldGhost.remove();

      cell.classList.toggle('is-occupied', occupant !== null);
      cell.classList.toggle('is-last-move', Boolean(lastMove && lastMove.index === i));
      cell.classList.toggle('is-win-square', winSet.has(i));
      cell.classList.toggle('is-dimmed', Boolean(isOver && status.line && !winSet.has(i) && isScrub));
      cell.classList.toggle('is-fading', fadingSet.has(i));
      cell.classList.toggle('is-threat', threatTargets.has(i) && occupant === null);
      cell.classList.toggle('is-fork-threat', isFork && threatTargets.has(i) && occupant === null);

      if (lastMove && lastMove.index === i && lastMove.classification) {
        cell.dataset.verdict = lastMove.classification.type;
      } else {
        delete cell.dataset.verdict;
      }

      const canInteract =
        occupant === null &&
        !isOver &&
        snap.isLive &&
        !state.isLocked &&
        !(state.opponent === 'bot' && state.turn !== state.humanSide);

      cell.disabled = !canInteract && occupant === null;
      cell.style.opacity = isOver && status.line && !winSet.has(i) ? '0.38' : '';

      if (occupant) {
        const piece = createPieceSvg(occupant);
        cell.appendChild(piece);

        // Animate newly placed piece with Anime.js createDrawable!
        if (animatedMove && animatedMove.index === i) {
          const strokes = piece.querySelectorAll('.piece-stroke');
          const tl = createTimeline();
          if (occupant === 'X' && strokes.length === 2) {
            tl.add(createDrawable(strokes[0]), {
              draw: ['0 0', '0 1'],
              duration: 190,
              ease: 'outExpo',
            }).add(createDrawable(strokes[1]), {
              draw: ['0 0', '0 1'],
              duration: 190,
              ease: 'outExpo',
            }, '-=95');
          } else if (strokes.length >= 1) {
            tl.add(createDrawable(strokes[0]), {
              draw: ['0 0', '0 1'],
              duration: 310,
              ease: 'outExpo',
            });
          }
          animate(piece, {
            scale: [0.84, 1.04, 1],
            duration: 320,
            ease: 'outBack',
          });
        }
      } else if (canInteract) {
        cell.appendChild(createGhostSvg(turn));
      }

      // Attach classification corner badge on the last played move
      if (lastMove && lastMove.index === i && lastMove.classification) {
        const cls = lastMove.classification;
        const badge = document.createElement('span');
        badge.className = 'move-badge';
        badge.dataset.type = cls.type;
        badge.textContent = cls.symbol;
        badge.setAttribute('aria-label', `${cls.label} move`);
        cell.appendChild(badge);

        if (animatedMove && animatedMove.index === i) {
          animate(badge, {
            scale: [0, 1],
            rotate: [-18, 0],
            duration: 420,
            delay: 90,
            ease: createSpring({ stiffness: 360, damping: 18 }),
          });
        }
      }
    }

    // Draw check / double-check (fork) tactical arrows!
    if (!isOver && activeThreats.length > 0) {
      const marker = isFork ? 'arrowFork' : 'arrowThreat';
      const color = isFork ? '#1bb39a' : '#e0a838';
      activeThreats.forEach((threat) => {
        if (threat.from && threat.from.length > 0) {
          drawArrow(threat.from[0], threat.target, color, marker, false, 4, Boolean(animatedMove));
        }
      });
    }

    // Show best-move ghost arrow if requested via Hint or "Show best" after blunder
    if (state.hintMove !== null && snap.isLive && !isOver && board[state.hintMove] === null) {
      // Draw a subtle target circle + marker from center or nearest friendly piece
      const [cx, cy] = CELL_CENTERS[state.hintMove];
      const ring = createSvgEl('circle', {
        cx,
        cy,
        r: 36,
        fill: 'rgba(92, 156, 230, 0.12)',
        stroke: '#5c9ce6',
        'stroke-width': 3,
        'stroke-dasharray': '7 5',
      });
      dom.overlayArrows.appendChild(ring);
      animate(ring, { scale: [0.7, 1], opacity: [0, 1], duration: 280, ease: 'outBack' });
    }

    if (state.showBestArrow && lastMove && lastMove.classification && lastMove.classification.bestMove !== lastMove.index) {
      const bestIdx = lastMove.classification.bestMove;
      drawArrow(lastMove.index, bestIdx, '#5c9ce6', 'arrowHint', true, 4, true);
    }

    // Handle celebratory/dramatic effects on newly played move
    if (animatedMove && animatedMove.classification) {
      const cls = animatedMove.classification;
      if (cls.type === 'brilliant') {
        spawnRipple(animatedMove.index, cls.color, 64, 4);
        spawnBurst(animatedMove.index, cls.color, 14, 62);
        showToast(cls.isFork ? `Brilliant fork` : `Brilliant move`, cls.color);
      } else if (cls.type === 'great') {
        spawnRipple(animatedMove.index, cls.color, 50, 3);
        showToast(`Great move`, cls.color);
      } else if (cls.type === 'blunder') {
        shakeBoard();
        spawnRipple(animatedMove.index, cls.color, 56, 4);
        showToast(`Blunder`, cls.color);
      } else if (cls.type === 'mistake') {
        animate(cellEls[animatedMove.index], {
          translateX: [0, -4, 4, -2, 0],
          duration: 280,
          ease: 'inOutSine',
        });
      }
    }

    // Handle game-over visuals
    if (isOver) {
      if (status.outcome === 'checkmate' && status.line) {
        if (animatedMove) {
          animateCheckmate(status.line);
          showToast(`Checkmate · ${status.result}`, '#e6c25b');
        } else {
          // Static beam when scrubbing history
          const [a, , c] = status.line;
          const [x1, y1] = CELL_CENTERS[a];
          const [x2, y2] = CELL_CENTERS[c];
          dom.overlayWinBeam.appendChild(createSvgEl('path', {
            d: `M ${x1} ${y1} L ${x2} ${y2}`,
            stroke: '#e6c25b',
            'stroke-width': 8,
            'stroke-linecap': 'round',
            fill: 'none',
            opacity: 0.9,
          }));
        }
      } else if (animatedMove && (status.outcome === 'stalemate' || status.outcome === 'draw' || status.outcome === 'repetition')) {
        animateStalemateOrDraw(status.outcome);
        showToast(`${status.label} · ½-½`, '#9b9ea8');
      }
    }

    // Active turn indicator strips
    dom.stripX.classList.toggle('is-turn', !isOver && turn === 'X');
    dom.stripO.classList.toggle('is-turn', !isOver && turn === 'O');
  }

  function updateAnalysisPanel() {
    const snap = getDisplaySnapshot();
    const last = snap.lastMove;
    const status = snap.status;
    const acc = E.computeAccuracy(state.history);

    dom.accX.textContent = acc.X !== null ? `${acc.X}%` : '—';
    dom.accO.textContent = acc.O !== null ? `${acc.O}%` : '—';
    dom.moveCounter.textContent = `Move ${snap.ply}`;

    // Eval bar update
    let evalObj = { text: '0.0', pct: 50 };
    if (status && status.over && status.outcome === 'checkmate') {
      evalObj = status.winner === 'X' ? { text: '1-0', pct: 100 } : { text: '0-1', pct: 0 };
    } else if (status && status.over) {
      evalObj = { text: '½-½', pct: 50 };
    } else if (last && last.classification) {
      evalObj = last.classification.evalAfter;
    }
    animateEvalBar(evalObj);

    // Verdict card update
    if (!last) {
      dom.verdictBadge.dataset.type = 'ready';
      dom.verdictSymbol.textContent = snap.turn;
      dom.verdictTitle.textContent =
        state.opponent === 'bot' && state.humanSide !== 'X' ? 'Bot opens' : 'Your turn';
      dom.verdictEval.textContent = '0.0';
      dom.verdictDesc.textContent =
        state.mode === 'classic'
          ? 'Place X on any square. Every move is graded for tactics, forks, and blunders.'
          : 'Max 3 pieces per side. Your oldest piece lifts when you place a 4th.';
      dom.verdictFooter.classList.add('is-hidden');
      dom.showBestBtn.classList.add('is-hidden');
    } else {
      const cls = last.classification;
      const badgeType =
        status && status.over && status.outcome === 'timeout'
          ? 'timeout'
          : status && status.over && status.outcome !== 'checkmate'
          ? (status.outcome === 'stalemate' ? 'stalemate' : 'draw')
          : cls.type;
      const badgeSym =
        status && status.over && status.outcome === 'timeout'
          ? '⏱'
          : status && status.over && status.outcome !== 'checkmate'
          ? '½'
          : cls.symbol;

      dom.verdictBadge.dataset.type = badgeType;
      dom.verdictSymbol.textContent = badgeSym;

      if (status && status.over) {
        dom.verdictTitle.textContent = status.label;
        dom.verdictEval.textContent = status.result;
        dom.verdictDesc.textContent = status.reason;
      } else {
        dom.verdictTitle.textContent = `${last.player} played ${cls.coord} · ${cls.label}`;
        dom.verdictEval.textContent = evalObj.text;
        dom.verdictDesc.textContent = cls.note;
      }

      dom.verdictFooter.classList.remove('is-hidden');
      dom.verdictShift.textContent = `Eval ${cls.evalBefore.text} → ${cls.evalAfter.text}`;

      const canShowBest =
        cls.bestMove !== last.index &&
        ['inaccuracy', 'mistake', 'blunder'].includes(cls.type);
      dom.showBestBtn.classList.toggle('is-hidden', !canShowBest);
      dom.showBestBtn.textContent = state.showBestArrow ? 'Hide best' : `Show ${cls.bestCoord}`;

      animate(dom.verdictBadge, {
        scale: [0.85, 1],
        duration: 240,
        ease: 'outBack',
      });
    }

    // Update summary tally chips
    for (const key of Object.keys(state.tallies)) {
      const el = document.getElementById(`cnt-${key}`);
      if (el) el.textContent = String(state.tallies[key]);
    }

    // History nav buttons
    const canUndo = state.history.length > 0 && !state.isLocked;
    dom.undoBtn.disabled = !canUndo;
    dom.drawBtn.disabled = Boolean(state.status && state.status.over) || state.history.length < 2 || state.isLocked;
    dom.hintBtn.disabled = Boolean(state.status && state.status.over) || !snap.isLive || state.isLocked;

    const currentIdx = state.viewIndex >= 0 ? state.viewIndex : state.history.length - 1;
    dom.stepBackBtn.disabled = state.history.length === 0 || currentIdx <= 0;
    dom.stepFwdBtn.disabled = state.history.length === 0 || currentIdx >= state.history.length - 1;

    renderHistoryList();
  }

  function renderHistoryList() {
    if (state.history.length === 0) {
      dom.historyEmpty.classList.remove('is-hidden');
      dom.historyList.innerHTML = '';
      return;
    }

    dom.historyEmpty.classList.add('is-hidden');
    dom.historyList.innerHTML = '';
    const activeIdx = state.viewIndex >= 0 ? state.viewIndex : state.history.length - 1;

    for (let i = 0; i < state.history.length; i += 2) {
      const li = document.createElement('li');
      li.className = 'history-row';

      const num = document.createElement('span');
      num.className = 'history-num';
      num.textContent = `${Math.floor(i / 2) + 1}.`;
      li.appendChild(num);

      for (let offset = 0; offset < 2; offset++) {
        const idx = i + offset;
        if (idx >= state.history.length) {
          li.appendChild(document.createElement('span'));
          continue;
        }
        const rec = state.history[idx];
        const cls = rec.classification;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `history-ply ${idx === activeIdx ? 'is-current' : ''}`;
        btn.innerHTML = `
          <span class="ply-coord">${cls.coord}</span>
          <span class="ply-sym" style="color:${cls.color}">${cls.symbol}</span>
        `;
        btn.title = `${rec.player} ${cls.coord} — ${cls.label}: ${cls.note}`;
        btn.addEventListener('click', () => scrubTo(idx));
        li.appendChild(btn);
      }

      dom.historyList.appendChild(li);
    }

    // Keep latest row in view
    dom.historyScroll.scrollTop = dom.historyScroll.scrollHeight;
  }

  function recomputeTallies() {
    state.tallies = {
      brilliant: 0,
      great: 0,
      best: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
    };
    for (const rec of state.history) {
      const t = rec.classification && rec.classification.type;
      if (t && state.tallies[t] !== undefined) {
        state.tallies[t]++;
      }
    }
  }

  function handleCellClick(index) {
    if (state.isLocked) return;
    if (state.status && state.status.over) return;
    if (state.viewIndex !== -1 && state.viewIndex < state.history.length - 1) {
      // Clicking board while reviewing snaps back to live head first
      state.viewIndex = -1;
      renderBoard();
      updateAnalysisPanel();
      return;
    }
    if (state.opponent === 'bot' && state.turn !== state.humanSide) return;
    if (state.board[index] !== null) return;

    playMove(index, false);
  }

  function playMove(index, isBot = false) {
    const player = state.turn;
    const prevBoard = state.board.slice();
    const prevQueues = { X: state.queues.X.slice(), O: state.queues.O.slice() };

    const classification = E.classifyMove(
      prevBoard,
      player,
      index,
      state.mode,
      prevQueues,
      state.positionCounts
    );
    if (!classification) return;

    // Commit move to live state
    state.board = classification.nextBoard;
    state.queues = classification.nextQueues;
    state.turn = E.opponent(player);
    state.hintMove = null;
    state.showBestArrow = false;
    state.viewIndex = -1;

    if (state.mode === 'threefold') {
      const k = E.threefoldKey(state.board, state.turn, state.queues);
      state.positionCounts.set(k, (state.positionCounts.get(k) || 0) + 1);
    }

    state.status = classification.statusAfter;

    // Award time-control increment & manage dual chess clock
    const tc = TIME_CONTROLS[state.clockMode];
    if (state.clockMode !== 'unlimited') {
      if (state.clockStarted && tc.incMs > 0) {
        state.clockMs[player] += tc.incMs;
        flashIncrement(player, tc.incMs);
      }
      state.lowTimeSec[player] = null;
      if (state.status.over) {
        stopClock();
      } else {
        startClockIfNeeded();
      }
      renderClocks();
    }

    const record = {
      index,
      player,
      boardBefore: prevBoard,
      queuesBefore: prevQueues,
      boardAfter: state.board.slice(),
      queuesAfter: { X: state.queues.X.slice(), O: state.queues.O.slice() },
      classification,
    };
    state.history.push(record);
    recomputeTallies();

    // Score update on game over
    if (state.status.over) {
      if (state.status.winner === 'X') state.scores.X++;
      else if (state.status.winner === 'O') state.scores.O++;
      else state.scores.draw++;
      updatePlayerNames();
    }

    // Audio feedback
    AudioFX.woodClack(player);
    if (state.status.over) {
      AudioFX.verdict(state.status.outcome);
    } else {
      AudioFX.verdict(classification.type);
    }

    renderBoard({ animatedMove: record });
    updateAnalysisPanel();

    // Schedule bot reply if applicable
    if (!state.status.over && state.opponent === 'bot' && state.turn !== state.humanSide) {
      state.isLocked = true;
      const baseDelay = TIME_CONTROLS[state.clockMode].botDelayMs;
      const delay = isBot ? Math.max(150, baseDelay - 60) : baseDelay;
      state.botTimer = setTimeout(() => {
        state.isLocked = false;
        const botIdx = E.pickBotMove(state.board, state.turn, state.difficulty, state.mode, state.queues);
        if (botIdx !== null) playMove(botIdx, true);
      }, delay);
    }
  }

  function scrubTo(idx) {
    if (state.history.length === 0) return;
    if (idx < -1) idx = -1;
    if (idx >= state.history.length) idx = state.history.length - 1;
    state.viewIndex = idx;
    state.showBestArrow = false;
    state.hintMove = null;
    renderBoard({ isScrub: true });
    updateAnalysisPanel();
  }

  function undoMove() {
    if (state.history.length === 0 || state.isLocked) return;
    if (state.botTimer) clearTimeout(state.botTimer);
    state.isLocked = false;

    // In bot mode, pop back to human's last turn when possible
    let steps = 1;
    if (
      state.opponent === 'bot' &&
      state.history.length >= 2 &&
      state.history[state.history.length - 1].player !== state.humanSide
    ) {
      steps = 2;
    }

    for (let s = 0; s < steps; s++) {
      const removed = state.history.pop();
      if (!removed) break;
      state.board = removed.boardBefore.slice();
      state.queues = { X: removed.queuesBefore.X.slice(), O: removed.queuesBefore.O.slice() };
      state.turn = removed.player;
    }

    // Rebuild repetition counts accurately
    state.positionCounts = new Map();
    if (state.mode === 'threefold') {
      const k0 = E.threefoldKey(E.emptyBoard(), 'X', { X: [], O: [] });
      state.positionCounts.set(k0, 1);
      for (const rec of state.history) {
        const k = E.threefoldKey(rec.boardAfter, E.opponent(rec.player), rec.queuesAfter);
        state.positionCounts.set(k, (state.positionCounts.get(k) || 0) + 1);
      }
    }

    state.status = E.getGameStatus(state.board, state.turn, state.mode, state.queues, state.positionCounts);
    state.viewIndex = -1;
    state.hintMove = null;
    state.showBestArrow = false;
    recomputeTallies();
    renderBoard();
    updateAnalysisPanel();
    AudioFX.woodClack('O');
  }

  function offerDraw() {
    if (state.status && state.status.over) return;
    if (state.history.length < 2) return;

    if (state.opponent === 'pvp') {
      finalizeAgreedDraw('Draw by agreement');
      return;
    }

    // In bot mode, accept draw if eval is balanced or bot is losing!
    const analysis = E.analyzePosition(state.board, state.turn, state.mode, state.queues);
    const botSide = E.opponent(state.humanSide);
    const botScore = botSide === 'X' ? analysis.evalBefore : -analysis.evalBefore;

    if (botScore <= 10) {
      finalizeAgreedDraw('Bot accepted your draw offer');
    } else {
      showToast('Bot declined — playing for a win', '#e0a838');
      AudioFX.verdict('inaccuracy');
    }
  }

  function finalizeAgreedDraw(reason) {
    if (state.botTimer) clearTimeout(state.botTimer);
    stopClock();
    state.isLocked = false;
    state.status = {
      over: true,
      result: '½-½',
      outcome: 'draw',
      winner: null,
      line: null,
      label: 'Draw',
      reason,
    };
    state.scores.draw++;
    cellEls.forEach((c) => {
      c.style.opacity = '';
      c.style.transform = '';
    });
    updatePlayerNames();
    renderClocks();
    renderBoard();
    updateAnalysisPanel();
    animateStalemateOrDraw('draw');
    showToast('Draw · ½-½', '#9b9ea8');
    AudioFX.verdict('draw');
  }

  function showHint() {
    if (state.status && state.status.over) return;
    if (state.viewIndex !== -1 && state.viewIndex < state.history.length - 1) return;
    const analysis = E.analyzePosition(state.board, state.turn, state.mode, state.queues);
    if (!analysis.bestMove) return;

    state.hintMove = analysis.bestMove.index;
    renderBoard();
    showToast(`Engine suggests ${E.coord(analysis.bestMove.index)}`, '#5c9ce6');
  }

  function resetGame(playEntrance = false) {
    if (state.botTimer) clearTimeout(state.botTimer);
    stopClock();
    state.isLocked = false;
    const tc = TIME_CONTROLS[state.clockMode];
    state.clockMs = { X: tc.initialMs, O: tc.initialMs };
    state.clockStarted = false;
    state.lowTimeSec = { X: null, O: null };
    state.board = E.emptyBoard();
    state.queues = { X: [], O: [] };
    state.turn = 'X';
    state.history = [];
    state.positionCounts = new Map();
    if (state.mode === 'threefold') {
      state.positionCounts.set(E.threefoldKey(state.board, 'X', state.queues), 1);
    }
    state.status = E.getGameStatus(state.board, 'X', state.mode, state.queues, state.positionCounts);
    state.viewIndex = -1;
    state.hintMove = null;
    state.showBestArrow = false;
    recomputeTallies();

    updateModeHint();

    cellEls.forEach((c) => {
      c.style.opacity = '';
      c.style.transform = '';
    });
    updatePlayerNames();
    renderClocks();
    renderBoard();
    updateAnalysisPanel();

    if (playEntrance) {
      animate(cellEls, {
        scale: [0.88, 1],
        opacity: [0, 1],
        delay: stagger(42, { grid: [3, 3], from: 'center' }),
        duration: 420,
        ease: 'outBack',
      });
    }

    // If human chose O against Bot, let Bot open!
    if (state.opponent === 'bot' && state.humanSide === 'O') {
      state.isLocked = true;
      state.botTimer = setTimeout(() => {
        state.isLocked = false;
        const botIdx = E.pickBotMove(state.board, 'X', state.difficulty, state.mode, state.queues);
        if (botIdx !== null) playMove(botIdx, true);
      }, 420);
    }
  }

  function bindControls() {
    // Segmented Mode selector
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode === state.mode) return;
        state.mode = mode;
        document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
        resetGame(true);
      });
    });

    // Segmented Time control selector (No limit, Rapid, Blitz, Bullet)
    document.querySelectorAll('[data-clock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const clock = btn.dataset.clock;
        if (clock === state.clockMode) return;
        state.clockMode = clock;
        document.querySelectorAll('[data-clock]').forEach((b) => b.classList.toggle('is-active', b === btn));
        resetGame(true);
      });
    });

    // Segmented Opponent selector
    document.querySelectorAll('[data-opponent]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opp = btn.dataset.opponent;
        if (opp === state.opponent) return;
        state.opponent = opp;
        document.querySelectorAll('[data-opponent]').forEach((b) => b.classList.toggle('is-active', b === btn));
        resetGame(true);
      });
    });

    // Difficulty selector
    document.querySelectorAll('[data-difficulty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.difficulty;
        state.difficulty = diff;
        document.querySelectorAll('[data-difficulty]').forEach((b) => b.classList.toggle('is-active', b === btn));
        updatePlayerNames();
      });
    });

    // Human side selector
    document.querySelectorAll('[data-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const side = btn.dataset.side;
        if (side === state.humanSide) return;
        state.humanSide = side;
        document.querySelectorAll('[data-side]').forEach((b) => b.classList.toggle('is-active', b === btn));
        resetGame(true);
      });
    });

    // Sound toggle
    dom.soundToggle.addEventListener('click', () => {
      const muted = AudioFX.toggleMute();
      dom.soundIconOn.classList.toggle('is-hidden', muted);
      dom.soundIconOff.classList.toggle('is-hidden', !muted);
    });

    // Action buttons
    dom.undoBtn.addEventListener('click', undoMove);
    dom.hintBtn.addEventListener('click', showHint);
    dom.drawBtn.addEventListener('click', offerDraw);
    dom.newGameBtn.addEventListener('click', () => resetGame(true));

    dom.showBestBtn.addEventListener('click', () => {
      state.showBestArrow = !state.showBestArrow;
      renderBoard();
      updateAnalysisPanel();
    });

    dom.stepBackBtn.addEventListener('click', () => {
      const cur = state.viewIndex >= 0 ? state.viewIndex : state.history.length - 1;
      if (cur > 0) scrubTo(cur - 1);
    });

    dom.stepFwdBtn.addEventListener('click', () => {
      const cur = state.viewIndex >= 0 ? state.viewIndex : state.history.length - 1;
      scrubTo(cur + 1);
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (KEY_TO_CELL[key] !== undefined) {
        e.preventDefault();
        handleCellClick(KEY_TO_CELL[key]);
      } else if (key === 'z') {
        undoMove();
      } else if (key === 'h') {
        showHint();
      } else if (key === 'r') {
        resetGame(true);
      } else if (e.key === 'ArrowLeft') {
        const cur = state.viewIndex >= 0 ? state.viewIndex : state.history.length - 1;
        if (state.history.length > 0 && cur > 0) scrubTo(cur - 1);
      } else if (e.key === 'ArrowRight') {
        const cur = state.viewIndex >= 0 ? state.viewIndex : state.history.length - 1;
        if (state.history.length > 0) scrubTo(cur + 1);
      }
    });
  }

  function playIntroChoreography() {
    const tl = createTimeline({ defaults: { ease: 'outExpo' } });
    tl.add('.topbar', {
      opacity: [0, 1],
      translateY: [-8, 0],
      duration: 380,
    })
      .add(cellEls, {
        scale: [0.85, 1],
        opacity: [0, 1],
        delay: stagger(38, { grid: [3, 3], from: 'center' }),
        duration: 420,
        ease: 'outBack',
      }, '-=220')
      .add('.eval-bar', {
        opacity: [0, 1],
        translateY: [10, 0],
        duration: 340,
      }, '-=300')
      .add('.panel-card', {
        opacity: [0, 1],
        translateY: [12, 0],
        delay: stagger(55),
        duration: 380,
      }, '-=320');
  }

  // Boot
  buildBoardCells();
  bindControls();
  resetGame(false);
  playIntroChoreography();
})();
