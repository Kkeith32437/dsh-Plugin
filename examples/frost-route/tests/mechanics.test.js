'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const FrostRoute = require('../src/frost-logic.js');

function makeLevel(id, grid) {
  return { id, name: id, hint: '', grid };
}

// 6×3：起点在左下，灯塔在底行中间，两颗星石在顶行两端。
// 灯塔会在靠岸时让企鹅停下，必须收齐星石才算过关。
const lighthouseLevel = makeLevel('test-lighthouse', [
  'S....S',
  '......',
  'P..G..'
]);

// 7×3：一次向右滑行穿过两颗星石并靠岸，用一步过关。
const oneSlideLevel = makeLevel('test-one-slide', [
  '.......',
  '.......',
  'P.S..SG'
]);

// 7×3：冰晶与雪岩分别挡住去路。
const obstacleLevel = makeLevel('test-obstacles', [
  'P...X.S',
  '.......',
  'S....#G'
]);

function snapshotOf(state) {
  return {
    player: { ...state.player },
    stars: state.stars.map((star) => ({ ...star })),
    moves: state.moves,
    status: state.status
  };
}

test('初始状态：步数为 0、没有历史，且可以撤销判断为假', () => {
  const state = FrostRoute.createState(lighthouseLevel);
  const board = FrostRoute.parseLevel(lighthouseLevel);

  assert.equal(state.levelId, lighthouseLevel.id);
  assert.deepEqual(state.player, board.player);
  assert.deepEqual(state.goal, board.goal);
  assert.deepEqual(state.stars, board.stars.map((star) => ({ ...star })));
  assert.equal(state.totalStars, 2);
  assert.equal(state.moves, 0);
  assert.equal(state.status, 'playing');
  assert.deepEqual(state.history, []);
  assert.equal(FrostRoute.canUndo(state), false);
  assert.equal(FrostRoute.undo(state), state, '无历史时撤销应原样返回');
});

test('撞墙或撞到障碍的滑动不计步、不写历史', () => {
  const start = FrostRoute.createState(lighthouseLevel);

  // 起点在左下角，向下是棋盘边缘。
  const edgeBump = FrostRoute.move(start, 'down');
  assert.equal(edgeBump.moved, false);
  assert.equal(edgeBump.reason, 'blocked');
  assert.equal(edgeBump.state, start, '无效滑动应返回同一个状态对象');
  assert.equal(start.moves, 0);
  assert.equal(start.history.length, 0);

  const crystalStart = FrostRoute.createState(obstacleLevel);
  const slidesToCrystal = FrostRoute.move(crystalStart, 'right');
  assert.equal(slidesToCrystal.moved, true);
  assert.equal(slidesToCrystal.stop, 'obstacle');
  assert.deepEqual(slidesToCrystal.state.player, { x: 3, y: 0 });
  assert.equal(slidesToCrystal.state.moves, 1);

  // 此时正前方就是冰晶，再次向右不应移动，也不应增加步数或历史。
  const bumpCrystal = FrostRoute.move(slidesToCrystal.state, 'right');
  assert.equal(bumpCrystal.moved, false);
  assert.equal(bumpCrystal.reason, 'blocked');
  assert.equal(bumpCrystal.state, slidesToCrystal.state);
  assert.equal(bumpCrystal.state.moves, 1);
  assert.equal(bumpCrystal.state.history.length, 1);
});

test('雪岩同样会挡住滑行，且每一步有效滑动只计一步', () => {
  const level = makeLevel('test-boulder', [
    'P..#..S',
    '.......',
    'S.....G'
  ]);

  const start = FrostRoute.createState(level);
  const result = FrostRoute.move(start, 'right');

  assert.equal(result.moved, true);
  assert.equal(result.stop, 'obstacle');
  assert.deepEqual(result.state.player, { x: 2, y: 0 });
  assert.equal(result.state.moves, 1, '滑过两格仍只计一步');
  assert.equal(result.collected.length, 0);
});

test('一次有效滑动穿过多个星石只计一步，并能在靠岸时直接过关', () => {
  const start = FrostRoute.createState(oneSlideLevel);
  const result = FrostRoute.move(start, 'right');

  assert.equal(result.moved, true);
  assert.equal(result.won, true);
  assert.equal(result.landedOnGoal, true);
  assert.equal(result.path.length, 6);
  assert.equal(result.collected.length, 2);
  assert.deepEqual(result.state.player, { x: 6, y: 2 });
  assert.equal(result.state.stars.length, 0);
  assert.equal(result.state.moves, 1, '一次滑动无论经过多少格都只计一步');
  assert.equal(result.state.history.length, 1);
  assert.equal(result.state.status, 'won');
});

