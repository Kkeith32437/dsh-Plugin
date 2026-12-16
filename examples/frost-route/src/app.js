/*
 * 极光冰原 · Frost Route — 浏览器界面与交互
 * 规则与关卡全部来自 src/frost-logic.js（同一份文件也供 Node 测试使用）。
 */
(function () {
  'use strict';

  var Logic = window.FrostRoute;
  if (!Logic) {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<p style="position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:999;padding:16px 20px;border-radius:14px;background:#06182f;color:#fff;">游戏逻辑未能加载，请确认 src/frost-logic.js 与 index.html 在同一目录结构下。</p>'
    );
    return;
  }

  var STORAGE_KEY = 'frost-route-progress-v1';
  // 企鹅始终头朝上：只有左右滑行时轻倾，最多 12 度；停稳、上下滑行和开局时回正。
  var FACE_ANGLES = { up: 0, right: 12, down: 0, left: -12 };
  // 撞击回弹仍沿尝试移动的方向发生，不依赖企鹅整体转向。
  var BUMP_NUDGES = {
    up: { x: '0%', y: '-13%', reboundX: '0%', reboundY: '2%' },
    down: { x: '0%', y: '13%', reboundX: '0%', reboundY: '-2%' },
    left: { x: '-13%', y: '0%', reboundX: '2%', reboundY: '0%' },
    right: { x: '13%', y: '0%', reboundX: '-2%', reboundY: '0%' }
  };
  var KEY_DIRECTIONS = {
    arrowup: 'up',
    arrowdown: 'down',
    arrowleft: 'left',
    arrowright: 'right',
    w: 'up',
    s: 'down',
    a: 'left',
    d: 'right'
  };
  var ICE_CRACKS = [
    ['M -4 68 L 18 62 L 28 49 L 46 42', 'M 18 62 L 33 69 L 44 67'],
    ['M 52 -4 L 60 16 L 55 30 L 66 42', 'M 60 16 L 75 13'],
    ['M 104 78 L 84 70 L 77 57 L 58 50', 'M 84 70 L 70 77'],
    ['M 8 104 L 20 86 L 18 73 L 31 62', 'M 20 86 L 35 88'],
    ['M 32 18 L 40 31 L 55 34', 'M 40 31 L 37 45'],
    ['M 74 104 L 68 86 L 78 76 L 74 61', 'M 68 86 L 54 83'],
    ['M 104 34 L 86 40 L 80 52', 'M 86 40 L 91 27'],
    ['M 2 30 L 18 37 L 27 28 L 41 32', 'M 18 37 L 15 51']
  ];

  var els = {};
  var state = null;
  var levelDef = null;
  var levelIndex = 0;
  var par = 0;
  var starEls = new Map();
  var starPips = [];
  var completed = new Set();
  var animating = false;
  var tokenSeq = 0;
  var timers = [];
  var toastTimer = 0;
  var bumpTimer = 0;
  var swipeStart = null;
  var backgroundInert = false;
  var parCache = Object.create(null);
  var reduceMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  /* --------------------------------- 小工具 -------------------------------- */

  function byId(id) {
    return document.getElementById(id);
  }

  function keyOf(x, y) {
    return x + ',' + y;
  }

  function indexOfLevel(levelId) {
    for (var i = 0; i < Logic.LEVELS.length; i += 1) {
      if (Logic.LEVELS[i].id === levelId) return i;
    }
    return 0;
  }

  function hashCoord(x, y, salt) {
    var h = Math.imul(x + 11, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(salt + 29, 2246822519) ^ Math.imul(levelIndex + 3, 3266489917);
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function seededRandom(seed) {
    var value = seed >>> 0;
    return function next() {
      value += 0x6d2b79f5;
      var t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function scrollSafeFocus(el) {
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch (error) {
      el.focus();
    }
  }

  function focusBoard() {
    scrollSafeFocus(els.board);
  }

  function focusWinPrimary() {
    if (!els.winLayer.hidden) scrollSafeFocus(els.winNext);
  }

  /* --------------------------------- 定时器 -------------------------------- */

  function later(delay, callback) {
    var timer = {};
    timer.id = window.setTimeout(function () {
      removeTimer(timer);
      callback();
    }, delay);
    timers.push(timer);
    return timer;
  }

  function removeTimer(timer) {
    var index = timers.indexOf(timer);
    if (index !== -1) timers.splice(index, 1);
  }

  function clearTimers() {
    for (var i = 0; i < timers.length; i += 1) {
      window.clearTimeout(timers[i].id);
    }
    timers = [];
  }

  function invalidateAnimations() {
    tokenSeq += 1;
    clearTimers();
    animating = false;
    els.penguin.classList.remove('is-sliding');
    els.penguinBump.classList.remove('is-bumping');
    window.clearTimeout(bumpTimer);
  }

  /* --------------------------------- 场景装饰 ------------------------------ */

  function setupScenery() {
    var random = seededRandom(20261215);
    var stars = document.createDocumentFragment();

    for (var i = 0; i < 96; i += 1) {
      var dot = document.createElement('span');
      dot.className = 'star-dot';
      var size = (0.7 + random() * 1.9).toFixed(2);
      dot.style.left = (random() * 100).toFixed(2) + '%';
      dot.style.top = (random() * 84).toFixed(2) + '%';
      dot.style.width = size + 'px';
      dot.style.height = size + 'px';
      dot.style.setProperty('--o', (0.22 + random() * 0.6).toFixed(2));
      dot.style.setProperty('--dur', (2.8 + random() * 4.8).toFixed(2) + 's');
      dot.style.setProperty('--delay', (-random() * 6).toFixed(2) + 's');
      stars.appendChild(dot);
    }

    for (var j = 0; j < 13; j += 1) {
      var spark = document.createElement('span');
      spark.className = 'star-spark';
      spark.style.left = (random() * 100).toFixed(2) + '%';
      spark.style.top = (random() * 58).toFixed(2) + '%';
      spark.style.setProperty('--s', (6 + random() * 8).toFixed(1) + 'px');
      spark.style.setProperty('--o', (0.35 + random() * 0.45).toFixed(2));
      spark.style.setProperty('--dur', (3.6 + random() * 4).toFixed(2) + 's');
      spark.style.setProperty('--delay', (-random() * 7).toFixed(2) + 's');
      stars.appendChild(spark);
    }

    els.starField.appendChild(stars);

    var flakes = document.createDocumentFragment();
    for (var k = 0; k < 18; k += 1) {
      var flake = document.createElement('span');
      flake.className = 'snowflake';
      flake.style.setProperty('--left', (random() * 100).toFixed(2) + '%');
      flake.style.setProperty('--size', (2 + random() * 3).toFixed(1) + 'px');
      flake.style.setProperty('--dur', (16 + random() * 16).toFixed(1) + 's');
      flake.style.setProperty('--delay', (-random() * 26).toFixed(1) + 's');
      flake.style.setProperty('--drift', (random() * 220 - 110).toFixed(0) + 'px');
      flake.style.setProperty('--op', (0.24 + random() * 0.36).toFixed(2));
      flakes.appendChild(flake);
    }
    els.snowfall.appendChild(flakes);
  }

  /* --------------------------------- 进度存储 ------------------------------ */

  function loadProgress() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (id) {
        return Logic.LEVELS.some(function (def) { return def.id === id; });
      });
    } catch (error) {
      return [];
    }
  }

  function saveProgress() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(completed)));
    } catch (error) {
      // file:// 下个别浏览器会禁用 localStorage；进度退化为本次会话内有效。
    }
  }

  /* --------------------------------- 关卡导航 ------------------------------ */

  function buildLevelNav() {
    els.levelList.innerHTML = '';

    Logic.LEVELS.forEach(function (def, index) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'level-chip';
      button.dataset.levelId = def.id;

      var top = document.createElement('span');
      top.className = 'chip-top';

      var num = document.createElement('span');
      num.className = 'chip-num';
      num.textContent = ('0' + (index + 1)).slice(-2);

      var mark = document.createElement('span');
      mark.className = 'chip-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = '✦';

      top.appendChild(num);
      top.appendChild(mark);

      var name = document.createElement('span');
      name.className = 'chip-name';
      name.textContent = def.name;

      button.appendChild(top);
      button.appendChild(name);

      button.addEventListener('click', function () {
        if (state && state.levelId === def.id) {
          focusBoard();
          return;
        }
        loadLevel(def.id, { focus: true });
      });

      els.levelList.appendChild(button);
    });
  }

  function updateNav() {
    var buttons = els.levelList.querySelectorAll('.level-chip');
    Array.prototype.forEach.call(buttons, function (button, index) {
      var def = Logic.LEVELS[index];
      var active = Boolean(state && state.levelId === def.id);
      var done = completed.has(def.id);

      button.classList.toggle('is-active', active);
      button.classList.toggle('is-done', done);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.setAttribute('aria-label', '第 ' + (index + 1) + ' 关 ' + def.name + (done ? '，已完成' : '') + (active ? '，当前关卡' : ''));
    });
  }

  function markLevelDone(levelId) {
    if (completed.has(levelId)) return;
    completed.add(levelId);
    saveProgress();
    updateNav();
  }

  /* --------------------------------- 棋盘生成 ------------------------------ */

  function iceCrackGroup(paths, opacity) {
    var light = '';
    for (var i = 0; i < paths.length; i += 1) {
      light += '<path d="' + paths[i] + '"/>';
    }
    return (
      '<g fill="none" stroke-linecap="round" stroke-linejoin="round">' +
        '<g stroke="#0a4367" stroke-opacity=".22" stroke-width="1.35" transform="translate(.7 .8)">' + light + '</g>' +
        '<g stroke="#f4feff" stroke-opacity="' + opacity + '" stroke-width=".8">' + light + '</g>' +
      '</g>'
    );
  }

  function buildIceDecor(hash) {
    var cracksA = ICE_CRACKS[hash % ICE_CRACKS.length];
    var cracksB = hasSecondCrack(hash) ? ICE_CRACKS[(hash >>> 5) % ICE_CRACKS.length] : null;
    var rotation = ((hash >>> 9) % 4) * 90;
    var mirror = (hash >>> 12) & 1 ? -1 : 1;
    var glintX = 16 + ((hash >>> 16) % 68);
    var glintY = 16 + ((hash >>> 20) % 68);
    var glintRot = -42 + ((hash >>> 24) % 5) * 13;
    var bubbleX1 = 12 + ((hash >>> 3) % 72);
    var bubbleY1 = 14 + ((hash >>> 7) % 70);
    var bubbleX2 = 16 + ((hash >>> 11) % 66);
    var bubbleY2 = 16 + ((hash >>> 15) % 66);

    var svg = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">';
    svg += '<ellipse cx="' + glintX + '" cy="' + glintY + '" rx="22" ry="4.4" fill="#ffffff" opacity=".11" transform="rotate(' + glintRot + ' ' + glintX + ' ' + glintY + ')"/>';
    svg += '<g transform="translate(50 50) scale(' + mirror + ' 1) rotate(' + rotation + ') translate(-50 -50)">';
    svg += iceCrackGroup(cracksA, '0.36');
    if (cracksB) svg += iceCrackGroup(cracksB, '0.2');
    svg +=
      '<g fill="none" stroke="#f2feff" stroke-opacity=".28" stroke-width=".7">' +
        '<circle cx="' + bubbleX1 + '" cy="' + bubbleY1 + '" r="1.6"/>' +
        '<circle cx="' + bubbleX2 + '" cy="' + bubbleY2 + '" r="1.0"/>' +
      '</g>';
    svg +=
      '<g fill="#f4feff" opacity=".32">' +
        '<circle cx="' + ((hash >>> 2) % 86 + 7) + '" cy="' + ((hash >>> 18) % 86 + 7) + '" r=".9"/>' +
        '<circle cx="' + ((hash >>> 6) % 82 + 9) + '" cy="' + ((hash >>> 22) % 82 + 9) + '" r=".7"/>' +
      '</g>';
    svg += '</g></svg>';
    return svg;
  }

  function hasSecondCrack(hash) {
    return ((hash >>> 13) & 3) === 0;
  }

  function buildStarEntity(hash) {
    var entity = document.createElement('div');
    entity.className = 'star-entity';
    var delay = -(((hash >>> 4) % 20) / 10);
    entity.style.setProperty('--bob-delay', delay.toFixed(1) + 's');
    entity.innerHTML =
      '<span class="star-aura"></span>' +
      '<span class="star-float">' +
        '<svg class="star-svg" viewBox="0 0 100 100" aria-hidden="true"><use href="#gem-star"></use></svg>' +
      '</span>';
    return entity;
  }

  function buildObstacleEntity(type, hash) {
    var entity = document.createElement('div');
    entity.className = 'entity ' + (type === 'crystal' ? 'entity--crystal' : 'entity--boulder');
    var artId = type === 'crystal' ? 'crystal-cluster' : 'snow-boulder';
    entity.innerHTML = '<svg viewBox="0 0 120 120" aria-hidden="true"><use href="#' + artId + '"></use></svg>';
    if ((hash >>> 3) & 1) entity.style.transform = 'scaleX(-1)';
    return entity;
  }

  function buildBoard(board) {
    var layer = els.tileLayer;
    layer.innerHTML = '';
    els.fxLayer.innerHTML = '';
    starEls.clear();

    els.board.style.setProperty('--cols', String(board.cols));
    els.board.style.setProperty('--rows', String(board.rows));
    els.playfield.style.setProperty('--ratio', (board.cols / board.rows).toFixed(4));

    var starKeys = new Set();
    board.stars.forEach(function (star) { starKeys.add(keyOf(star.x, star.y)); });

    var obstacleMap = new Map();
    board.obstacles.forEach(function (obstacle) { obstacleMap.set(keyOf(obstacle.x, obstacle.y), obstacle.type); });

    var fragment = document.createDocumentFragment();

    for (var y = 0; y < board.rows; y += 1) {
      for (var x = 0; x < board.cols; x += 1) {
        var key = keyOf(x, y);
        var hash = hashCoord(x, y, 5);
        var tile = document.createElement('div');
        tile.className = 'tile';
        tile.dataset.x = String(x);
        tile.dataset.y = String(y);

        var hue = 186 + ((hash >>> 8) % 15);
        var light = 58 + ((hash >>> 12) % 9);
        var angle = 122 + ((hash >>> 4) % 5) * 16;
        tile.style.setProperty('--ice-a', 'hsl(' + hue + ', 65%, ' + light + '%)');
        tile.style.setProperty('--ice-b', 'hsl(' + (hue + 9) + ', 60%, ' + Math.max(40, light - 11) + '%)');
        tile.style.setProperty('--ice-angle', angle + 'deg');

        var decor = document.createElement('div');
        decor.className = 'tile-decor';
        decor.innerHTML = buildIceDecor(hashCoord(x, y, 23));
        tile.appendChild(decor);

        if (board.goal.x === x && board.goal.y === y) {
          tile.classList.add('tile--goal');
          tile.insertAdjacentHTML(
            'beforeend',
            '<span class="goal-pad" aria-hidden="true"></span>' +
            '<span class="goal-beacon" aria-hidden="true"></span>' +
            '<div class="entity entity--lighthouse" aria-hidden="true"><svg viewBox="0 0 120 120" aria-hidden="true"><use href="#lighthouse"></use></svg></div>' +
            '<span class="goal-tag">灯塔</span>'
          );
        } else if (starKeys.has(key)) {
          tile.classList.add('tile--star');
          var starEntity = buildStarEntity(hashCoord(x, y, 71));
          starEntity.dataset.star = key;
          tile.appendChild(starEntity);
          starEls.set(key, starEntity);
        } else if (obstacleMap.has(key)) {
          var type = obstacleMap.get(key);
          tile.classList.add(type === 'crystal' ? 'tile--crystal' : 'tile--boulder');
          tile.appendChild(buildObstacleEntity(type, hashCoord(x, y, 37)));
        }

        fragment.appendChild(tile);
      }
    }

    layer.appendChild(fragment);
  }

  /* --------------------------------- 关卡加载 ------------------------------ */

  function getPar(def) {
    if (Object.prototype.hasOwnProperty.call(parCache, def.id)) return parCache[def.id];
    var value = 0;
    try {
      var solved = Logic.solve(def);
      if (solved.solvable) value = solved.moves;
    } catch (error) {
      value = 0;
    }
    parCache[def.id] = value;
    return value;
  }

  function buildStarTrack(total) {
    els.starTrack.innerHTML = '';
    starPips = [];

    for (var i = 0; i < total; i += 1) {
      var pip = document.createElement('span');
      pip.className = 'star-pip';
      pip.style.transitionDelay = i * 32 + 'ms';
      pip.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#gem-star"></use></svg>';
      els.starTrack.appendChild(pip);
      starPips.push(pip);
    }
  }

  function loadLevel(levelId, options) {
    var opts = options || {};

    invalidateAnimations();
    hideWin();
    hideToast();

    var def = Logic.getLevel(levelId);
    var board = Logic.parseLevel(def);

    levelDef = def;
    levelIndex = indexOfLevel(def.id);
    par = getPar(def);
    state = Logic.createState(def);

    buildBoard(board);
    buildStarTrack(board.totalStars);

    updateLevelInfo(def, levelIndex, board);
    syncStarClasses();
    syncGoalLight();
    resetPenguinInstant(state.player);
    updateHud({ popStars: false, popMoves: false });
    updateBoardLabel();
    updateNav();

    document.title = def.name + ' · 极光冰原 Frost Route';

    if (opts.focus !== false) focusBoard();
  }

  function updateLevelInfo(def, index, board) {
    els.levelOrdinal.textContent = '第 ' + (index + 1) + ' 关';
    els.levelTotal.textContent = '/ 共 ' + Logic.LEVELS.length + ' 关';
    els.levelName.textContent = def.name;
    els.levelHint.textContent = def.hint;
    els.levelGhost.textContent = ('0' + (index + 1)).slice(-2);
    els.starTotal.textContent = String(board.totalStars);
  }

  /* --------------------------------- 状态同步 ------------------------------ */

  function remainingStarKeys() {
    var keys = new Set();
    for (var i = 0; i < state.stars.length; i += 1) {
      keys.add(keyOf(state.stars[i].x, state.stars[i].y));
    }
    return keys;
  }

  function syncStarClasses() {
    var keys = remainingStarKeys();
    starEls.forEach(function (element, key) {
      var isRemaining = keys.has(key);
      element.classList.toggle('is-collected', !isRemaining);
      if (isRemaining) element.style.removeProperty('--star-delay');
    });
  }

  function syncGoalLight() {
    var goalTile = els.tileLayer.querySelector('.tile--goal');
    if (goalTile) goalTile.classList.toggle('is-lit', state.stars.length === 0);
  }

  function resetPenguinInstant(player) {
    els.penguin.classList.add('is-instant');
    els.penguin.classList.remove('is-sliding');
    els.penguinBump.classList.remove('is-bumping');
    els.penguin.style.setProperty('--face-angle', '0deg');
    els.penguin.style.setProperty('--slide-time', '0ms');
    els.penguin.style.left = (player.x * 100 / state.cols) + '%';
    els.penguin.style.top = (player.y * 100 / state.rows) + '%';
    void els.penguin.offsetWidth;
    els.penguin.classList.remove('is-instant');
  }

  function facePenguin(direction) {
    els.penguin.style.setProperty('--face-angle', FACE_ANGLES[direction] + 'deg');
  }

  function slideDuration(distance) {
    if (reduceMotion) return 24;
    return Math.round(Math.min(360, Math.max(170, 105 + distance * 58)));
  }

  function positionPenguin(player, duration) {
    els.penguin.style.setProperty('--slide-time', duration + 'ms');
    els.penguin.style.left = (player.x * 100 / state.cols) + '%';
    els.penguin.style.top = (player.y * 100 / state.rows) + '%';
  }

  function popNumber(element, enabled) {
    if (!enabled) return;
    element.classList.remove('is-pop');
    void element.offsetWidth;
    element.classList.add('is-pop');
    window.setTimeout(function () {
      element.classList.remove('is-pop');
    }, 360);
  }

  function updateHud(options) {
    if (!state) return;
    var opts = options || {};
    var collected = state.totalStars - state.stars.length;

    if (els.starCount.textContent !== String(collected)) {
      els.starCount.textContent = String(collected);
      popNumber(els.starCount, Boolean(opts.popStars));
    }
    if (els.moveCount.textContent !== String(state.moves)) {
      els.moveCount.textContent = String(state.moves);
      popNumber(els.moveCount, Boolean(opts.popMoves));
    }

    for (var i = 0; i < starPips.length; i += 1) {
      starPips[i].classList.toggle('is-on', i < collected);
    }

    var starsDone = state.stars.length === 0;
    var goalDone = state.status === 'won';

    els.objectiveStars.classList.toggle('is-done', starsDone);
    els.objectiveGoal.classList.toggle('is-done', goalDone);
    els.objectiveStars.setAttribute('aria-label', '收齐全部星石' + (starsDone ? '，已完成' : '，未完成'));
    els.objectiveGoal.setAttribute('aria-label', '抵达灯塔靠岸' + (goalDone ? '，已完成' : '，未完成'));

    els.undoBtn.disabled = !Logic.canUndo(state) || animating;

    if (state.status === 'won') {
      els.dockTip.textContent = '灯塔已点亮，极光为你亮起。';
    } else if (starsDone) {
      els.dockTip.textContent = '星石集齐，去灯塔靠岸吧。';
    } else {
      els.dockTip.textContent = '还差 ' + state.stars.length + ' 颗星石。';
    }
  }

  function updateBoardLabel() {
    if (!state || !levelDef) return;
    var text = '第 ' + (levelIndex + 1) + ' 关，' + levelDef.name + '，冰面棋盘。企鹅在第 ' + (state.player.y + 1) + ' 行第 ' + (state.player.x + 1) + ' 列，已走 ' + state.moves + ' 步。';

    if (state.status === 'won') {
      text += '星石已收齐并抵达灯塔，本关完成。';
    } else if (state.stars.length === 0) {
      text += '星石已收齐，请滑向灯塔。';
    } else {
      text += '还剩 ' + state.stars.length + ' 颗星石。';
    }

    els.board.setAttribute('aria-label', text);
  }

  /* --------------------------------- 提示条 -------------------------------- */

  function showToast(message, tone, lifetime) {
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.dataset.tone = tone || 'cool';
    els.toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, lifetime || 1600);
  }

  function hideToast() {
    window.clearTimeout(toastTimer);
    els.toast.classList.remove('is-visible');
  }

  /* --------------------------------- 落地特效 ------------------------------ */

  function spawnLandingFx(player, warm) {
    var width = els.board.getBoundingClientRect().width;
    var cell = width / state.cols;
    var x = (player.x + 0.5) * 100 / state.cols;
    var y = (player.y + 0.5) * 100 / state.rows;

    function addRing(extraClass) {
      var ring = document.createElement('span');
      ring.className = 'fx-ring' + (extraClass ? ' ' + extraClass : '');
      ring.style.left = x + '%';
      ring.style.top = y + '%';
      ring.addEventListener('animationend', function () {
        if (ring.parentNode) ring.parentNode.removeChild(ring);
      });
      els.fxLayer.appendChild(ring);
    }

    addRing(warm ? 'fx-ring--warm' : '');
    if (warm) addRing('fx-ring--warm fx-ring--late');

    var count = 6;
    for (var i = 0; i < count; i += 1) {
      (function (index) {
        var snow = document.createElement('span');
        snow.className = 'fx-snow';
        var angle = (Math.PI * 2 * index) / count + (player.x + player.y) * 0.9;
        var distance = cell * (0.42 + (index % 3) * 0.1);
        snow.style.left = x + '%';
        snow.style.top = y + '%';
        snow.style.setProperty('--tx', (Math.cos(angle) * distance).toFixed(1) + 'px');
        snow.style.setProperty('--ty', (Math.sin(angle) * distance * 0.8).toFixed(1) + 'px');
        snow.style.setProperty('--size', (3 + (index % 3)).toFixed(1) + 'px');
        snow.addEventListener('animationend', function () {
          if (snow.parentNode) snow.parentNode.removeChild(snow);
        });
        els.fxLayer.appendChild(snow);
      })(i);
    }
  }

  function bumpPenguin(direction) {
    var nudge = BUMP_NUDGES[direction] || BUMP_NUDGES.up;
    els.penguinBump.style.setProperty('--bump-x', nudge.x);
    els.penguinBump.style.setProperty('--bump-y', nudge.y);
    els.penguinBump.style.setProperty('--bump-rebound-x', nudge.reboundX);
    els.penguinBump.style.setProperty('--bump-rebound-y', nudge.reboundY);
    els.penguinBump.classList.remove('is-bumping');
    void els.penguinBump.offsetWidth;
    els.penguinBump.classList.add('is-bumping');
    window.clearTimeout(bumpTimer);
    bumpTimer = window.setTimeout(function () {
      els.penguinBump.classList.remove('is-bumping');
    }, 260);
  }

  /* --------------------------------- 核心操作 ------------------------------ */

  function attemptMove(direction) {
    if (!state || animating) return;
    if (state.status === 'won' || !els.winLayer.hidden) return;

    var result = Logic.move(state, direction);

    if (!result.moved) {
      bumpPenguin(direction);
      if (result.reason === 'blocked') {
        showToast('被挡住了 · 不计步', 'cool', 1300);
      }
      return;
    }

    facePenguin(direction);
    beginSlide(result);
  }

  function beginSlide(result) {
    var nextState = result.state;
    var token = ++tokenSeq;
    var pathLength = result.path.length;
    var duration = slideDuration(pathLength);

    animating = true;
    hideToast();
    els.undoBtn.disabled = true;
    els.penguinBump.classList.remove('is-bumping');
    window.clearTimeout(bumpTimer);

    var pathIndex = new Map();
    for (var i = 0; i < result.path.length; i += 1) {
      pathIndex.set(keyOf(result.path[i].x, result.path[i].y), i + 1);
    }

    result.collected.forEach(function (star) {
      var element = starEls.get(keyOf(star.x, star.y));
      if (!element) return;
      var step = pathIndex.get(keyOf(star.x, star.y)) || pathLength;
      var delay = Math.round(duration * (step / pathLength) * 0.92);
      element.style.setProperty('--star-delay', delay + 'ms');
      element.classList.add('is-collected');
    });

    positionPenguin(nextState.player, duration);
    els.penguin.classList.add('is-sliding');

    later(duration + 24, function () {
      if (token !== tokenSeq) return;

      animating = false;
      els.penguin.classList.remove('is-sliding');
      facePenguin('up');
      state = nextState;

      syncStarClasses();
      syncGoalLight();
      updateHud({
        popMoves: true,
        popStars: result.collected.length > 0
      });
      updateBoardLabel();
      spawnLandingFx(nextState.player, result.landedOnGoal);

      if (result.won) {
        markLevelDone(levelDef.id);
        later(240, function () {
          if (token === tokenSeq && state === nextState) showWin();
        });
      } else if (result.landedOnGoal) {
        showToast('还差 ' + result.remaining + ' 颗星石，灯塔还没亮', 'warn', 2000);
      }
    });
  }

  function undoMove() {
    if (!state || animating || !Logic.canUndo(state)) return;
    if (!els.winLayer.hidden) return;

    invalidateAnimations();
    hideToast();

    var previous = Logic.undo(state);
    var dx = previous.player.x - state.player.x;
    var dy = previous.player.y - state.player.y;
    var direction = dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up';
    var duration = slideDuration(Math.abs(dx) + Math.abs(dy));
    var token = ++tokenSeq;

    animating = true;
    els.undoBtn.disabled = true;
    facePenguin(direction);
    positionPenguin(previous.player, duration);
    els.penguin.classList.add('is-sliding');

    later(duration + 24, function () {
      if (token !== tokenSeq) return;

      animating = false;
      els.penguin.classList.remove('is-sliding');
      facePenguin('up');
      state = previous;

      syncStarClasses();
      syncGoalLight();
      updateHud({ popMoves: true, popStars: true });
      updateBoardLabel();
    });
  }

  function restartLevel(options) {
    if (!state) return;
    var opts = options || {};
    var wasWin = !els.winLayer.hidden;

    invalidateAnimations();
    hideWin();
    hideToast();

    state = Logic.restart(state);
    syncStarClasses();
    syncGoalLight();
    resetPenguinInstant(state.player);
    updateHud({ popStars: false, popMoves: false });
    updateBoardLabel();

    if (wasWin || opts.focus) focusBoard();
  }

  /* --------------------------------- 过关弹层 ------------------------------ */

  var inertTargets = [];

  function setBackgroundInert(inert) {
    if (backgroundInert === inert) return;
    backgroundInert = inert;
    inertTargets.forEach(function (element) {
      if (!element) return;
      if (inert) {
        element.setAttribute('inert', '');
      } else {
        element.removeAttribute('inert');
      }
    });
  }

  function allLevelsCompleted() {
    if (Logic.LEVELS.length === 0) return false;
    for (var i = 0; i < Logic.LEVELS.length; i += 1) {
      if (!completed.has(Logic.LEVELS[i].id)) return false;
    }
    return true;
  }

  function showWin() {
    if (!state || state.status !== 'won') return;

    // 是否“全部通关”取决于所有关卡的完成记录，而不是当前是不是最后一关：
    // 玩家可以跳关，也可能最后才补完第一关。
    var allClear = allLevelsCompleted();

    if (allClear) {
      els.winKicker.textContent = '全部通关 · ' + Logic.LEVELS.length + ' / ' + Logic.LEVELS.length;
      els.winTitle.textContent = '极光为你亮起！';
      els.winDesc.textContent = '四座灯塔全部点亮，企鹅的极夜航线圆满完成。';
      els.winNext.textContent = '回到第一关';
    } else {
      els.winKicker.textContent = '第 ' + (levelIndex + 1) + ' 关 · 已点亮';
      els.winTitle.textContent = '灯塔亮了！';
      els.winDesc.textContent = '星石已收齐，企鹅平安靠岸。';
      els.winNext.textContent = '下一关';
    }

    els.winMoves.textContent = String(state.moves);
    els.winPar.textContent = par ? String(par) : '—';
    els.winReplay.textContent = '重玩本关';

    els.winLayer.hidden = false;
    setBackgroundInert(true);

    window.setTimeout(focusWinPrimary, 60);
  }

  function hideWin() {
    els.winLayer.hidden = true;
    setBackgroundInert(false);
  }

  /* --------------------------------- 事件绑定 ------------------------------ */

  function handleKeyDown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    if (!els.winLayer.hidden) return;

    var key = event.key;
    var normalized = key.toLowerCase();
    var direction = KEY_DIRECTIONS[normalized];

    if (direction) {
      event.preventDefault();
      if (!event.repeat) attemptMove(direction);
      return;
    }

    if (normalized === 'z' || key === 'Backspace') {
      event.preventDefault();
      if (!event.repeat) undoMove();
      return;
    }

    if (normalized === 'r') {
      event.preventDefault();
      if (!event.repeat) restartLevel();
    }
  }

  function handlePointerDown(event) {
    if (event.pointerType === 'mouse' && typeof event.button === 'number' && event.button !== 0) return;
    if (!els.winLayer.hidden) return;

    swipeStart = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY
    };

    scrollSafeFocus(els.board);

    if (els.board.setPointerCapture) {
      try {
        els.board.setPointerCapture(event.pointerId);
      } catch (error) {
        // 某些旧浏览器不支持指针捕获；不影响轻点与滑动。
      }
    }
  }

  function handlePointerUp(event) {
    if (!swipeStart || swipeStart.id !== event.pointerId) return;

    var dx = event.clientX - swipeStart.x;
    var dy = event.clientY - swipeStart.y;
    swipeStart = null;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;

    var direction = Math.abs(dx) >= Math.abs(dy)
      ? (dx > 0 ? 'right' : 'left')
      : (dy > 0 ? 'down' : 'up');

    attemptMove(direction);
  }

  function handlePointerCancel(event) {
    if (swipeStart && swipeStart.id === event.pointerId) swipeStart = null;
  }

  function bindEvents() {
    window.addEventListener('keydown', handleKeyDown);

    els.board.addEventListener('pointerdown', handlePointerDown);
    els.board.addEventListener('pointerup', handlePointerUp);
    els.board.addEventListener('pointercancel', handlePointerCancel);
    els.board.addEventListener('lostpointercapture', handlePointerCancel);
    els.board.addEventListener('dragstart', function (event) { event.preventDefault(); });
    els.board.addEventListener('contextmenu', function (event) { event.preventDefault(); });

    Array.prototype.forEach.call(document.querySelectorAll('.dpad-btn'), function (button) {
      button.addEventListener('click', function () {
        attemptMove(button.dataset.dir);
      });
    });

    els.undoBtn.addEventListener('click', undoMove);
    els.restartBtn.addEventListener('click', function () { restartLevel(); });

    els.winReplay.addEventListener('click', function () { restartLevel({ focus: true }); });
    els.winNext.addEventListener('click', function () {
      var nextIndex = allLevelsCompleted() ? 0 : (levelIndex + 1) % Logic.LEVELS.length;
      loadLevel(Logic.LEVELS[nextIndex].id, { focus: true });
    });

  }

  /* --------------------------------- 初始化 -------------------------------- */

  function init() {
    var ids = [
      'starField', 'snowfall', 'tileLayer', 'fxLayer', 'board',
      'penguin', 'penguinBump', 'toast', 'winLayer', 'winKicker', 'winTitle',
      'winDesc', 'winMoves', 'winPar', 'winReplay', 'winNext', 'undoBtn',
      'restartBtn', 'levelList', 'levelOrdinal', 'levelTotal', 'levelName',
      'levelHint', 'levelGhost', 'starCount', 'starTotal', 'moveCount',
      'starTrack', 'objectiveStars', 'objectiveGoal', 'dockTip'
    ];

    ids.forEach(function (id) {
      els[id] = byId(id);
    });

    els.levelTotal = els.levelTotal || byId('levelTotal');
    els.levelOrdinal = els.levelOrdinal || byId('levelOrdinal');
    els.starTotal = els.starTotal || byId('starTotal');
    els.playfield = document.querySelector('.playfield');
    els.boardFrame = byId('boardFrame');

    inertTargets = [
      document.querySelector('.masthead'),
      document.querySelector('.briefing'),
      els.board,
      document.querySelector('.dock')
    ];

    completed = new Set(loadProgress());

    setupScenery();
    buildLevelNav();
    bindEvents();
    loadLevel(Logic.LEVELS[0].id, { focus: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
