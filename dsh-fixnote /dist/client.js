"use strict";
window.__ModuleLoader__.load({
    id: 'dsh-fixnote',
    factory(require) {
        const React = require('react');
        return {
            inject: ['slots', 'locale', 'remote', 'remote.commands'],
            apply(ctx) {
                const t = (zh, en) => ctx.locale.resolveText({ zh, en });
                let current = null;
                const observers = new Set();
                function update(next) {
                    current = next;
                    for (const notify of observers)
                        notify();
                }
                function subscribe(notify) {
                    observers.add(notify);
                    return () => { observers.delete(notify); };
                }
                ctx.on('command/executed', (session, name, result) => {
                    if (!result.text)
                        return;
                    if (name === 'fixnote')
                        update({ session, text: result.text });
                    if (name !== 'fixdemo')
                        return;
                    // Keep the lab's explanation separate from the recorded evidence and clipboard.
                    const start = result.text.indexOf('\n\n## 修正记录 #');
                    if (start > 0 && result.text.startsWith('### ')) {
                        update({ session, text: result.text.slice(start + 2), guide: result.text.slice(0, start) });
                    }
                    else if (result.text.includes('/fixnote') || result.kind === 'error') {
                        update({ session, text: result.text });
                    }
                });
                function Exercise({ guide, status, raw }) {
                    const [title, table, explanation] = guide.split('\n\n');
                    const rows = (table ?? '').split('\n').map(row => row.split('|').slice(1, -1).map(cell => cell.trim()));
                    const summary = raw.split('\n').filter(l => l.startsWith('- ') && l.includes(' · '))
                        .map(l => l.slice(2).split(' · ')[0]).join('  →  ');
                    return React.createElement("section", { className: "exercise" },
                        React.createElement("h2", null, title?.replace(/^### /, '')),
                        React.createElement("p", null, explanation),
                        React.createElement("table", null,
                            React.createElement("thead", null,
                                React.createElement("tr", null, rows[0]?.map((h, i) => React.createElement("th", { key: i, scope: "col" }, h)))),
                            React.createElement("tbody", null, rows.slice(2).map((row, i) => React.createElement("tr", { key: i }, row.map((cell, j) => {
                                const tone = cell.endsWith('（错）') ? 'wrong' : cell === '未复测' ? 'pending'
                                    : j === row.length - 1 ? 'checked' : '';
                                return React.createElement("td", { key: j, className: tone }, cell);
                            }))))),
                        React.createElement("div", { className: "progress" },
                            React.createElement("strong", null, status),
                            React.createElement("span", null, summary)),
                        status === '待全量复测'
                            ? React.createElement("p", { className: "hint" },
                                "\u5173\u95ED\u7A97\u53E3\uFF0C\u53D1\u9001 ",
                                React.createElement("code", null, "/fixdemo full"),
                                " \u590D\u6D4B\u6240\u6709\u8BA2\u5355\u3002")
                            : React.createElement("p", { className: "hint" },
                                "\u5173\u95ED\u7A97\u53E3\uFF0C\u53D1\u9001 ",
                                React.createElement("code", null, "/fixnote"),
                                " \u67E5\u770B\u8BB0\u5F55\u3001\u586B\u5199\u8BF4\u660E\u5E76\u590D\u5236 Markdown\u3002"));
                }
                function Review({ view }) {
                    const modal = React.useRef(null);
                    const [guide, setGuide] = React.useState(view.guide);
                    const [text, setText] = React.useState(view.text);
                    const [message, setMessage] = React.useState('');
                    const [saving, setSaving] = React.useState(false);
                    const raw = text.split('\n\n\x60/fixnote note ')[0];
                    const title = /^## 修正记录 #(\d+) · (.+)$/mu.exec(raw);
                    const field = (key) => (raw.split('\n').find(l => l.startsWith('**' + key + '**')) ?? '')
                        .slice(key.length + 4).trim().replace(/\\([\\\x60*_[\]<>|~])/gu, '$1');
                    const [suggestion, setSuggestion] = React.useState(() => field('原建议'));
                    const [reason, setReason] = React.useState(() => field('检查与修正依据'));
                    const changed = suggestion !== field('原建议') || reason !== field('检查与修正依据');
                    const close = () => update(null);
                    React.useEffect(() => {
                        const el = modal.current;
                        el.showModal();
                        return () => el.close();
                    }, []);
                    async function save() {
                        if (!suggestion.trim() || !reason.trim() || suggestion.includes('|')) {
                            setMessage(t('请填好两项，原建议中不能包含 |。', 'Fill in both fields. Remove | from the original suggestion.'));
                            return;
                        }
                        setSaving(true);
                        try {
                            const line = '/fixnote note ' + title[1] + ' ' + suggestion.trim() + ' | ' + reason.trim();
                            const response = await ctx.remote.commands.execute(view.session, line, []);
                            const reply = response.value?.result;
                            if (!response.ok || reply?.kind !== 'success' || !reply.text?.startsWith('## 修正记录')) {
                                setMessage(response.error?.message ?? reply?.text ?? t('记录已失效，请重试。', 'Refresh this note and try again.'));
                                return;
                            }
                            setText(reply.text);
                            setSuggestion(suggestion.trim());
                            setReason(reason.trim());
                            setMessage(t('已保存到当前会话', 'Saved in this session'));
                        }
                        catch (error) {
                            setMessage(t('保存失败，可使用 /fixnote note。', 'Save failed. Try /fixnote note.') +
                                (error instanceof Error ? ' ' + error.message.slice(0, 160) : ''));
                        }
                        finally {
                            setSaving(false);
                        }
                    }
                    async function copy() {
                        try {
                            await navigator.clipboard.writeText(raw);
                            setMessage(t('已复制 Markdown', 'Markdown copied'));
                        }
                        catch {
                            setMessage(t('剪贴板不可用，请从源码区域手动复制。', 'Select the Markdown below to copy manually.'));
                            modal.current?.querySelector('details')?.setAttribute('open', '');
                        }
                    }
                    return React.createElement("dialog", { ref: modal, className: "fixnote", "aria-label": "Fixnote", onCancel: close },
                        React.createElement("style", null, styles),
                        React.createElement("header", null,
                            React.createElement("b", null,
                                React.createElement("span", { "aria-hidden": "true" }, "\u2713"),
                                " Fixnote"),
                            title && React.createElement("small", null,
                                guide ? '演示 · ' : '',
                                "#",
                                title[1]),
                            React.createElement("button", { className: "dismiss", "aria-label": t('关闭', 'Close'), onClick: close }, "\u00D7")),
                        React.createElement("div", { className: "review" }, title && guide ? React.createElement(Exercise, { guide: guide, status: title[2], raw: raw }) : title ? React.createElement(React.Fragment, null,
                            React.createElement("h2", null, title[2]),
                            raw.split('\n').filter(l => l.startsWith('- ')).map((l, i) => {
                                const [count, status, cmd, exit] = l.slice(2).split(' · ');
                                const tone = status === '通过' ? 'ok' : status === '失败' ? 'fail' : 'check';
                                return React.createElement("div", { key: i, className: "run" },
                                    React.createElement("strong", null, count),
                                    React.createElement("span", { className: tone }, status),
                                    React.createElement("code", null, cmd?.replaceAll('\x60', '')),
                                    React.createElement("small", null, exit));
                            }),
                            raw.split('\n').filter(l => /^(?:工作目录 |编辑后|> |\*\*观察到)/u.test(l)).map((l, i) => React.createElement("p", { key: i, className: l.startsWith('>') ? 'hint' : '' }, l.replace(/^> /u, '').replaceAll('**', '').replaceAll('\x60', ''))),
                            React.createElement("label", null,
                                t('原建议', 'Original suggestion'),
                                React.createElement("input", { maxLength: 300, value: suggestion, disabled: saving, onChange: e => { setSuggestion(e.currentTarget.value); setMessage(''); }, placeholder: t('当时的建议或假设是什么？', 'What was proposed?') })),
                            React.createElement("label", null,
                                t('检查与修正依据', 'Review and reasoning'),
                                React.createElement("input", { maxLength: 600, value: reason, disabled: saving, onChange: e => { setReason(e.currentTarget.value); setMessage(''); }, placeholder: t('如何验证？为什么这样改？', 'How did you check it? Why this change?') })),
                            React.createElement("details", null,
                                React.createElement("summary", null, t('查看 Markdown', 'View Markdown')),
                                React.createElement("pre", null, raw))) : React.createElement("pre", null, raw)),
                        React.createElement("footer", null,
                            React.createElement("small", { "aria-live": "polite" }, guide ? '演示脚本已运行，Fixnote 已记录结果' : message),
                            guide
                                ? React.createElement("button", { className: "primary", onClick: () => setGuide(undefined) }, "\u67E5\u770B\u4FEE\u6B63\u8BB0\u5F55")
                                : title && changed
                                    ? React.createElement("button", { className: "primary", disabled: saving, onClick: save }, t('保存说明', 'Save note'))
                                    : React.createElement("button", { className: "primary", onClick: copy }, t('复制 Markdown', 'Copy Markdown'))));
                }
                function Overlay() {
                    const view = React.useSyncExternalStore(subscribe, () => current);
                    return view ? React.createElement(Review, { key: view.session + view.text, view: view }) : null;
                }
                const styles = `
          dialog.fixnote{--line:var(--dsw-alias-border-l2);--muted:var(--dsw-alias-label-secondary);
            padding:0;margin:auto;box-sizing:border-box;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);
            width:min(560px,94vw);max-height:90vh;border:1px solid var(--line);border-radius:20px;
            font:inherit;font-size:14px;line-height:1.55;box-shadow:var(--dsw-elevation-prominent)}
          .fixnote::backdrop{background:var(--dsw-alias-bg-mask-2)}
          .fixnote header,.fixnote footer{padding:14px 22px;display:flex;align-items:center;gap:12px}
          .fixnote header{border-bottom:1px solid var(--line)}
          .fixnote b{display:flex;gap:9px;align-items:center;font-size:16px;letter-spacing:-.4px}
          .fixnote b span{display:grid;place-items:center;width:23px;height:23px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-on-color);border-radius:7px}
          .fixnote small,.fixnote details{color:var(--muted);font-size:12px}
          .fixnote button,.fixnote summary{cursor:pointer}
          .fixnote button{border:0;font:inherit;background:none;color:inherit}
          .fixnote button:hover{opacity:.8}
          .fixnote .dismiss{margin-left:auto;font-size:24px;line-height:1;padding:2px 4px}
          .fixnote .review{padding:18px 22px}
          .fixnote h2{font-size:21px;font-weight:600;margin:0 0 10px}
          .fixnote table{width:100%;margin:16px 0;border-spacing:0;font-size:14px;font-variant-numeric:tabular-nums}
          .fixnote th,.fixnote td{padding:10px 4px;border-bottom:1px solid var(--line);text-align:center}
          .fixnote th{font-size:13px;background:var(--dsw-alias-bg-layer-2);font-weight:550}
          .fixnote td:first-child,.fixnote .checked,.fixnote .wrong{font-weight:600}
          .fixnote .pending{color:var(--muted);font-size:13px}
          .fixnote .wrong{color:light-dark(#af3517,#ff9e8b);background:rgba(230,85,42,.08)}
          .fixnote .checked{color:light-dark(#09734b,#84e1b2);background:rgba(13,160,102,.07)}
          .fixnote .progress{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px;margin:16px 0}
          .fixnote .progress span{color:var(--muted);font-size:13px}
          .fixnote .exercise .hint{margin-bottom:0}
          .fixnote .exercise .hint code{font-size:13px;color:inherit;font-weight:600}
          .fixnote .primary{flex-shrink:0}
          .fixnote .run{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:9px 0;border-bottom:1px solid var(--line);font-size:13px;font-variant-numeric:tabular-nums}
          .fixnote .run strong{min-width:68px;font-weight:550}
          .fixnote .ok{color:var(--dsw-alias-state-success-primary)}
          .fixnote .fail{color:var(--dsw-alias-state-error-primary)}
          .fixnote code{font:12px var(--ds-font-family-code,monospace);font-variant-ligatures:none;color:var(--muted);overflow-wrap:anywhere}
          .fixnote .run small,.fixnote .primary{margin-left:auto}
          .fixnote p{margin:10px 0;overflow-wrap:anywhere;font-size:13px}
          .fixnote .hint{color:var(--dsw-alias-brand-text);padding:8px 12px;border-left:3px solid var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
          .fixnote label{display:block;margin:14px 0;font-size:13px;font-weight:500}
          .fixnote input{display:block;box-sizing:border-box;width:100%;font:inherit;font-weight:400;font-size:14px;padding:8px 10px;margin-top:5px;border:1px solid var(--line);background:var(--dsw-alias-bg-base);color:inherit;border-radius:9px}
          .fixnote pre{white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;margin:8px 0;font:13px/1.65 var(--ds-font-family-code,monospace)}
          .fixnote footer{border-top:1px solid var(--line)}
          .fixnote .primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-on-color);border-radius:10px;padding:8px 16px;font-size:14px;white-space:nowrap}
        `;
                ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-fixnote.review' }, Overlay));
            }
        };
    }
});
