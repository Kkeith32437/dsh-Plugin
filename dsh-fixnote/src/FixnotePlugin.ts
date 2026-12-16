import { FixnoteCommand } from './FixnoteCommand.js'
import type { Host, Session } from './Host.js'
import type { ObservationAdapter } from './ObservationAdapter.js'
import { FileEditAdapter } from './FileEditAdapter.js'
import { TestRunAdapter } from './TestRunAdapter.js'
import { SessionJournal } from './SessionJournal.js'

export class FixnotePlugin {
  private readonly sessions = new WeakMap<Session, SessionJournal>()
  private readonly adapters: readonly ObservationAdapter[] = [new TestRunAdapter(), new FileEditAdapter()]
  private readonly command = new FixnoteCommand()

  private journal(session: Session) {
    let journal = this.sessions.get(session)
    if (!journal) {
      journal = new SessionJournal()
      this.sessions.set(session, journal)
    }
    return journal
  }

  snapshot(session: Session) {
    return this.journal(session).records.map(r => ({
      id:r.id, suite:r.suite, directory:r.directory, status:r.status, runs:r.runs,
      files:r.files, changed:r.testsChanged, reason:r.reason, suggestion:r.suggestion, hidden:r.hiddenRuns
    }))
  }

  activate(ctx: Host) {
    ctx.on('tools/result', (exec, result) => {
      if (!exec.agent) return
      for (const adapter of this.adapters) {
        const event = adapter.read(exec, result)
        if (event) {
          this.journal(exec.agent.session).accept(event)
          return
        }
      }
    })
    ctx.commands.register({
      definitionId: 'dsh-fixnote/fixnote',
      name: 'fixnote',
      description: '查看测试复测结果、记录修正依据并生成 Markdown',
      input: { hint: '[list | 编号 | note 编号 原建议 | 依据 | export 编号 | help]' },
      recordInput: false,
      handler: ({ agent, rawInput }) => this.command.handle(this.journal(agent.session), rawInput)
    })
  }
}