test('只收齐星石不会过关；提前靠岸后仍可离开并再次靠岸', () => {
  let state = FrostRoute.createState(lighthouseLevel);

  // 先向右：滑到灯塔格会停下，但星石未收齐，不算过关。
  let result = FrostRoute.move(state, 'right');
  assert.equal(result.moved, true);
  assert.equal(result.landedOnGoal, true);
  assert.equal(result.won, false);
  assert.deepEqual(result.state.player, { x: 3, y: 2 }, '灯塔是中途的停靠点');
  assert.equal(result.state.moves, 1);
  state = result.state;

  // 继续向右，离开灯塔。
  result = FrostRoute.move(state, 'right');
  assert.equal(result.moved, true);
  assert.deepEqual(result.state.player, { x: 5, y: 2 });
  state = result.state;

  // 向上收集右上星石。
  result = FrostRoute.move(state, 'up');
  assert.equal(result.moved, true);
  assert.deepEqual(result.state.player, { x: 5, y: 0 });
  assert.equal(result.state.stars.length, 1);
  state = result.state;

  // 向左收集左上星石；星石已收齐，但人不在灯塔上，仍不算过关。
  result = FrostRoute.move(state, 'left');
  assert.equal(result.moved, true);
  assert.equal(result.state.stars.length, 0);
  assert.equal(result.landedOnGoal, false);
  assert.equal(result.state.status, 'playing', '收齐星石只是完成条件之一');
  assert.equal(result.won, false);
  state = result.state;

  // 向下回到左下，再向右靠岸，此时才算过关。
  result = FrostRoute.move(state, 'down');
  assert.equal(result.moved, true);
  state = result.state;

  result = FrostRoute.move(state, 'right');
  assert.equal(result.moved, true);
  assert.equal(result.landedOnGoal, true);
  assert.equal(result.won, true);
  assert.equal(result.state.status, 'won');
  assert.equal(result.state.stars.length, 0);
  assert.equal(result.state.moves, 6);
});

test('滑行会停在冰晶或雪岩之前，不会穿过障碍', () => {
  const crystal = FrostRoute.createState(makeLevel('stop-at-crystal', [
    'P..X.S',
    '......',
    'S....G'
  ]));
  const crystalResult = FrostRoute.move(crystal, 'right');
  assert.deepEqual(crystalResult.state.player, { x: 2, y: 0 });
  assert.equal(crystalResult.state.stars.length, 2, '被冰晶挡住的星石不能隔着障碍收集');
  assert.equal(crystalResult.stop, 'obstacle');

  const boulder = FrostRoute.createState(makeLevel('stop-at-boulder', [
    'P..#.S',
    '......',
    'S....G'
  ]));
  const boulderResult = FrostRoute.move(boulder, 'right');
  assert.deepEqual(boulderResult.state.player, { x: 2, y: 0 });
  assert.equal(boulderResult.state.stars.length, 2, '被雪岩挡住的星石不能隔着障碍收集');
  assert.equal(boulderResult.stop, 'obstacle');
});

test('过关后再滑动会被拒绝，步数不再变化', () => {
  const start = FrostRoute.createState(oneSlideLevel);
  const won = FrostRoute.move(start, 'right').state;

  for (const direction of FrostRoute.ALL_DIRECTIONS) {
    const after = FrostRoute.move(won, direction);
    assert.equal(after.moved, false);
    assert.equal(after.reason, 'finished');
    assert.equal(after.state, won);
    assert.equal(won.moves, 1);
  }
});

test('撤销会按顺序恢复位置、星石与步数，且不会改变旧状态', () => {
  const directions = ['right', 'right', 'up', 'left', 'down', 'right'];
  let state = FrostRoute.createState(lighthouseLevel);
  const snapshots = [snapshotOf(state)];

  for (const direction of directions) {
    const before = snapshotOf(state);
    const result = FrostRoute.move(state, direction);
    assert.equal(result.moved, true);

    // move 不应修改传入的状态。
    assert.deepEqual(snapshotOf(state), before, '一次滑动不能修改旧状态');

    state = result.state;
    snapshots.push(snapshotOf(state));
  }

  assert.equal(state.status, 'won');
  assert.equal(state.moves, 6);
  assert.equal(state.history.length, 6);

  for (let step = 6; step >= 1; step -= 1) {
    assert.equal(FrostRoute.canUndo(state), true);
    state = FrostRoute.undo(state);
    assert.equal(state.moves, step - 1);
    assert.equal(state.history.length, step - 1);
    assert.equal(state.status, 'playing');
    assert.deepEqual(snapshotOf(state), snapshots[step - 1], '撤销后的状态应与此前快照一致');
  }

  assert.equal(FrostRoute.canUndo(state), false);
  assert.equal(FrostRoute.undo(state), state, '初始状态再撤销应原样返回');
});

