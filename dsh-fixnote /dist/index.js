import { FixnotePlugin } from './FixnotePlugin.js';
// Cordis module entry point. Each activation owns its own journal and listeners.
export const name = 'dsh-fixnote';
export const inject = ['commands', 'tools'];
export function apply(ctx) {
    new FixnotePlugin().activate(ctx);
}
