/*
 * 极光冰原 · Frost Route — 共用游戏逻辑
 * ------------------------------------------------
 * 这个文件同时服务于浏览器与 Node：
 *   - 浏览器：<script src="src/frost-logic.js"> 后使用 window.FrostRoute
 *   - Node：  const FrostRoute = require('./src/frost-logic.js')
 *
 * 规则：
 *   1. 企鹅沿直线滑行，直到被冰晶、雪岩或棋盘边缘挡住。
 *   2. 灯塔是“靠岸点”：滑到灯塔格会停下；收齐全部琥珀星石后靠岸即过关。
 *   3. 星石不挡路，经过即收集。
 *   4. 只有位置发生变化的滑动才计一步；撞墙不计步。
 *   5. 步数只做统计，不限制通关。
 */
(function (root, factory) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FrostRoute = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------ 常量与工具 ------------------------------ */

  var DIRECTION_ORDER = Object.freeze(['up', 'right', 'down', 'left']);

  var DIRECTIONS = Object.freeze({
    up: Object.freeze({ dx: 0, dy: -1 }),
    right: Object.freeze({ dx: 1, dy: 0 }),
    down: Object.freeze({ dx: 0, dy: 1 }),
    left: Object.freeze({ dx: -1, dy: 0 })
  });

  var ALL_DIRECTIONS = Object.freeze(Object.keys(DIRECTIONS));
  var VALID_CELLS = '.PSGX#';
  var MAX_STARS = 30;

  function keyOf(x, y) {
    return x + ',' + y;
  }

  function copyPoint(point) {
    return { x: point.x, y: point.y };
  }

  function copyPoints(points) {
    return points.map(copyPoint);
  }

  function normalizeDirection(direction) {
    var name = typeof direction === 'string' ? direction.toLowerCase() : '';
    if (!Object.prototype.hasOwnProperty.call(DIRECTIONS, name)) {
      throw new RangeError('未知方向：' + String(direction));
    }
    return name;
  }

  function freezeLevel(level) {
    return Object.freeze({
      id: level.id,
      name: level.name,
      hint: level.hint,
      grid: Object.freeze(level.grid.slice())
    });
  }

  /* --------------------------------- 关卡 --------------------------------- */
  /* 地图符号：. 冰面  P 起点  S 琥珀星石  G 灯塔  X 冰晶  # 雪岩 */

  var LEVELS = Object.freeze([
    freezeLevel({
      id: 'first-frost',
      name: '初霜',
      hint: '滑到灯塔会靠岸。先收齐星石，再靠岸点亮它。',
      grid: [
        '..S.G..',
        '..#.S..',
        '.......',
        'P......',
        '.......',
        '.S....X'
      ]
    }),
    freezeLevel({
      id: 'star-gallery',
      name: '星屑回廊',
      hint: '星石经过就收走；冰晶和雪岩会把你拦停。',
      grid: [
        '.X...S..',
        '...X....',
        'SX......',
        '..GS....',
        '....#...',
        '..P..S..'
      ]
    }),
    freezeLevel({
      id: 'amber-rift',
      name: '琥珀裂隙',
      hint: '灯塔在右边，上下都藏着星石。提前靠岸不算过关。',
      grid: [
        '...X...S',
        '.S......',
        '#......G',
        '....S..S',
        '...P....',
        '..#....X',
        '...#...S'
      ]
    }),
    freezeLevel({
      id: 'aurora-end',
      name: '极光尽头',
      hint: '六颗星石散落各处。让每一次滑行都抵达新的位置。',
      grid: [
        '......X.',
        '...P..S.',
        '.......S',
        '...G.X..',
        '#.S....#',
        '.S....S.',
        'X....SX.'
      ]
    })
  ]);

  /* ------------------------------- 关卡解析 ------------------------------- */

  function getLevel(id) {
    for (var i = 0; i < LEVELS.length; i += 1) {
      if (LEVELS[i].id === id) return LEVELS[i];
    }
    throw new Error('未知关卡：' + String(id));
  }

  function resolveLevelDefinition(levelOrId) {
    if (typeof levelOrId === 'string') return getLevel(levelOrId);
    if (levelOrId && typeof levelOrId === 'object') return levelOrId;
    throw new TypeError('关卡必须是关卡编号或关卡定义对象');
  }

  /**
   * 把文本地图解析为不可变的关卡棋盘数据。
   * 对地图做完整校验，出错时给出明确的中文错误。
   */
  function parseLevel(levelOrId) {
    var def = resolveLevelDefinition(levelOrId);

    if (!Array.isArray(def.grid) || def.grid.length === 0) {
      throw new Error('关卡 ' + String(def.id) + ' 缺少地图 grid');
    }

    var rows = def.grid.length;
    var cols = def.grid[0].length;

    if (!Number.isInteger(cols) || cols < 3) {
      throw new Error('关卡 ' + String(def.id) + ' 的地图至少需要 3 列');
    }
    if (rows < 3) {
      throw new Error('关卡 ' + String(def.id) + ' 的地图至少需要 3 行');
    }
    if (def.cols != null && def.cols !== cols) {
      throw new Error('关卡 ' + String(def.id) + ' 的 cols 与地图列数不一致');
    }
    if (def.rows != null && def.rows !== rows) {
      throw new Error('关卡 ' + String(def.id) + ' 的 rows 与地图行数不一致');
    }

    var player = null;
    var goal = null;
    var stars = [];
    var obstacles = [];
    var seen = new Set();

    for (var y = 0; y < rows; y += 1) {
      var row = def.grid[y];

      if (typeof row !== 'string' || row.length !== cols) {
        throw new Error('关卡 ' + String(def.id) + ' 第 ' + (y + 1) + ' 行长度应为 ' + cols);
      }

      for (var x = 0; x < cols; x += 1) {
        var cell = row[x];

        if (VALID_CELLS.indexOf(cell) === -1) {
          throw new Error(
            '关卡 ' + String(def.id) + ' 在第 ' + (y + 1) + ' 行第 ' + (x + 1) + ' 列出现未知符号「' + cell + '」'
          );
        }

        if (cell === '.') continue;

        var position = keyOf(x, y);

        if (seen.has(position)) {
          throw new Error('关卡 ' + String(def.id) + ' 在 ' + position + ' 有重复内容');
        }
        seen.add(position);

        if (cell === 'P') {
          if (player) throw new Error('关卡 ' + String(def.id) + ' 只能有一个起点 P');
          player = { x: x, y: y };
        } else if (cell === 'G') {
          if (goal) throw new Error('关卡 ' + String(def.id) + ' 只能有一个灯塔 G');
          goal = { x: x, y: y };
        } else if (cell === 'S') {
          stars.push({ x: x, y: y });
        } else if (cell === 'X' || cell === '#') {
          obstacles.push({
            x: x,
            y: y,
            type: cell === 'X' ? 'crystal' : 'boulder'
          });
        }
      }
    }

    if (!player) throw new Error('关卡 ' + String(def.id) + ' 缺少起点 P');
    if (!goal) throw new Error('关卡 ' + String(def.id) + ' 缺少灯塔 G');
    if (stars.length === 0) throw new Error('关卡 ' + String(def.id) + ' 至少需要一颗琥珀星石 S');
    if (stars.length > MAX_STARS) {
      throw new Error('关卡 ' + String(def.id) + ' 的星石数量不能超过 ' + MAX_STARS);
    }

    if (player.x === goal.x && player.y === goal.y) {
      throw new Error('关卡 ' + String(def.id) + ' 的起点不能与灯塔重合');
    }

    return Object.freeze({
      id: def.id == null ? null : def.id,
      name: def.name == null ? '' : def.name,
      hint: def.hint == null ? '' : def.hint,
      cols: cols,
      rows: rows,
      player: Object.freeze(player),
      goal: Object.freeze(goal),
      stars: Object.freeze(stars.map(function (star) { return Object.freeze(star); })),
      obstacles: Object.freeze(obstacles.map(function (obstacle) { return Object.freeze(obstacle); })),
      totalStars: stars.length
    });
  }

  /* ------------------------------- 滑行内核 ------------------------------- */

  // 构造直线滑行所需的最小索引。move 与 solve 共用这个内核，保证规则一致。
  function makeSlideLookup(source) {
    var obstacleKeys = new Set();
    var obstacleList = source.obstacles || [];
    for (var i = 0; i < obstacleList.length; i += 1) {
      obstacleKeys.add(keyOf(obstacleList[i].x, obstacleList[i].y));
    }
    return {
      cols: source.cols,
      rows: source.rows,
      goal: { x: source.goal.x, y: source.goal.y },
      obstacleKeys: obstacleKeys
    };
  }

  /**
   * 从起点沿某方向滑行，返回经过的格子（不含起点）和停靠原因。
   * 灯塔格会滑入并停住。
   */
  function slide(lookup, start, directionName) {
    var direction = DIRECTIONS[directionName];
    var x = start.x;
    var y = start.y;
    var path = [];

    while (true) {
      var nx = x + direction.dx;
      var ny = y + direction.dy;

      if (nx < 0 || nx >= lookup.cols || ny < 0 || ny >= lookup.rows) {
        return {
          moved: path.length > 0,
          player: { x: x, y: y },
          path: path,
          stop: path.length > 0 ? 'edge' : 'blocked'
        };
      }

      if (lookup.obstacleKeys.has(keyOf(nx, ny))) {
        return {
          moved: path.length > 0,
          player: { x: x, y: y },
          path: path,
          stop: path.length > 0 ? 'obstacle' : 'blocked'
        };
      }

      x = nx;
      y = ny;
      path.push({ x: x, y: y });

      if (x === lookup.goal.x && y === lookup.goal.y) {
        return {
          moved: true,
          player: { x: x, y: y },
          path: path,
          stop: 'goal'
        };
      }
    }
  }

  /* ------------------------------- 状态操作 ------------------------------- */

  function createState(levelOrId) {
    var board = parseLevel(levelOrId);

    return {
      levelId: board.id,
      cols: board.cols,
      rows: board.rows,
      player: copyPoint(board.player),
      stars: copyPoints(board.stars),
      obstacles: board.obstacles.map(function (obstacle) {
        return { x: obstacle.x, y: obstacle.y, type: obstacle.type };
      }),
      goal: copyPoint(board.goal),
      totalStars: board.totalStars,
      moves: 0,
      status: 'playing',
      history: []
    };
  }

  function snapshotOf(state) {
    return {
      player: copyPoint(state.player),
      stars: copyPoints(state.stars),
      moves: state.moves,
      status: state.status
    };
  }

  /**
   * 尝试一次滑动。
   * 返回值：
   *   moved   是否为有效滑动（有效才计一步）
   *   state   新状态；无效滑动时原样返回
   *   path    经过的格子（不含起点）
   *   collected 本次收集到的星石坐标
   *   remaining 剩余星石数量
   *   landedOnGoal 本次是否靠岸
   *   won     本次是否过关
   *   reason  无效滑动的原因：blocked / finished
   */
  function move(state, direction) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('move 需要有效的游戏状态');
    }

    var directionName = normalizeDirection(direction);
    var noMove = function (reason) {
      return {
        moved: false,
        state: state,
        direction: directionName,
        path: [],
        collected: [],
        remaining: state.stars.length,
        landedOnGoal: false,
        won: state.status === 'won',
        reason: reason
      };
    };

    if (state.status === 'won') return noMove('finished');

    var lookup = makeSlideLookup(state);
    var result = slide(lookup, state.player, directionName);

    if (!result.moved) return noMove('blocked');

    var passed = new Set();
    for (var i = 0; i < result.path.length; i += 1) {
      passed.add(keyOf(result.path[i].x, result.path[i].y));
    }

    var collected = [];
    var remainingStars = [];

    for (var j = 0; j < state.stars.length; j += 1) {
      var star = state.stars[j];
      if (passed.has(keyOf(star.x, star.y))) collected.push(copyPoint(star));
      else remainingStars.push(copyPoint(star));
    }

    var landedOnGoal = result.player.x === state.goal.x && result.player.y === state.goal.y;
    var status = landedOnGoal && remainingStars.length === 0 ? 'won' : 'playing';

    var nextState = {
      levelId: state.levelId,
      cols: state.cols,
      rows: state.rows,
      player: copyPoint(result.player),
      stars: remainingStars,
      obstacles: state.obstacles.map(function (obstacle) {
        return { x: obstacle.x, y: obstacle.y, type: obstacle.type };
      }),
      goal: copyPoint(state.goal),
      totalStars: state.totalStars,
      moves: state.moves + 1,
      status: status,
      history: state.history.concat([snapshotOf(state)])
    };

    return {
      moved: true,
      state: nextState,
      direction: directionName,
      path: result.path,
      collected: collected,
      remaining: remainingStars.length,
      landedOnGoal: landedOnGoal,
      won: status === 'won',
      stop: result.stop,
      reason: null
    };
  }

  function canUndo(state) {
    return Boolean(state && Array.isArray(state.history) && state.history.length > 0);
  }

  /** 撤销一步。没有可撤销的步骤时原样返回。 */
  function undo(state) {
    if (!state || !canUndo(state)) return state;

    var history = state.history;
    var previous = history[history.length - 1];

    return {
      levelId: state.levelId,
      cols: state.cols,
      rows: state.rows,
      player: copyPoint(previous.player),
      stars: copyPoints(previous.stars),
      obstacles: state.obstacles.map(function (obstacle) {
        return { x: obstacle.x, y: obstacle.y, type: obstacle.type };
      }),
      goal: copyPoint(state.goal),
      totalStars: state.totalStars,
      moves: previous.moves,
      status: previous.status,
      history: history.slice(0, -1)
    };
  }

  /** 重开本关，回到初始状态。 */
  function restart(state) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('restart 需要有效的游戏状态');
    }

    var initial = state;
    if (Array.isArray(state.history) && state.history.length > 0) {
      initial = state.history[0];
    }

    return {
      levelId: state.levelId,
      cols: state.cols,
      rows: state.rows,
      player: copyPoint(initial.player),
      stars: copyPoints(initial.stars),
      obstacles: state.obstacles.map(function (obstacle) {
        return { x: obstacle.x, y: obstacle.y, type: obstacle.type };
      }),
      goal: copyPoint(state.goal),
      totalStars: state.totalStars,
      moves: initial.moves,
      status: initial.status,
      history: []
    };
  }

  /* --------------------------------- 求解器 -------------------------------- */

  /**
   * 用广度优先搜索求最少步数解，同时证明关卡可通关。
   * 搜索状态 = 企鹅位置 + 已收集星石的位掩码。
   */
  function solve(levelOrId, options) {
    var board = parseLevel(levelOrId);
    var maxStates = options && Number.isInteger(options.maxStates) ? options.maxStates : 500000;
    var lookup = makeSlideLookup(board);
    var starIndex = new Map();
    var fullMask = (1 << board.totalStars) - 1;

    for (var i = 0; i < board.stars.length; i += 1) {
      starIndex.set(keyOf(board.stars[i].x, board.stars[i].y), i);
    }

    function makeKey(x, y, mask) {
      return x + ',' + y + '|' + mask;
    }

    var startKey = makeKey(board.player.x, board.player.y, 0);
    var queue = [{ x: board.player.x, y: board.player.y, mask: 0, key: startKey, depth: 0 }];
    var parents = new Map();
    parents.set(startKey, null);
    var explored = 1;
    var head = 0;

    while (head < queue.length) {
      var node = queue[head];
      head += 1;

      for (var d = 0; d < DIRECTION_ORDER.length; d += 1) {
        var directionName = DIRECTION_ORDER[d];
        var result = slide(lookup, node, directionName);

        if (!result.moved) continue;

        var mask = node.mask;
        for (var p = 0; p < result.path.length; p += 1) {
          var index = starIndex.get(keyOf(result.path[p].x, result.path[p].y));
          if (index !== undefined) mask |= (1 << index);
        }

        var nextX = result.player.x;
        var nextY = result.player.y;
        var nextKey = makeKey(nextX, nextY, mask);

        if (parents.has(nextKey)) continue;

        parents.set(nextKey, { parent: node.key, direction: directionName });

        if (nextX === board.goal.x && nextY === board.goal.y && mask === fullMask) {
          var solution = [];
          var cursor = nextKey;
          while (parents.get(cursor)) {
            var step = parents.get(cursor);
            solution.push(step.direction);
            cursor = step.parent;
          }
          solution.reverse();

          return {
            solvable: true,
            moves: solution.length,
            solution: solution,
            statesExplored: explored,
            levelId: board.id
          };
        }

        explored += 1;
        if (explored > maxStates) {
          return {
            solvable: false,
            moves: null,
            solution: [],
            statesExplored: explored,
            levelId: board.id,
            reason: 'state-limit'
          };
        }

        queue.push({
          x: nextX,
          y: nextY,
          mask: mask,
          key: nextKey,
          depth: node.depth + 1
        });
      }
    }

    return {
      solvable: false,
      moves: null,
      solution: [],
      statesExplored: explored,
      levelId: board.id,
      reason: 'no-solution'
    };
  }

  /* --------------------------------- 导出 --------------------------------- */

  return Object.freeze({
    DIRECTIONS: DIRECTIONS,
    DIRECTION_ORDER: DIRECTION_ORDER,
    ALL_DIRECTIONS: ALL_DIRECTIONS,
    LEVELS: LEVELS,
    getLevel: getLevel,
    parseLevel: parseLevel,
    createState: createState,
    move: move,
    undo: undo,
    restart: restart,
    canUndo: canUndo,
    solve: solve
  });
});