test('撤销上一步会恢复该步收走的星石，并让灯塔重新变暗', () => {
  const level = oneSlideLevel;
  const initial = FrostRoute.createState(level);
  const won = FrostRoute.move(initial, 'right').state;

  assert.equal(won.status, 'won');
  assert.equal(won.stars.length, 0);

  const undone = FrostRoute.undo(won);
  assert.equal(undone.status, 'playing');
  assert.equal(undone.moves, 0);
  assert.equal(undone.stars.length, 2, '撤销后两颗星石都应回到冰面上');
  assert.deepEqual(undone.player, initial.player);
  assert.equal(undone.history.length, 0);
  assert.equal(undone.status, 'playing');

  // 撤销之后可以重新滑出同样的胜利。
  const again = FrostRoute.move(undone, 'right');
  assert.equal(again.won, true);
  assert.equal(again.state.status, 'won');
});

test('重开回到本关初始状态，并清空历史', () => {
  let state = FrostRoute.createState(lighthouseLevel);
  const initial = snapshotOf(state);

  for (const direction of ['right', 'right', 'up', 'left']) {
    state = FrostRoute.move(state, direction).state;
  }
  assert.equal(state.moves, 4);
  assert.equal(state.stars.length, 0);
  assert.equal(state.history.length, 4);

  const restarted = FrostRoute.restart(state);
  assert.deepEqual(snapshotOf(restarted), initial);
  assert.deepEqual(restarted.history, []);
  assert.equal(FrostRoute.canUndo(restarted), false);

  // 过关后重开也回到初始状态。
  const won = FrostRoute.move(state, 'down').state;
  const wonThenMoved = FrostRoute.move(won, 'right').state;
  assert.equal(wonThenMoved.status, 'won');
  const restartedFromWin = FrostRoute.restart(wonThenMoved);
  assert.deepEqual(snapshotOf(restartedFromWin), initial);
  assert.deepEqual(restartedFromWin.history, []);
});

test('方向输入兼容大小写，非法方向会抛出明确的错误', () => {
  const start = FrostRoute.createState(lighthouseLevel);
  const upper = FrostRoute.move(start, 'RIGHT');
  assert.equal(upper.moved, true);
  assert.equal(upper.direction, 'right');
  assert.deepEqual(upper.state.player, { x: 3, y: 2 });

  assert.throws(() => FrostRoute.move(start, 'north'), /未知方向/);
  assert.throws(() => FrostRoute.move(start, ''), RangeError);
  assert.throws(() => FrostRoute.move(start, null), RangeError);
});

test('关卡解析会拒绝有问题的地图并给出原因', () => {
  const cases = [
    { grid: ['...', '...', '...'], pattern: /缺少起点/ },
    { grid: ['P..', '...', '...'], pattern: /缺少灯塔/ },
    { grid: ['P.G', '...', '...'], pattern: /至少需要一颗琥珀星石/ },
    { grid: ['P.G', '..', '...'], pattern: /长度应为/ },
    { grid: ['PPG', '...', 'S..'], pattern: /只能有一个起点/ },
    { grid: ['P.G', '...', 'S.?'], pattern: /未知符号/ },
    { grid: ['P.G'], pattern: /至少需要 3 行/ },
    { grid: ['P.G', 'S..', '...'], cols: 4, pattern: /cols 与地图列数不一致/ }
  ];

  for (const item of cases) {
    const level = makeLevel('bad', item.grid);
    if (item.cols) level.cols = item.cols;
    assert.throws(() => FrostRoute.parseLevel(level), item.pattern);
  }
});

test('解析后的棋盘数据与地图一致，障碍类型能被区分', () => {
  const board = FrostRoute.parseLevel(obstacleLevel);

  assert.equal(board.cols, 7);
  assert.equal(board.rows, 3);
  assert.equal(board.totalStars, 2);
  assert.deepEqual(board.player, { x: 0, y: 0 });
  assert.deepEqual(board.goal, { x: 6, y: 2 });
  assert.deepEqual(board.stars, [{ x: 6, y: 0 }, { x: 0, y: 2 }]);
  assert.deepEqual(board.obstacles, [
    { x: 4, y: 0, type: 'crystal' },
    { x: 5, y: 2, type: 'boulder' }
  ]);
});
