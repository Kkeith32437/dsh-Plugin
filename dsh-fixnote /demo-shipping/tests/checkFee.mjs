import assert from 'node:assert/strict'
import test from 'node:test'
import { Shipping } from '../src/Shipping.mjs'

// 用实际运费命名用例，方便从控制台和 DSH 窗口核对同一笔订单。
export function checkFee(amount, expected) {
  const actual = Shipping.fee(amount)
  test('订单 ' + amount + ' 元，应收运费 ' + expected + ' 元，实收 ' + actual + ' 元', () => {
    assert.equal(actual, expected)
  })
}
