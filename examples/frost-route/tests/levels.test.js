'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const FrostRoute = require('../src/frost-logic.js');

const EXPECTED_MINIMUM_MOVES = {
  'first-frost': 6,
  'star-gallery': 9,
  'amber-rift': 13,
  'aurora-end': 17
};

test('至少有 3 关，且每关的地图都能正确解析', () => {
  assert.ok(FrostRoute.LEVELS.length >= 3, '游戏至少需要 3 个关卡');

  const ids = new Set();

  for (const def of FrostRoute.LEVELS) {
    assert.ok(def.id && !ids.has(def.id), '关卡编号必须存在且唯一');
    ids.add(def.id);
    assert.ok(def.name, '关卡需要有中文名');
    assert.ok(Array.isArray(def.grid) && def.grid.length >= 3, def.id + ' 需要地图');

    const board = FrostRoute.parseLevel(def);
    assert.equal(board.rows, def.grid.length);
    assert.equal(board.cols, def.grid[0].length);
    assert.ok(board.totalStars >= 1, def.id + ' 至少需要一颗星石');
    assert.ok(board.stars.length <= 26, def.id + ' 的星石数量应保持可解规模');
  }
});

test('每一关都有解，并且按求解步骤实际操作后确实过关', async (t) => {
  for (const def of FrostRoute.LEVELS) {
    await t.test(def.id + '「' + def.name + '」', () => {
      const board = FrostRoute.parseLevel(def);
      const solved = FrostRoute.solve(def);

      assert.equal(solved.solvable, true, '关卡「' + def.name + '」应可通关：' + (solved.reason || '未知原因'));
      assert.ok(solved.moves > 0, '解法至少需要一步');
      assert.equal(solved.solution.length, solved.moves, '解法长度必须与最少步数一致');

      let state = FrostRoute.createState(def);
      assert.equal(state.status, 'playing');
      assert.equal(state.moves, 0);

      for (let step = 0; step < solved.solution.length; step += 1) {
        const direction = solved.solution[step];
        const result = FrostRoute.move(state, direction);

        assert.equal(result.moved, true, '第 ' + (step + 1) + ' 步「' + direction + '」应是有效滑动');
        assert.equal(result.state.moves, state.moves + 1, '每个有效滑动只计一步');
        assert.equal(result.state.history.length, step + 1, '每个有效滑动记录一次历史');
        state = result.state;
      }

      assert.equal(state.moves, solved.moves, '回放完成后的步数应等于最少步数');
      assert.equal(state.status, 'won', '回放求解步骤后必须过关');
      assert.equal(state.stars.length, 0, '过关时所有星石都应被收齐');
      assert.equal(state.totalStars, board.totalStars);
      assert.deepEqual(state.player, state.goal, '过关时企鹅必须位于灯塔上');
      assert.equal(state.history.length, solved.moves);
    });
  }
});

test('所有关卡的最少步数与当前关卡设计一致', () => {
  for (const def of FrostRoute.LEVELS) {
    const solved = FrostRoute.solve(def);
    assert.equal(solved.solvable, true, def.id + ' 应可通关');
    assert.equal(
      solved.moves,
      EXPECTED_MINIMUM_MOVES[def.id],
      '关卡「' + def.name + '」的最少步数发生变化，请同步检查玩法与展示'
    );
  }
});

test('求解器在没有灯塔或没有星石的地图上不会误报可解', () => {
  // 左上角的星石被冰晶从右侧和下方完全封死，任何滑行都无法经过它。
  const noWay = {
    id: 'no-way',
    name: '无解测试',
    hint: '',
    grid: [
      'SX..S',
      'X....',
      '.....',
      '.....',
      'P...G'
    ]
  };

  const solved = FrostRoute.solve(noWay);
  assert.equal(solved.solvable, false);
  assert.equal(solved.reason, 'no-solution');
});
