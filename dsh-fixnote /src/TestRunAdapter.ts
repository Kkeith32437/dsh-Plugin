import { NodeTestParser } from './NodeTestParser.js'
import { ObservationAdapter, type Observation, type ToolInput } from './ObservationAdapter.js'

export class TestRunAdapter extends ObservationAdapter {
  private readonly tests = new NodeTestParser()

  constructor() { super(['bash', 'pwsh']) }

  protected override observe({ root, args, value, isError }: ToolInput): Observation | undefined {
    const run = this.tests.parse(args.command, value, isError)
    if (!run) return
    const directory = this.local(root, value.cwd ?? args.workdir ?? root)
    if (!directory) return
    if (!value.cwd && run.outcome !== 'review') {
      return { kind: 'run', directory, run: { ...run, outcome: 'review', reason: '未确认实际工作目录' } }
    }
    return { kind: 'run', directory, run }
  }
}
