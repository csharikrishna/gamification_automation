// Upstream source: https://github.com/FabianoArthur/canvas-arcade/blob/main/src/games/tetris/logic.ts
// License: MIT (c) 2026 Fabiano Arthur

(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CanvasArcadeTetrisLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  const COLS = 10;
  /** Two hidden rows above the 20 visible ones, where pieces spawn. */
  const HIDDEN_ROWS = 2;
  const ROWS = 20 + HIDDEN_ROWS;
  const LOCK_DELAY = 30; // steps (0.5 s @ 60fps)
  const MAX_LOCK_RESETS = 15;
  const DAS = 10; // steps before a held direction auto-repeats
  const ARR = 2; // steps between repeats
  const DEFAULT_SOFT_DROP_INTERVAL = 6;
  const LINE_POINTS = [0, 100, 300, 500, 800];
  const SPAWN_X = 3;
  const SPAWN_Y = 1;

  const PIECE_TYPES = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];

  /** Spawn-state cells inside each piece's box (y down). */
  const SHAPES = {
    I: {
      size: 4,
      cells: [
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 }
      ]
    },
    J: {
      size: 3,
      cells: [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 }
      ]
    },
    L: {
      size: 3,
      cells: [
        { x: 2, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 }
      ]
    },
    O: {
      size: 4,
      cells: [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 1 }
      ]
    },
    S: {
      size: 3,
      cells: [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 }
      ]
    },
    T: {
      size: 3,
      cells: [
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 2, y: 1 }
      ]
    },
    Z: {
      size: 3,
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 1 }
      ]
    }
  };

  /**
   * SRS wall-kick tests for clockwise rotation from state `from`, in the
   * guideline's y-up convention (converted when applied).
   */
  const KICKS_JLSTZ = [
    [
      { x: 0, y: 0 },
      { x: -1, y: 0 },
      { x: -1, y: 1 },
      { x: 0, y: -2 },
      { x: -1, y: -2 }
    ], // 0→R
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: -1 },
      { x: 0, y: 2 },
      { x: 1, y: 2 }
    ], // R→2
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: -2 },
      { x: 1, y: -2 }
    ], // 2→L
    [
      { x: 0, y: 0 },
      { x: -1, y: 0 },
      { x: -1, y: -1 },
      { x: 0, y: 2 },
      { x: -1, y: 2 }
    ]  // L→0
  ];

  const KICKS_I = [
    [
      { x: 0, y: 0 },
      { x: -2, y: 0 },
      { x: 1, y: 0 },
      { x: -2, y: -1 },
      { x: 1, y: 2 }
    ], // 0→R
    [
      { x: 0, y: 0 },
      { x: -1, y: 0 },
      { x: 2, y: 0 },
      { x: -1, y: 2 },
      { x: 2, y: -1 }
    ], // R→2
    [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: -1, y: 0 },
      { x: 2, y: 1 },
      { x: -1, y: -2 }
    ], // 2→L
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: -2, y: 0 },
      { x: 1, y: -2 },
      { x: -2, y: 1 }
    ]  // L→0
  ];

  /** Board cells covered by a piece. Rotating clockwise in an n×n box maps (x, y) → (n−1−y, x). */
  function cellsOf(p) {
    const { size, cells } = SHAPES[p.type];
    const turns = p.type === 'O' ? 0 : ((p.rot % 4) + 4) % 4;
    return cells.map((c) => {
      let { x, y } = c;
      for (let i = 0; i < turns; i++) {
        const nextX = size - 1 - y;
        const nextY = x;
        x = nextX;
        y = nextY;
      }
      return { x: p.x + x, y: p.y + y };
    });
  }

  function fits(board, p) {
    return cellsOf(p).every(
      (c) => c.x >= 0 && c.x < COLS && c.y >= 0 && c.y < ROWS && board[c.y] && board[c.y][c.x] === null
    );
  }

  /** Seconds per row from the Tetris guideline, converted to fixed steps. */
  function gravityInterval(level) {
    const seconds = Math.pow(0.8 - (level - 1) * 0.007, level - 1);
    return Math.max(1, Math.round(seconds * 60));
  }

  function dropDistance(s) {
    let d = 0;
    while (fits(s.board, { ...s.piece, y: s.piece.y + d + 1 })) d++;
    return d;
  }

  function refill(queue, rng) {
    while (queue.length < 7) {
      queue.push(...rng.shuffle(PIECE_TYPES));
    }
  }

  function spawn(s, rng) {
    refill(s.queue, rng);
    const type = s.queue.shift() || 'T';
    refill(s.queue, rng);
    s.piece = { type, rot: 0, x: SPAWN_X, y: SPAWN_Y };
    s.gravityCounter = 0;
    s.lockCounter = 0;
    s.lockResets = 0;
    s.lowestY = s.piece.y;
    if (!fits(s.board, s.piece)) {
      s.status = 'over';
      s.events.push('over');
    }
  }

  function createTetris(rng, options = {}) {
    const s = {
      board: Array.from({ length: ROWS }, () => Array(COLS).fill(null)),
      piece: { type: 'T', rot: 0, x: SPAWN_X, y: SPAWN_Y },
      queue: [],
      lines: 0,
      level: options.startingLevel || 1,
      softDropInterval: options.softDropInterval !== undefined ? options.softDropInterval : DEFAULT_SOFT_DROP_INTERVAL,
      gravityCounter: 0,
      lockCounter: 0,
      lockResets: 0,
      lowestY: SPAWN_Y,
      das: { dir: null, counter: 0 },
      cleared: [],
      score: 0,
      status: 'playing',
      events: []
    };

    // Garbage rows handicap if configured
    if (options.garbageRows && options.garbageRows > 0) {
      const gRows = Math.min(options.garbageRows, 15);
      const palette = ['I', 'J', 'L', 'O', 'S', 'T', 'Z'];
      for (let r = 0; r < gRows; r++) {
        const y = ROWS - 1 - r;
        const holeX = rng.int(COLS);
        for (let x = 0; x < COLS; x++) {
          if (x !== holeX) {
            s.board[y][x] = palette[(r + x) % palette.length];
          }
        }
      }
    }

    spawn(s, rng);
    return s;
  }

  function onMoved(s) {
    if (fits(s.board, { ...s.piece, y: s.piece.y + 1 })) return;
    if (s.lockResets < MAX_LOCK_RESETS) {
      s.lockCounter = 0;
      s.lockResets += 1;
    }
  }

  function shift(s, dx) {
    const moved = { ...s.piece, x: s.piece.x + dx };
    if (!fits(s.board, moved)) return false;
    s.piece = moved;
    s.events.push('shift');
    onMoved(s);
    return true;
  }

  function rotate(s) {
    if (s.piece.type === 'O') return;
    const from = s.piece.rot;
    const table = s.piece.type === 'I' ? KICKS_I : KICKS_JLSTZ;
    const kicks = table[from] || [];
    for (const k of kicks) {
      const candidate = {
        ...s.piece,
        rot: (from + 1) % 4,
        x: s.piece.x + k.x,
        y: s.piece.y - k.y
      };
      if (fits(s.board, candidate)) {
        s.piece = candidate;
        s.events.push('rotate');
        onMoved(s);
        return;
      }
    }
  }

  function lock(s, rng) {
    const cells = cellsOf(s.piece);
    for (const c of cells) {
      const row = s.board[c.y];
      if (row) row[c.x] = s.piece.type;
    }
    s.events.push('lock');

    // Lock out: piece that settles entirely inside the hidden rows ends the game
    if (cells.every((c) => c.y < HIDDEN_ROWS)) {
      s.status = 'over';
      s.events.push('over');
      return;
    }

    const full = [];
    s.board.forEach((row, y) => {
      if (row.every((c) => c !== null)) full.push(y);
    });
    s.cleared = full;
    if (full.length > 0) {
      s.board = s.board.filter((_, y) => !full.includes(y));
      while (s.board.length < ROWS) s.board.unshift(Array(COLS).fill(null));
      s.score += (LINE_POINTS[full.length] || 0) * s.level;
      s.lines += full.length;
      s.events.push(full.length === 4 ? 'tetris' : 'clear');
      const level = 1 + Math.floor(s.lines / 10);
      if (level > s.level) {
        s.level = level;
        s.events.push('level');
      }
    }
    spawn(s, rng);
  }

  function handleHorizontal(s, input) {
    for (const dir of ['left', 'right']) {
      if (input.pressed && input.pressed.has(dir)) {
        shift(s, dir === 'left' ? -1 : 1);
        s.das = { dir, counter: 0 };
      }
    }
    const { dir } = s.das;
    if (dir === null || !input.held || !input.held.has(dir)) {
      s.das = { dir: null, counter: 0 };
      return;
    }
    if (input.pressed && input.pressed.has(dir)) return;
    s.das.counter += 1;
    if (s.das.counter >= DAS && (s.das.counter - DAS) % ARR === 0) {
      shift(s, dir === 'left' ? -1 : 1);
    }
  }

  function updateTetris(s, input, rng) {
    s.events = [];
    s.cleared = [];
    if (s.status !== 'playing') return;

    handleHorizontal(s, input);
    if (input.pressed && input.pressed.has('up')) rotate(s);

    if (input.pressed && input.pressed.has('action')) {
      const d = dropDistance(s);
      s.piece = { ...s.piece, y: s.piece.y + d };
      s.score += d * 2;
      s.events.push('drop');
      lock(s, rng);
      return;
    }

    const grounded = !fits(s.board, { ...s.piece, y: s.piece.y + 1 });
    if (grounded) {
      s.gravityCounter = 0;
      s.lockCounter += 1;
      if (s.lockCounter >= LOCK_DELAY) lock(s, rng);
      return;
    }

    const softDrop = input.held && input.held.has('down');
    const softInterval = s.softDropInterval !== undefined ? s.softDropInterval : DEFAULT_SOFT_DROP_INTERVAL;
    const interval = softDrop
      ? Math.min(softInterval, gravityInterval(s.level))
      : gravityInterval(s.level);
    s.gravityCounter += 1;
    if (s.gravityCounter >= interval) {
      s.gravityCounter = 0;
      s.piece = { ...s.piece, y: s.piece.y + 1 };
      if (softDrop) s.score += 1;
      if (s.piece.y > s.lowestY) {
        s.lowestY = s.piece.y;
        s.lockResets = 0;
      }
      s.lockCounter = 0;
    }
  }

  return {
    COLS,
    HIDDEN_ROWS,
    ROWS,
    LOCK_DELAY,
    PIECE_TYPES,
    SHAPES,
    cellsOf,
    fits,
    gravityInterval,
    dropDistance,
    createTetris,
    updateTetris
  };
});
