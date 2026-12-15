import { FixnotePlugin } from './FixnotePlugin.js'
import type { Host } from './Host.js'

// Cordis module entry point. Each activation owns its own journal and listeners.
export const name = 'dsh-fixnote'
export const inject = ['commands', 'tools']
export function apply(ctx: Host): void {
  new FixnotePlugin().activate(ctx)
}
