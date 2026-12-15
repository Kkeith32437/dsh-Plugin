// Narrow structural contract for the host surface used by this bundle.
// Cordis owns the lifetime of ctx.on and ctx.commands.register.
export interface Session {
  readonly header: { readonly cwd?: string }
}

export interface Execution {
  readonly agent?: { readonly session: Session }
  readonly name: string
  readonly arguments: unknown
}

export interface Outcome {
  readonly isError: boolean
  readonly value?: unknown
}

export interface Invocation {
  readonly agent: { readonly session: Session }
  readonly rawInput: string
}

export type Reply = { kind: 'success' | 'error', text: string }

export interface Host {
  on(event: 'tools/result', listener: (exec: Execution, result: Outcome) => void): unknown
  readonly commands: {
    register(command: {
      definitionId: string
      name: string
      description: string
      input: { hint: string }
      recordInput: boolean
      handler: (invocation: Invocation) => Reply
    }): unknown
  }
}
