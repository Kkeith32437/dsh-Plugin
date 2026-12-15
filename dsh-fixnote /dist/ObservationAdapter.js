import { isAbsolute, relative, resolve, sep } from 'node:path';
import { reportablePath } from './Privacy.js';
/** Validate the DSH envelope once. Adapters emit facts, never input or output bodies. */
export class ObservationAdapter {
    tools;
    constructor(tools) {
        this.tools = tools;
    }
    read(exec, result) {
        if (!this.tools.includes(exec.name))
            return;
        const root = exec.agent?.session?.header?.cwd;
        if (typeof root !== 'string' || !isAbsolute(root) || !exec.arguments || typeof exec.arguments !== 'object')
            return;
        return this.observe({
            root, name: exec.name, args: exec.arguments,
            value: (result.value ?? {}), isError: result.isError !== false
        });
    }
    local(root, input) {
        if (typeof input !== 'string' || !input.length)
            return;
        const path = relative(root, resolve(root, input)) || '.';
        if (isAbsolute(path) || path === '..' || path.startsWith('..' + sep))
            return;
        const local = path.split(sep).join('/');
        return reportablePath(local) ? local : undefined;
    }
}
