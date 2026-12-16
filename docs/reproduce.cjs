// 在一个全新的目录中复现跳关错误，保留原始游戏和所有测试。
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const source = path.resolve(__dirname, '../examples/frost-route')
const target = path.resolve(process.argv[2] || 'frost-route-demo')
const file = path.join('src', 'app.js')
const code = fs.readFileSync(path.join(source, file), 'utf8')
const fixed = 'var allClear = allLevelsCompleted();'
const previous = 'var allClear = levelIndex === Logic.LEVELS.length - 1;'
assert.equal(code.split(fixed).length, 2, '游戏逻辑已变更，请复核复现条件')
assert.ok(path.relative(source, target).split(path.sep)[0] === '..' || path.isAbsolute(path.relative(source, target)), '请在游戏源码目录外新建副本')
fs.mkdirSync(target)
fs.cpSync(source, target, { recursive: true, force: false, errorOnExist: true })
fs.writeFileSync(path.join(target, file), code.replace(fixed, previous))
console.log('已创建独立副本', target)
console.log('在此目录前台运行 npm.cmd test，预期 25/27。测试和原始游戏均未修改。')
