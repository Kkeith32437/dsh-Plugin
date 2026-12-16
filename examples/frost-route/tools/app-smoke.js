/*
 * 浏览器界面冒烟测试（开发用，不是游戏依赖）：
 *   node tools/app-smoke.js
 * 用一个极简的模拟 DOM 运行 src/app.js，验证初始化、键盘、触屏滑动、
 * 方向按钮、撤销、重开、关卡切换，以及四关的完整过关流程。
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const FrostRoute = require(path.join(__dirname, '..', 'src', 'frost-logic.js'));

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const TIME_SCALE = 0.08;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const wait = (ms) => sleep(ms * TIME_SCALE + 18);

class ClassList {
  constructor(element) {
    this.element = element;
  }

  get set() {
    return this.element._classSet;
  }

  add(...tokens) {
    for (const token of tokens) if (token) this.set.add(token);
    this.element._className = Array.from(this.set).join(' ');
  }

  remove(...tokens) {
    for (const token of tokens) this.set.delete(token);
    this.element._className = Array.from(this.set).join(' ');
  }

  toggle(token, force) {
    const on = force === undefined ? !this.set.has(token) : Boolean(force);
    if (on) this.set.add(token);
    else this.set.delete(token);
    this.element._className = Array.from(this.set).join(' ');
    return on;
  }

  contains(token) {
    return this.set.has(token);
  }
}

class MockElement {
  constructor(tagName) {
    this.tagName = String(tagName).toUpperCase();
    this._className = '';
    this._classSet = new Set();
    this.classList = new ClassList(this);
    this.children = [];
    this.parentNode = null;
    this.style = {
      setProperty: (name, value) => { this.style[name] = value; },
      removeProperty: (name) => { delete this.style[name]; }
    };
    this.dataset = {};
    this._attrs = new Map();
    this._listeners = new Map();
    this._text = '';
    this._html = '';
    this.hidden = false;
    this.disabled = false;
    this.isFragment = false;
    this._rect = { width: 560, height: 480, left: 0, top: 0 };
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this._className = String(value);
    this._classSet = new Set(this._className.split(/\s+/).filter(Boolean));
  }

  get textContent() {
    return this._text;
  }

  set textContent(value) {
    this._text = String(value);
  }

  get innerHTML() {
    return this._html;
  }

  set innerHTML(value) {
    this._html = String(value);
    this.children = [];
  }

  get offsetWidth() {
    return 100;
  }

  appendChild(child) {
    if (child.isFragment) {
      for (const item of child.children.slice()) this.appendChild(item);
      child.children = [];
      return child;
    }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index !== -1) this.children.splice(index, 1);
    child.parentNode = null;
    return child;
  }

  insertAdjacentHTML() {
    // 模拟 DOM 不需要解析图标标记。
  }

  setPointerCapture() {}

  focus() {
    document.activeElement = this;
  }

  getBoundingClientRect() {
    return this._rect;
  }

  click() {
    this.dispatchEvent({
      type: 'click',
      target: this,
      currentTarget: this,
      preventDefault() {},
      defaultPrevented: false,
      button: 0
    });
  }

  addEventListener(type, handler) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(handler);
  }

  dispatchEvent(event) {
    const handlers = this._listeners.get(event.type) || [];
    event.target = event.target || this;
    event.currentTarget = this;
    for (const handler of handlers.slice()) handler(event);
    return !event.defaultPrevented;
  }

  setAttribute(name, value) {
    this._attrs.set(name, String(value));
  }

  getAttribute(name) {
    return this._attrs.has(name) ? this._attrs.get(name) : null;
  }

  removeAttribute(name) {
    this._attrs.delete(name);
  }

  hasAttribute(name) {
    return this._attrs.has(name);
  }

  _matches(selector) {
    return selector
      .split(',')
      .some((part) => {
        const clean = part.trim();
        if (clean.startsWith('.')) {
          return clean.slice(1).split('.').every((name) => this.classList.contains(name));
        }
        return this.tagName === clean.toUpperCase();
      });
  }

  _walk(callback) {
    for (const child of this.children) {
      callback(child);
      child._walk(callback);
    }
  }

  querySelectorAll(selector) {
    const found = [];
    this._walk((element) => {
      if (element._matches(selector)) found.push(element);
    });
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

const ids = new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1]));
const byIdMap = new Map();
for (const id of ids) {
  const element = new MockElement('div');
  element.id = id;
  byIdMap.set(id, element);
}

const masthead = new MockElement('header');
const briefing = new MockElement('aside');
const playfield = new MockElement('section');
const dock = new MockElement('div');
masthead.className = 'masthead';
briefing.className = 'briefing';
playfield.className = 'playfield';
dock.className = 'dock';

const dpadButtons = ['up', 'left', 'down', 'right'].map((direction) => {
  const button = new MockElement('button');
  button.className = 'dpad-btn';
  button.dataset.dir = direction;
  return button;
});

const documentMock = {
  readyState: 'complete',
  title: '',
  hidden: false,
  activeElement: null,
  body: new MockElement('body'),
  getElementById(id) {
    if (!byIdMap.has(id)) {
      throw new Error('模拟 DOM 中找不到 id：' + id);
    }
    return byIdMap.get(id);
  },
  querySelector(selector) {
    if (selector === '.masthead') return masthead;
    if (selector === '.briefing') return briefing;
    if (selector === '.playfield') return playfield;
    if (selector === '.dock') return dock;
    throw new Error('模拟 DOM 尚未支持的选择器：' + selector);
  },
  querySelectorAll(selector) {
    if (selector === '.dpad-btn') return dpadButtons;
    throw new Error('模拟 DOM 尚未支持的选择器：' + selector);
  },
  createElement(tagName) {
    return new MockElement(tagName);
  },
  createDocumentFragment() {
    const fragment = new MockElement('fragment');
    fragment.isFragment = true;
    return fragment;
  },
  addEventListener() {}
};

const storage = new Map();
const windowListeners = new Map();

const windowMock = {
  FrostRoute,
  localStorage: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => { storage.set(key, String(value)); }
  },
  matchMedia: () => ({ matches: false }),
  setTimeout: (callback, delay, ...args) => setTimeout(callback, Math.max(0, Math.round((delay || 0) * TIME_SCALE)), ...args),
  clearTimeout: (id) => clearTimeout(id),
  addEventListener(type, handler) {
    if (!windowListeners.has(type)) windowListeners.set(type, []);
    windowListeners.get(type).push(handler);
  }
};

global.window = windowMock;
global.document = documentMock;

require(path.join(__dirname, '..', 'src', 'app.js'));

const el = (id) => documentMock.getElementById(id);
const pending = [];

function pressKey(key) {
  const event = {
    type: 'keydown',
    key,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; }
  };
  for (const handler of windowListeners.get('keydown') || []) handler(event);
}

function swipe(fromX, fromY, toX, toY) {
  const board = el('board');
  const base = {
    pointerId: 7,
    pointerType: 'touch',
    button: 0,
    preventDefault() {},
    defaultPrevented: false
  };
  board.dispatchEvent({ ...base, type: 'pointerdown', clientX: fromX, clientY: fromY });
  board.dispatchEvent({ ...base, type: 'pointerup', clientX: toX, clientY: toY });
}

const KEY_FOR_DIRECTION = { up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', left: 'ArrowLeft' };

async function main() {
  // 初始载入：直接进入第一关。
  assert.equal(el('levelName').textContent, '初霜');
  assert.equal(el('moveCount').textContent, '0');
  assert.equal(el('winLayer').hidden, true);
  assert.equal(el('undoBtn').disabled, true);
  assert.equal(el('tileLayer').querySelectorAll('.tile').length, 7 * 6);
  assert.equal(el('tileLayer').querySelectorAll('.star-entity').length, 3);
  assert.equal(el('tileLayer').querySelectorAll('.tile--goal').length, 1);
  assert.equal(el('starTrack').children.length, 3);

  // 键盘通关第一关（解法 6 步）。
  const levelOneSolution = FrostRoute.solve(FrostRoute.LEVELS[0]).solution;
  assert.deepEqual(levelOneSolution, ['up', 'right', 'down', 'left', 'up', 'right']);
  for (const direction of levelOneSolution) {
    pressKey(KEY_FOR_DIRECTION[direction]);
    await wait(380);
  }
  await sleep(120);
  assert.equal(el('moveCount').textContent, '6');
  assert.equal(el('starCount').textContent, '3');
  assert.equal(el('winLayer').hidden, false, '第一关通关后应显示过关弹层');
  assert.equal(el('winTitle').textContent, '灯塔亮了！');
  assert.equal(el('winMoves').textContent, '6');
  assert.equal(el('winPar').textContent, '6');
  assert.equal(el('winNext').textContent, '下一关');
  assert.equal(el('board').hasAttribute('inert'), true, '过关弹层打开时背景应不可交互');
  assert.equal(el('tileLayer').querySelector('.tile--goal').classList.contains('is-lit'), true);
  assert.equal(el('levelList').children[0].classList.contains('is-done'), true);
  assert.ok(storage.get('frost-route-progress-v1').includes('first-frost'));
  assert.equal(documentMock.activeElement, el('winNext'), '过关后焦点应移到主按钮');

  // 进入第二关。
  el('winNext').click();
  await wait(120);
  assert.equal(el('levelName').textContent, '星屑回廊');
  assert.equal(el('levelOrdinal').textContent, '第 2 关');
  assert.equal(el('moveCount').textContent, '0');
  assert.equal(el('starCount').textContent, '0');
  assert.equal(el('winLayer').hidden, true);
  assert.equal(el('board').hasAttribute('inert'), false);
  assert.equal(el('tileLayer').querySelectorAll('.tile').length, 8 * 6);
  assert.equal(el('tileLayer').querySelectorAll('.star-entity').length, 4);
  assert.equal(el('levelList').children[1].classList.contains('is-active'), true);
  assert.equal(documentMock.activeElement, el('board'));

  // 键盘两步、撤销两步。
  pressKey('ArrowLeft');
  await wait(380);
  pressKey('ArrowUp');
  await wait(380);
  assert.equal(el('moveCount').textContent, '2');
  assert.equal(el('starCount').textContent, '1');
  const starAt = (x, y) => el('tileLayer').querySelectorAll('.star-entity').find((star) => star.dataset.star === x + ',' + y);
  assert.equal(starAt(0, 2).classList.contains('is-collected'), true);

  pressKey('z');
  await wait(380);
  assert.equal(el('moveCount').textContent, '1');
  assert.equal(el('starCount').textContent, '0');
  assert.equal(starAt(0, 2).classList.contains('is-collected'), false, '撤销后星石应回到冰面');
  assert.equal(el('undoBtn').disabled, false);

  pressKey('z');
  await wait(380);
  assert.equal(el('moveCount').textContent, '0');
  assert.equal(el('undoBtn').disabled, true);

  // 撞墙不计步，并有提示。
  pressKey('ArrowDown');
  await wait(80);
  assert.equal(el('moveCount').textContent, '0');
  assert.match(el('toast').textContent, /不计步/);
  assert.equal(el('toast').classList.contains('is-visible'), true);

  // 触屏滑动：向左滑一格。
  swipe(240, 150, 170, 150);
  await wait(380);
  assert.equal(el('moveCount').textContent, '1');
  assert.equal(el('undoBtn').disabled, false);

  // 点击撤销按钮。
  el('undoBtn').click();
  await wait(380);
  assert.equal(el('moveCount').textContent, '0');

  // 屏幕方向按钮：向上两次，先靠岸（未收齐星石）。
  dpadButtons.find((button) => button.dataset.dir === 'up').click();
  await wait(380);
  assert.equal(el('moveCount').textContent, '1');
  assert.equal(el('winLayer').hidden, true);
  assert.match(el('dockTip').textContent, /还差 4 颗星石/);

  // 重开按钮。
  el('restartBtn').click();
  await wait(80);
  assert.equal(el('moveCount').textContent, '0');
  assert.equal(el('undoBtn').disabled, true);

  // 用求解步骤依次通关第二、三、四关，并在第四关检查最终文案与回到第一关。
  for (let levelIndex = 1; levelIndex < FrostRoute.LEVELS.length; levelIndex += 1) {
    const def = FrostRoute.LEVELS[levelIndex];
    assert.equal(el('levelName').textContent, def.name);
    const solved = FrostRoute.solve(def);

    for (const direction of solved.solution) {
      pressKey(KEY_FOR_DIRECTION[direction]);
      await wait(390);
    }
    await sleep(140);

    assert.equal(el('winLayer').hidden, false, def.name + ' 通关后应显示过关弹层');
    assert.equal(el('moveCount').textContent, String(solved.moves));
    assert.equal(el('starCount').textContent, String(FrostRoute.parseLevel(def).totalStars));
    assert.equal(el('winNext').textContent, levelIndex === FrostRoute.LEVELS.length - 1 ? '回到第一关' : '下一关');
    if (levelIndex === FrostRoute.LEVELS.length - 1) {
      assert.equal(el('winTitle').textContent, '极光为你亮起！');
      assert.match(el('winKicker').textContent, /4 \/ 4/);
    }

    el('winNext').click();
    await wait(140);
  }

  assert.equal(el('levelName').textContent, '初霜', '最后一关的主按钮应回到第一关');
  assert.equal(el('winLayer').hidden, true);
  assert.equal(el('moveCount').textContent, '0');
  assert.equal(el('board').hasAttribute('inert'), false);

  // 清理（仅为保持 Node 进程干净退出）。
  for (const timer of pending) clearTimeout(timer);
  assert.equal(storage.has('frost-route-progress-v1'), true);
  for (const level of FrostRoute.LEVELS) {
    assert.ok(JSON.parse(storage.get('frost-route-progress-v1')).includes(level.id), level.name + ' 的通关进度应被保存');
  }

  console.log('app-smoke: 通过（初始化、键盘、滑动、方向按钮、撤销、重开、四关通关、回到第一关）');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
