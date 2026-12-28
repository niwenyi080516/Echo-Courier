/**
 * Echo Courier — deterministic, dependency-free turn engine.
 *
 * All exported actions return a new game state (including refused actions,
 * which may return the previous state). The input state is never mutated.
 */
const MOVES = Object.freeze({
  up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0], wait: [0, 0],
});
const TILES = new Set(['#', '.', 'S', 'E', '*', 'P', 'G']);
const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;
const copy = p => ({ x: p.x, y: p.y });
const key = ({ x, y }) => `${x},${y}`;

/** Inspect the map, checking the contract and creating independent positions. */
function parseLevel(level) {
  const grid = level?.grid;
  if (!Array.isArray(grid) || !grid.length || !grid.every(row => typeof row === 'string' && row.length === grid[0].length && row.length > 0)) {
    throw new TypeError('关卡地图必须是由等宽非空字符串组成的数组。');
  }
  let start = null, exit = null, totalCrystals = 0;
  const plates = [];
  grid.forEach((row, y) => {
    [...row].forEach((tile, x) => {
      if (!TILES.has(tile)) throw new Error(`未知地图方块 ${tile}（${x}, ${y}）。`);
      if (tile === 'S') {
        if (start) throw new Error('关卡只能有一个起点。');
        start = { x, y };
      } else if (tile === 'E') {
        if (exit) throw new Error('关卡只能有一个出口。');
        exit = { x, y };
      } else if (tile === '*') {
        totalCrystals++;
      } else if (tile === 'P') {
        plates.push({ x, y });
      }
    });
  });
  if (!start || !exit) throw new Error('关卡需要一个起点和一个出口。');
  return { start, plates, totalCrystals };
}

/** Create a fresh time loop. A room with no plates has no power requirement. */
function fresh(level, echoPath, status) {
  const grid = [...level.grid];
  const safeLevel = { ...level, grid };
  const { start, plates, totalCrystals } = parseLevel(safeLevel);
  const replay = echoPath.map(copy);
  return {
    level: safeLevel,
    player: copy(start),
    echo: replay.length > 0 ? copy(replay[0]) : null,
    echoPath: replay,
    path: [copy(start)],
    turn: 0,
    gatesOpen: plates.length === 0,
    collected: [],
    totalCrystals,
    won: false,
    status,
  };
}

/** Construct a new game. */
export function createGame(level) {
  // Validate before dereferencing grid so malformed input receives a meaningful error.
  parseLevel(level);
  return fresh(level, [], '新的时间线。收集所有星钥，再前往出口。');
}

/** Outside of a level is always a wall, including noninteger lookups. */
export function tileAt(state, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return '#';
  return state?.level?.grid?.[y]?.[x] ?? '#';
}

/** Replay an actual path as a single invulnerable echo, then begin a new loop. */
export function rewind(state) {
  if (!state || !Array.isArray(state.path)) throw new TypeError('时间线无效。');
  if (state.path.length < 2) {
    return { ...state, status: '还没有录制任何行动。移动或等待一拍再回响。' };
  }
  return fresh(
    state.level,
    state.path,
    `已生成回声：将重演 ${state.path.length - 1} 拍，然后停留在终点。可与回声同时踩亮压力板。`,
  );
}

/** Reset a room, removing both the current recording and the previous echo. */
export function restart(state) {
  return fresh(state.level, [], '已重置关卡，回声和记录已清除。');
}

/**
 * Advance a single beat. Gates use the state at the start of the beat;
 * all pressure plates must be occupied after both characters advance.
 * The resulting open gate latches until the next rewind / restart.
 */
export function step(state, dir) {
  if (state.won) return state;
  if (typeof dir !== 'string' || !Object.hasOwn(MOVES, dir)) {
    return { ...state, status: '请选择有效方向，或等待一拍。' };
  }

  const [dx, dy] = MOVES[dir];
  const target = { x: state.player.x + dx, y: state.player.y + dy };
  const targetTile = tileAt(state, target.x, target.y);
  const blocked = targetTile === '#' || (targetTile === 'G' && !state.gatesOpen);
  const player = copy(blocked ? state.player : target);
  const turn = state.turn + 1;
  const echo = state.echoPath.length > 0
    ? copy(state.echoPath[Math.min(turn, state.echoPath.length - 1)])
    : null;
  const path = [...state.path, copy(player)];
  const collected = [...state.collected];
  const playerTile = tileAt(state, player.x, player.y);
  const gotCrystal = playerTile === '*' && !collected.includes(key(player));
  if (gotCrystal) collected.push(key(player));

  const { plates } = parseLevel(state.level);
  const gatesOpen = state.gatesOpen || plates.every(p => same(p, player) || same(p, echo));
  const charged = gatesOpen && !state.gatesOpen;
  const won = playerTile === 'E' && collected.length === state.totalCrystals && gatesOpen;
  let status;
  if (won) {
    status = '投递成功！时间线已稳定。';
  } else if (charged) {
    status = '所有压力板同步点亮！门已持续解锁。';
  } else if (gotCrystal) {
    status = `星钥已收集（${collected.length}/${state.totalCrystals}）。`;
  } else if (playerTile === 'E') {
    status = collected.length < state.totalCrystals
      ? `出口已找到，还差 ${state.totalCrystals - collected.length} 枚星钥。`
      : '还需让所有压力板同步点亮。';
  } else if (blocked) {
    status = targetTile === 'G'
      ? '门还没充能。压力板需要同时被踩住；本次尝试仍消耗一拍。'
      : '前方有障碍，本次尝试仍消耗一拍。';
  } else if (dir === 'wait') {
    status = '等待一拍，回声继续行动。';
  } else if (playerTile === 'P') {
    status = '踩住压力板，等待回声在另一端配合。';
  } else {
    status = echo ? '回声正在重演记录。' : '正在记录你的行进轨迹。';
  }
  return {
    ...state,
    player,
    echo,
    path,
    turn,
    gatesOpen,
    collected,
    won,
    status,
  };
}
