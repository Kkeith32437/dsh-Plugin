import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { Execution, Outcome } from './Host.js'
import type { Fields, Run } from './NodeTestParser.js'
import { reportablePath } from './Privacy.js'

export type Observation =
  | { kind: 'run', directory: string, run: Run }
  | { kind: 'edit', file: string }

export interface ToolInput {
  readonly root: string
  readonly name: string
  readonly args: Fields
  readonly value: Fields
  readonly isError: boolean
}

/** Validate the DSH envelope once. Adapters emit facts, never input or output bodies. */
export abstract class ObservationAdapter {
  protected constructor(private readonly tools: readonly string[]) {}

  read(exec: Execution, result: Outcome): Observation | undefined {
    if (!this.tools.includes(exec.name)) return
    const root = exec.agent?.session?.header?.cwd
    if (typeof root !== 'string' || !isAbsolute(root) || !exec.arguments || typeof exec.arguments !== 'object') return
    return this.observe({
      root, name: exec.name, args: exec.arguments as Fields,
      value: (result.value ?? {}) as Fields, isError: result.isError !== false
    })
  }

  protected abstract observe(input: ToolInput): Observation | undefined

  protected local(root: string, input: unknown): string | undefined {
    if (typeof input !== 'string' || !input.length) return
    const path = relative(root, resolve(root, input)) || '.'
    if (isAbsolute(path) || path === '..' || path.startsWith('..' + sep)) return
    const local = path.split(sep).join('/')
    return reportablePath(local) ? local : undefined
  }
}
