import { MarkdownReport } from './MarkdownReport.js';
import { privateNote } from './Privacy.js';
export class FixnoteCommand {
    report = new MarkdownReport();
    help = [
        'Fixnote · 当前会话的测试修正记录',
        '/fixnote           查看最近一条记录',
        '/fixnote list      列出记录编号和状态',
        '/fixnote 1         查看第 1 条记录',
        '/fixnote note 1 原建议 | 检查与修正依据',
        '/fixnote export 1  返回可复制的 Markdown，省略编号时取最近一条',
        '在项目目录让 DSH 前台执行 npm test、pnpm test、vitest run、pytest、python -m unittest 或 mvn test。局部复测可用 node --test tests/文件名.test.mjs。'
    ].join('\n');
    handle(journal, raw) {
        const input = raw.trim();
        if (input === 'help')
            return { kind: 'success', text: this.help };
        const detail = /^(?:(export)(?:\s+([1-9]\d*))?|([1-9]\d*))?$/u.exec(input);
        const note = /^note\s+([1-9]\d*)\s+([^|]+)\|(.+)$/u.exec(input);
        if (input !== 'list' && !detail && !note)
            return { kind: 'error', text: '命令格式有误。\n' + this.help };
        if (!journal.records.length) {
            return { kind: 'success', text: '当前会话还没有测试记录。请先让 DSH 在项目目录前台执行 npm test。\n\n' + this.help };
        }
        if (input === 'list')
            return { kind: 'success', text: this.report.list(journal.records) };
        const id = note?.[1] ?? detail?.[2] ?? detail?.[3];
        const record = journal.find(id ? Number(id) : undefined);
        if (!record)
            return { kind: 'error', text: '找不到记录，请用 /fixnote list 查看可用编号。' };
        if (note) {
            const suggestion = note[2].trim();
            const rationale = note[3].trim();
            if (!suggestion || !rationale || /[\p{Cc}\p{Cf}]/u.test(input) || suggestion.length > 300 || rationale.length > 600) {
                return { kind: 'error', text: '请在同一行填写原建议（1–300 字）和依据（1–600 字），中间用 | 分隔。' };
            }
            if (privateNote(suggestion) || privateNote(rationale)) {
                return { kind: 'error', text: '说明可能含有绝对路径、邮箱或凭据，未保存。请改用项目相对路径并删除敏感信息。' };
            }
            record.annotate(suggestion, rationale);
        }
        return { kind: 'success', text: detail?.[1] ? this.report.render(record) : this.report.preview(record) };
    }
}
