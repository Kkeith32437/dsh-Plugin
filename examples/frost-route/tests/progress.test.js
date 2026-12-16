// 复用页面实际的结算逻辑。跳关与乱序收官都不能只看当前关号。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const path = require('node:path')
const game = require('../src/frost-logic.js')

function settle(current, beaten) {
  const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8')
  const start = src.indexOf("if (document.readyState === 'loading')")
  assert.ok(start > 0, '页面入口变化，请同步测试夹具')
  const output = {}
  for (const key of ['winLayer','winKicker','winTitle','winDesc','winMoves','winPar','winNext','winReplay']) output[key] = {}
  const context = {
    window: { FrostRoute: game, setTimeout() {} },
    output, index: current - 1, ids: beaten.map(i => game.LEVELS[i - 1].id)
  }
  vm.runInNewContext(src.slice(0, start) + `
    levelIndex = index
    levelDef = Logic.LEVELS[index]
    state = { status: 'won', moves: 17 }
    completed = new Set(ids)
    els = output
    showWin()
  })()`, context)
  return output.winKicker.textContent + ' ' + output.winDesc.textContent
}

test('只过第 4 关时不能宣告全部通关', () => {
  assert.doesNotMatch(settle(4, [4]), /全部通关|全部点亮/)
})
test('最后补完第 1 关时应宣告全部通关', () => {
  assert.match(settle(1, [4, 2, 3, 1]), /全部通关/)
})
test('按顺序完成 4 关时应宣告全部通关', () => {
  assert.match(settle(4, [1, 2, 3, 4]), /全部通关/)
})
