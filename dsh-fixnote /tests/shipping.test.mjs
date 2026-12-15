import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { orderGuide, readOrders } from '../tools/orders.mjs'

const project = new URL('../demo-shipping/', import.meta.url)
const correct = [
  { amount: 99, expected: 10, actual: 10 },
  { amount: 100, expected: 0, actual: 0 },
  { amount: 101, expected: 0, actual: 0 }
]
const before = [correct[0], { ...correct[1], actual: 10 }, correct[2]]

function run(...files) {
  const { stdout, stderr, status } = spawnSync(process.execPath, ['--test', ...files], {
    cwd: project, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined }
  })
  assert.equal(status, 0, stderr)
  return readOrders(stdout)
}

test('the real one-order test never supplies results for the other two orders', () => {
  const one = run('tests/100.test.mjs')
  assert.deepEqual(one, [correct[1]])
  const guide = orderGuide(before, one)
  assert.equal(guide.match(/未复测/gu)?.length, 2)
  assert.match(guide, /100 元 \| 0 元 \| 10 元（错） \| 0 元/u)
})

test('all three real orders are in the correct order after a complete run', () => {
  const all = run('tests/others.test.mjs', 'tests/100.test.mjs')
  assert.deepEqual(all, correct)
  assert.doesNotMatch(orderGuide(before, all), /未复测/u)
  assert.doesNotMatch(orderGuide(undefined, all), /修正前|（错）/u)
})

test('the order parser tolerates a repeated test name but catches conflicting receipts', () => {
  const title = '订单 100 元，应收运费 0 元，实收 10 元'
  assert.deepEqual(readOrders('✖ ' + title + '\n' + title), [before[1]])
  assert.throws(() => readOrders(title + '\n' + title.replace('实收 10', '实收 0')), /不一致/u)
})
