import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, rewind, restart, tileAt } from './engine.mjs';

const level = grid => ({ name: '测试关卡', subtitle: '', hint: '', grid });
const route = (state, dirs) => dirs.reduce(step, state);
const puzzle = level(['########', '#SP..###', '#.P.G*E#', '#....###', '########']);
const origin = { x: 1, y: 1 };

test('creates independent level and starting position, counts stars', () => {
  const original = level(['######', '#S**E#', '######']);
  const a = createGame(original);
  const b = createGame(original);
  assert.equal(a.totalCrystals, 2);
  assert.equal(a.gatesOpen, true);
  assert.equal(a.turn, 0);
  assert.equal(a.echo, null);
  assert.deepEqual(a.player, origin);
  assert.deepEqual(a.path, [origin]);
  assert.notEqual(a.path[0], a.player);
  assert.notEqual(a.player, b.player);
  assert.notEqual(a.level.grid, original.grid);
  assert.notEqual(a.level.grid, b.level.grid);
});

test('validates levels and safe tile bounds', () => {
  assert.throws(() => createGame(null));
  assert.throws(() => createGame(level(['S.E', '##'])));
  assert.throws(() => createGame(level(['S?E'])));
  assert.throws(() => createGame(level(['SEE'])));
  assert.throws(() => createGame(level(['S.'])));
  assert.throws(() => createGame(level(['..E'])));
  const s = createGame(level(['S.E']));
  assert.equal(tileAt(s, -1, 0), '#');
  assert.equal(tileAt(s, 3, 0), '#');
  assert.equal(tileAt(s, 1, -1), '#');
  assert.equal(tileAt(s, 1, 0.5), '#');
  assert.equal(tileAt(s, 1, 0), '.');
  assert.deepEqual(step(s, 'up').player, s.player);
});

test('counts actual move, blocked move and wait, without consuming invalid commands', () => {
  const s = createGame(level(['#####', '#S.E#', '#####']));
  const after = route(s, ['up', 'wait', 'right']);
  assert.equal(after.turn, 3);
  assert.deepEqual(after.path, [origin, origin, origin, { x: 2, y: 1 }]);
  assert.equal(s.turn, 0);
  assert.deepEqual(s.path, [origin]);
  const invalid = step(after, 'constructor');
  assert.equal(invalid.turn, after.turn);
  assert.equal(invalid.path.length, after.path.length);
});

test('exit requires all stars; collected keys never double count', () => {
  const s = createGame(level(['######', '#SE**#', '######']));
  let a = step(s, 'right');
  assert.equal(a.won, false);
  assert.match(a.status, /还差 2/);
  a = route(a, ['right', 'left', 'right', 'right']);
  assert.deepEqual(a.collected, ['3,1', '4,1']);
  assert.equal(a.won, false);
  a = route(a, ['left', 'left']);
  assert.equal(a.won, true);
  assert.equal(step(a, 'left'), a);
});

test('echo preserves exact actual path, including blocked turns, and holds final cell', () => {
  const s = createGame(puzzle);
  const recorded = route(s, ['up', 'right', 'wait']);
  let a = rewind(recorded);
  assert.equal(a.turn, 0);
  assert.deepEqual(a.echo, origin);
  assert.deepEqual(a.echoPath, recorded.path);
  assert.notEqual(a.echoPath[0], recorded.path[0]);
  a = step(a, 'wait');
  assert.deepEqual(a.echo, origin);
  a = step(a, 'wait');
  assert.deepEqual(a.echo, { x: 2, y: 1 });
  a = route(a, ['wait', 'wait', 'wait']);
  assert.deepEqual(a.echo, { x: 2, y: 1 });
  assert.equal(a.echoPath.length, 4);
});

test('cannot rewind unrecorded timeline; wait records valid path', () => {
  const s = createGame(puzzle);
  const refused = rewind(s);
  assert.equal(refused.echo, null);
  assert.equal(refused.turn, 0);
  assert.match(refused.status, /还没有录制/);
  const echoed = rewind(step(s, 'wait'));
  assert.deepEqual(echoed.echoPath, [origin, origin]);
});

test('all plates latch gate, after echo and player occupy them simultaneously', () => {
  let s = createGame(puzzle);
  s = step(s, 'right'); // first pressure plate only
  assert.equal(s.gatesOpen, false);
  s = rewind(s);
  s = step(s, 'down');
  assert.equal(s.gatesOpen, false);
  s = step(s, 'right'); // echo holds P at (2,1), player arrives P at (2,2)
  assert.equal(s.gatesOpen, true);
  assert.match(s.status, /持续解锁/);
  s = route(s, ['right', 'right', 'right', 'right']);
  assert.equal(s.gatesOpen, true);
  assert.deepEqual(s.collected, ['5,2']);
  assert.equal(s.won, true);
});

test('gate cannot be entered before charging, even though that action still counts', () => {
  const s = route(createGame(puzzle), ['down', 'right', 'right']);
  assert.equal(s.gatesOpen, false);
  const after = step(s, 'right');
  assert.deepEqual(after.player, s.player);
  assert.equal(after.turn, s.turn + 1);
  assert.match(after.status, /消耗一拍/);
});

test('one plate opens with player alone, and gate charging persists after leaving plate', () => {
  const s = route(createGame(level(['#######', '#SPG*E#', '#######'])), ['right', 'right', 'right', 'right']);
  assert.equal(s.won, true);
  assert.equal(s.gatesOpen, true);
});

test('rewind resets stars and latches, replaces one echo; restart removes all progress', () => {
  const recorded = route(createGame(level(['#######', '#SPG*E#', '#######'])), ['right', 'right', 'right']);
  assert.equal(recorded.gatesOpen, true);
  assert.equal(recorded.collected.length, 1);
  let a = rewind(recorded);
  assert.equal(a.gatesOpen, false);
  assert.deepEqual(a.collected, []);
  a = step(a, 'wait');
  assert.equal(a.gatesOpen, true); // echo alone steps onto the sole P
  a = rewind(a);
  assert.equal(a.gatesOpen, false);
  assert.equal(a.echoPath.length, 2);
  assert.deepEqual(a.echoPath, [origin, origin]);
  a = restart(a);
  assert.deepEqual(a.echoPath, []);
  assert.equal(a.echo, null);
  assert.deepEqual(a.path, [origin]);
  assert.equal(a.turn, 0);
  assert.equal(a.gatesOpen, false);
  assert.equal(a.won, false);
});
