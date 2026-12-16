/**
 * 验收脚本，独立于游戏实现。只读取字符地图，用另一套状态表示查找最短路线，
 * 再让游戏的 move 逐步执行每条路线。可指定不同版本的游戏目录。
 */
const assert = require('node:assert/strict')
const path = require('node:path')
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '../examples/frost-route')
const game = require(path.join(root, 'src/frost-logic.js'))
const keys = ['up', 'right', 'down', 'left']
const arrows = route => route.map(k => '↑→↓←'[keys.indexOf(k)]).join(' ')

function findRoute(rows) {
  // 增加一圈墙，滑动时只需要在一维字符串上前进。
  const w = rows[0].length + 2
  const border = '#'.repeat(w)
  const board = [border, ...rows.map(r => '#' + r + '#'), border].join('')
  const gems = [...board.matchAll(/S/g)].map(m => m.index)
  const pending = [[board.indexOf('P'), gems, []]]
  const seen = new Set()
  for (const [pos, remaining, route] of pending) {
    const id = [pos, ...remaining].join(',')
    if (seen.has(id)) continue
    seen.add(id)
    if (board[pos] === 'G' && !remaining.length) return route
    for (const [i, delta] of [-w, 1, w, -1].entries()) {
      let next = pos, rest = remaining
      while (!'X#'.includes(board[next + delta])) {
        next += delta
        if (board[next] === 'S') rest = rest.filter(s => s !== next)
        if (board[next] === 'G') break
      }
      if (next !== pos) pending.push([next, rest, route.concat(keys[i])])
    }
  }
  throw Error('找不到可行解')
}

for (const level of game.LEVELS) {
  const steps = findRoute(level.grid)
  const reported = game.solve(level)
  assert.equal(steps.length, reported.moves)
  let state = game.createState(level)
  console.log(level.name, steps.length+' 步', arrows(steps))
  for (const [index,key] of steps.entries()) {
    const prev = state
    const action = game.move(state, key)
    assert.equal(action.moved, true)
    state = action.state
    assert.equal(state.moves, index + 1)
    assert.equal(state.status === 'won', index === steps.length-1)
    if (level.id === 'first-frost') {
      console.log('  '+(index+1), arrows([key]), '坐标', state.player.x, state.player.y, '剩余星石', state.stars.length, state.status)
      const undone = game.undo(state)
      assert.deepEqual(undone.player,prev.player)
      assert.deepEqual(undone.stars,prev.stars)
      assert.equal(undone.moves,prev.moves)
    }
  }
  assert.equal(state.stars.length,0)
  assert.deepEqual(state.player,state.goal)
  assert.equal(game.move(state,'up').moved,false)
  assert.equal(game.restart(state).moves,0)
}
console.log('PASS',game.LEVELS.length,'关最短步数、逐步移动和终点检查均通过')
