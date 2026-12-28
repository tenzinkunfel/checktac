/**
 * Procedural Web Audio Foley for CheckTac
 * Synthesizes tactile wooden piece clacks and subtle chess-verdict cues offline.
 */
(function (root) {
  'use strict';

  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, type, startOffset, duration, gainPeak, endFreq = null) {
    const ac = ensureContext();
    if (!ac) return;
    const t0 = ac.currentTime + startOffset;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  function woodClack(player = 'X') {
    const ac = ensureContext();
    if (!ac) return;
    const base = player === 'X' ? 210 : 172;
    tone(base, 'triangle', 0, 0.065, 0.14, base * 0.55);
    tone(base * 2.4, 'sine', 0, 0.032, 0.055, base * 1.1);
  }

  function verdict(type) {
    if (muted) return;
    switch (type) {
      case 'brilliant':
        // Bright major-9th arpeggio chime
        tone(523.25, 'sine', 0.05, 0.32, 0.09);
        tone(659.25, 'sine', 0.11, 0.34, 0.085);
        tone(783.99, 'sine', 0.17, 0.38, 0.08);
        tone(1174.66, 'triangle', 0.23, 0.45, 0.06);
        break;
      case 'great':
        tone(523.25, 'sine', 0.04, 0.22, 0.08);
        tone(783.99, 'sine', 0.12, 0.28, 0.08);
        break;
      case 'best':
        tone(659.25, 'sine', 0.04, 0.16, 0.055);
        break;
      case 'mistake':
      case 'inaccuracy':
        tone(220, 'triangle', 0.05, 0.22, 0.075, 165);
        break;
      case 'blunder':
        // Low muted thud + descending minor interval
        tone(150, 'sawtooth', 0.02, 0.22, 0.065, 92);
        tone(196, 'triangle', 0.06, 0.32, 0.07, 130);
        break;
      case 'checkmate':
        // Resolved tournament triad
        tone(392.0, 'triangle', 0.04, 0.55, 0.09);
        tone(493.88, 'triangle', 0.12, 0.55, 0.085);
        tone(587.33, 'sine', 0.20, 0.65, 0.08);
        tone(783.99, 'sine', 0.28, 0.85, 0.095);
        break;
      case 'stalemate':
      case 'draw':
      case 'repetition':
        // Hollow balanced double knock
        tone(261.63, 'sine', 0.05, 0.24, 0.065);
        tone(261.63, 'triangle', 0.18, 0.32, 0.055, 240);
        break;
      default:
        break;
    }
  }

  function lowTimeTick() {
    if (muted) return;
    tone(880, 'sine', 0, 0.04, 0.045, 760);
  }

  function flagFall() {
    if (muted) return;
    tone(240, 'triangle', 0, 0.16, 0.1, 180);
    tone(180, 'triangle', 0.14, 0.28, 0.1, 110);
  }

  function setMuted(val) {
    muted = Boolean(val);
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    muted = !muted;
    if (!muted) woodClack('X');
    return muted;
  }

  root.CheckTacAudio = {
    woodClack,
    verdict,
    lowTimeTick,
    flagFall,
    setMuted,
    isMuted,
    toggleMute,
  };
})(window);
