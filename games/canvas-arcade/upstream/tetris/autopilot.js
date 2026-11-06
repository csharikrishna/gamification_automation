// Upstream source: https://github.com/FabianoArthur/canvas-arcade/blob/main/src/games/tetris/autopilot.ts
// License: MIT (c) 2026 Fabiano Arthur

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    const { pilotFrame } = require('../pilot');
    const { COLS, ROWS, cellsOf, fits, gravityInterval, dropDistance } = require('./logic');
    module.exports = factory(pilotFrame, COLS, ROWS, cellsOf, fits, gravityInterval, dropDistance);
  } else {
    const pilotFrame = root.CanvasArcadePilot ? root.CanvasArcadePilot.pilotFrame : function(p) { return { pressed: new Set(p), order: p.slice(), held: new Set(), pointerX: null }; };
    const L = root.CanvasArcadeTetrisLogic;
    root.CanvasArcadeTetrisAutopilot = factory(pilotFrame, L.COLS, L.ROWS, L.cellsOf, L.fits, L.gravityInterval, L.dropDistance);
  }
})(typeof self !== 'undefined' ? self : this, function(pilotFrame, COLS, ROWS, cellsOf, fits, gravityInterval, dropDistance) {
  /** Steps between pilot inputs — slow enough to watch, but never slower than gravity allows. */
  const DEFAULT_PACE = 3;

  /** Classic heuristic weights (height, lines, holes, bumpiness). */
  function evaluate(board) {
    const full = board.filter((row) => row.every((c) => c !== null)).length;
    const rest = board.filter((row) => !row.every((c) => c !== null));
    while (rest.length < ROWS) rest.unshift(Array(COLS).fill(null));
    const heights = [];
    let holes = 0;
    for (let x = 0; x < COLS; x++) {
      let top = ROWS;
      for (let y = 0; y < ROWS; y++) {
        if (rest[y] && rest[y][x] !== null) {
          top = Math.min(top, y);
        } else if (top < y) {
          holes++;
        }
      }
      heights.push(ROWS - top);
    }
    let bump = 0;
    for (let x = 1; x < COLS; x++) {
      bump += Math.abs((heights[x] || 0) - (heights[x - 1] || 0));
    }
    return {
      height: heights.reduce((a, b) => a + b, 0),
      holes,
      bump,
      lines: full
    };
  }

  function bestPlan(s) {
    let best = null;
    for (let rot = 0; rot < 4; rot++) {
      const rotated = { ...s.piece, rot };
      if (!fits(s.board, rotated)) continue;
      for (const dir of [-1, 1]) {
        for (let x = rotated.x; ; x += dir) {
          const p = { ...rotated, x };
          if (!fits(s.board, p)) break;
          let y = p.y;
          while (fits(s.board, { ...p, y: y + 1 })) y++;
          const board = s.board.map((row) => [...row]);
          for (const c of cellsOf({ ...p, y })) {
            const row = board[c.y];
            if (row) row[c.x] = p.type;
          }
          const e = evaluate(board);
          // Classic Pierre Dellacherie weights
          const score = -0.51 * e.height + 0.76 * e.lines - 0.36 * e.holes - 0.18 * e.bump;
          if (!best || score > best.score) {
            best = { plan: { rot, x }, score };
          }
        }
      }
    }
    return best ? best.plan : { rot: s.piece.rot, x: s.piece.x };
  }

  /** Demo-mode player: pick the best landing spot, rotate, slide, drop smoothly and steadily. */
  function tetrisPilot(config) {
    let plan = null;
    let delay = 0;
    const mode = (config && config.mode) || 'steady';
    const thinkDelay = (config && config.thinkDelay) !== undefined ? config.thinkDelay : 14;
    const moveDelay = (config && config.moveDelay) !== undefined ? config.moveDelay : 8;
    const groundDelay = (config && config.groundDelay) !== undefined ? config.groundDelay : 12;
    let groundedFrames = 0;

    return function(s) {
      if (plan === null || (s.events && s.events.includes('lock'))) {
        plan = bestPlan(s);
        delay = mode === 'steady' ? thinkDelay : 1;
        groundedFrames = 0;
      }

      if (delay > 0) {
        delay--;
        return pilotFrame();
      }

      // 1. Rotate to planned orientation
      if (s.piece.rot !== plan.rot) {
        delay = mode === 'steady' ? moveDelay : 1;
        return pilotFrame(['up']);
      }

      // 2. Slide horizontally to planned column
      if (s.piece.x !== plan.x) {
        delay = mode === 'steady' ? moveDelay : 1;
        return pilotFrame([s.piece.x < plan.x ? 'right' : 'left']);
      }

      // 3. Steady descent down matrix
      if (mode === 'steady') {
        const onGround = !fits(s.board, { ...s.piece, y: s.piece.y + 1 });
        if (onGround) {
          groundedFrames++;
          if (groundedFrames >= groundDelay) {
            plan = null;
            return pilotFrame(['action']); // lock after resting on ground
          }
          return pilotFrame(); // rest in socket visibly before locking
        }
        groundedFrames = 0;
        return pilotFrame([], ['down']); // smooth, steady soft drop
      }

      // Instant mode fallback
      plan = null;
      return pilotFrame(['action']);
    };
  }

  return { evaluate, bestPlan, tetrisPilot };
});
