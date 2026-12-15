import { FixRecord } from './FixRecord.js'
import type { Observation } from './ObservationAdapter.js'

/** The plugin owns a separate, bounded journal for each live session. */
export class SessionJournal {
  private sequence = 0
  private readonly recent: FixRecord[] = []
  private readonly pending = new Set<string>()

  get records(): readonly FixRecord[] {
    return this.recent
  }

  find(id?: number): FixRecord | undefined {
    return id === undefined ? this.recent[0] : this.recent.find(r => r.id === id)
  }

  accept(event: Observation) {
    if (event.kind === 'edit') {
      // Assign nested paths to the most specific already observed project.
      const record = this.recent
        .filter(r => r.directory === '.' || event.file.startsWith(r.directory + '/'))
        .sort((a, b) => b.directory.length - a.directory.length)[0]
      if (!record) {
        // Before the first test the working directory of this edit is unknown.
        if (this.pending.size >= 100) this.pending.delete(this.pending.values().next().value!)
        this.pending.add(event.file)
        return
      }
      const suites = new Set(this.recent.filter(r => r.directory === record.directory).map(r => r.suite))
      for (const suite of suites) this.open(record.directory, suite).edited(event.file)
      return
    }
    const record = this.open(event.directory, event.run.suite)
    for (const file of this.pending) {
      if (event.directory === '.' || file.startsWith(event.directory + '/')) {
        record.edited(file)
        this.pending.delete(file)
      }
    }
    record.observe({...event.run, time: Date.now()})
  }

  private open(directory: string, suite: string): FixRecord {
    const last = this.recent.find(r => r.directory === directory && r.suite === suite)
    if (last && last.status !== '全量通过') {
      this.recent.splice(this.recent.indexOf(last), 1)
      this.recent.unshift(last)
      return last
    }
    const created = new FixRecord(++this.sequence, directory, last?.fullCount, suite)
    this.recent.unshift(created)
    if (this.recent.length > 20) this.recent.pop()
    return created
  }
}
