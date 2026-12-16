// 直接调用页面的键盘处理函数，只替换绘制与动画的入口。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')

function press(key, options = {}) {
  const observed = []
  const source = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8')
  const startup = "if (document.readyState === 'loading')"
  assert.ok(source.includes(startup), '页面入口变化，请同步测试夹具')
  const context = {
    window: { FrostRoute: require('../src/frost-logic.js') },
    event: { key, preventDefault() {}, ...options },
    record: direction => observed.push(direction)
  }
  vm.runInNewContext(source.slice(0, source.indexOf(startup)) + `
    els.winLayer = { hidden: true }
    attemptMove = record
    handleKeyDown(event)
  })()`, context)
  return observed
}

test('浏览器方向键触发对应的滑行', () => {
  for (const [key, dir] of Object.entries({
    ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left'
  })) assert.deepEqual(press(key), [dir], key)
})
test('WASD 大小写均有效', () => {
  for (const [key, dir] of Object.entries({ w: 'up', a: 'left', s: 'down', d: 'right' })) {
    assert.deepEqual(press(key), [dir])
    assert.deepEqual(press(key.toUpperCase()), [dir])
  }
})
test('长按重复事件、组合键与输入法事件不会触发滑行', () => {
  for (const flag of ['repeat', 'ctrlKey', 'metaKey', 'altKey', 'isComposing']) {
    assert.deepEqual(press('ArrowUp', { [flag]: true }), [])
  }
})
