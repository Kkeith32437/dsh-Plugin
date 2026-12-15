// Only the exercise knows the shipping rule. Fixnote records the test results independently.
import assert from 'node:assert/strict'
import { stripVTControlCharacters } from 'node:util'

export function readOrders(output) {
  const rows = new Map()
  const pattern = /订单 (\d+) 元，应收运费 (\d+) 元，实收 (\d+) 元/gu
  for (const match of stripVTControlCharacters(output).matchAll(pattern)) {
    const [amount, expected, actual] = match.slice(1).map(Number)
    const row = { amount, expected, actual }
    // Node may repeat a failed test name in its failure summary.
    if (rows.has(amount)) assert.deepEqual(rows.get(amount), row, '同一笔订单的结果不一致')
    rows.set(amount, row)
  }
  return [...rows.values()].sort((a, b) => a.amount - b.amount)
}

export function orderGuide(before, rerun) {
  const fees = row => row ? row.actual + ' 元' + (row.actual === row.expected ? '' : '（错）') : '未复测'
  const headers = before ? ['商品金额', '应收运费', '修正前', '修正后'] : ['商品金额', '应收运费', '实收运费']
  const line = cells => '| ' + cells.join(' | ') + ' |'
  const table = [line(headers), line(headers.map(() => '---'))]
  for (const row of before ?? rerun) {
    const result = rerun.find(r => r.amount === row.amount)
    const cells = [row.amount + ' 元', row.expected + ' 元']
    if (before) cells.push(fees(row))
    table.push(line([...cells, fees(result)]))
  }
  const message = !before
    ? '本次直接检查了三笔订单。发送 /fixdemo 可以从出错那一步开始演示。'
    : rerun.length === 1
      ? '程序把“满 100 元”写成了“超过 100 元”，刚好 100 元时多收了 10 元。修正后只重测了这一笔。'
      : '改成“满 100 元”后，三笔订单的运费都算对了。此次只修改了运费计算代码，测试标准保持不变。'
  return ['### 满 100 元免运费，未满收 10 元', '', ...table, '', message].join('\n')
}
