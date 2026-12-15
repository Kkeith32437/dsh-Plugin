import { ObservationAdapter } from './ObservationAdapter.js';
export class FileEditAdapter extends ObservationAdapter {
    constructor() { super(['edit', 'write', 'str_replace_editor']); }
    observe({ root, name, args, value, isError }) {
        if (isError)
            return;
        const editor = name === 'str_replace_editor';
        if (editor && !['create', 'str_replace', 'insert'].includes(String(args.command)))
            return;
        const file = this.local(root, value.path ?? (editor ? args.path : args.file_path));
        if (!file || file === '.')
            return;
        return { kind: 'edit', file };
    }
}
