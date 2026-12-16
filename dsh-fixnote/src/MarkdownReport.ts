import type { FixRecord } from './FixRecord.js'
import type { Run } from './NodeTestParser.js'

export class MarkdownReport {
  private code(value: string): string {
    return '\x60' + value + '\x60'
  }

  private text(value: string): string {
    return value.replace(/[\\\x60*_[\]<>|~]/gu, '\\$&')
  }

  private format(run: Run): string {
    const scope = run.scope === 'full' ? '全量' : run.scope === 'partial' ? '局部' : '范围未知'
    const count = run.total === undefined ? '' : ' ' + run.passed + '/' + run.total
    const result = run.outcome === 'review' ? '待复核（' + run.reason + '）' : run.outcome === 'pass' ? '通过' : '失败'
    const exit = run.exit === null ? '无退出码' : '退出码 ' + run.exit
    return [scope + count, result, this.code(run.command), exit].join(' · ')
  }

  list(records: readonly FixRecord[]): string {
    return records.map(r =>
      '#' + r.id + '  ' + this.code(r.directory) + '  ' + r.status +
      (r.testsChanged ? ' · 测试文件有改动' : '') + (r.reason ? ' · 已填依据' : '')
    ).join('\n')
  }

  render(record: FixRecord): string {
    const lines = ['## 修正记录 #' + record.id + ' · ' + record.status, '']
    if (record.directory !== '.') lines.push('工作目录 ' + this.code(record.directory), '')
    if (record.runs.length === 0) lines.push('编辑后尚未运行测试。')
    for (const [i, run] of record.runs.entries()) {
      if (i === 1 && record.hiddenRuns) lines.push('- 省略中间 ' + record.hiddenRuns + ' 次运行')
      lines.push('- ' + this.format(run))
    }
    if (record.files.length) {
      lines.push('', '**观察到的改动**  ' + record.files.map(p => this.code(p)).join('、') +
        (record.hiddenFiles ? '（仅列前 30 个文件）' : ''))
    }
    if (record.testsChanged) {
      lines.push('', '> 测试文件有改动。' + (record.reason ? '请核对断言和覆盖范围。' : '请说明修改依据，并核对断言和覆盖范围。'))
    }
    lines.push('', ('**原建议**  ' + this.text(record.suggestion)).trimEnd(),
      '', ('**检查与修正依据**  ' + this.text(record.reason)).trimEnd())
    return lines.join('\n')
  }

  preview(record: FixRecord): string {
    const id = record.id
    return this.render(record) + '\n\n' + this.code('/fixnote note ' + id + ' 原建议 | 检查与修正依据') +
      '  ·  ' + this.code('/fixnote export ' + id)
  }
}
