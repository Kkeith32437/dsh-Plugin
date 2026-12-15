import { identify, counts as parseCounts } from './Suite.js'

export type Fields = Record<string, unknown>
export type Run = Readonly<{
  scope: 'full' | 'partial' | 'unknown'
  suite: string
  time?: number
  command: string
  outcome: 'pass' | 'fail' | 'review'
  exit: number | null
  reason: string
  total?: number
  passed?: number
}>

/** Accept only direct test commands. Never retain an unrecognized shell tail. */
export class NodeTestParser {
  parse(raw: unknown, value: Fields, isError: boolean): Run | undefined {
    if (typeof raw !== 'string') return
    const cmd = raw.trim().replace(/[ \t]+/g, ' ')
    const info = identify(cmd)
    if (!info) return
    const exit = typeof value.exitCode === 'number' && Number.isSafeInteger(value.exitCode)
      ? value.exitCode : null
    const base = { ...info, exit }
    const review = (reason: string): Run => ({ ...base, outcome: 'review', reason })
    if (info.scope === 'unknown') return review('无法单独确认测试退出码')
    const sandbox = value.sandbox as Fields | undefined
    if (sandbox?.denied) return review('沙箱拒绝执行')
    if (isError || sandbox?.runnerFailed) return review('工具执行失败')
    if (value.kind !== 'foreground') return review('未取得前台结果')
    if (value.timedOut) return review('执行超时')
    if (value.signal || value.aborted || value.stopped || exit === null) return review('执行中断或缺少退出码')

    const stdout = value.stdout as Fields | undefined
    const stderr = value.stderr as Fields | undefined
    if (stdout?.truncated || stderr?.truncated) return review('输出被截断')
    if (typeof stdout?.text !== 'string') return review('缺少输出')
    const counts = parseCounts(stdout.text + '\n' + (stderr?.text || ''), info.suite)
    if (!counts) return review('缺少唯一完整的测试摘要')
    const { total, passed, failed, omitted } = counts
    if (total === 0 || omitted > 0) return review('存在跳过、取消、待办或空测试集')
    if ((exit === 0) !== (failed === 0)) return review('退出码和摘要矛盾')
    return { ...base, total, passed, outcome: failed === 0 ? 'pass' : 'fail', reason: '' }
  }

}
