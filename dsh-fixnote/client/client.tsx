declare function installQuality(ctx:Client, R:ReactAPI, show:(view:NoteView)=>void):void
// Loaded by DSH's Web client. The host provides React, locale, commands and the overlay slot.
type ReactAPI = typeof React
type Receipt = { kind: 'success' | 'error', text?: string }
type NoteView = { session: string, text: string, guide?: string }
interface Client {
  locale: { resolveText(value: { zh: string, en: string }): string }
  on(name: 'command/executed', handler: (session: string, name: string, result: Receipt) => void): void
  slots: {
    inject(name: string, mount: () => unknown): void
    register(options: { name: string, id: string }, component: React.ComponentType): unknown
  }
  remote: {
    commands: {
      execute(session: string, line: string, files: never[]): Promise<{
        ok: boolean, value?: { result: Receipt }, error?: { message: string }
      }>
    }
  }
}
interface Window {
  __ModuleLoader__: {
    load(module: { id: string, factory: (require: (id: 'react') => ReactAPI) => {
      inject: string[], apply(ctx: Client): void
    } }): void
  }
}

window.__ModuleLoader__.load({
  id: 'dsh-fixnote',
  factory(require) {
    const React = require('react')
    return {
      inject: ['slots', 'locale', 'remote', 'remote.commands','sessions','sidebarRight','sidebarRightTabs'],
      apply(ctx) {
        const t = (zh: string, en: string) => ctx.locale.resolveText({ zh, en })
        let current: NoteView | null = null
        const observers = new Set<() => void>()
        function update(next: NoteView | null) {
          current = next
          for (const notify of observers) notify()
        }
        function subscribe(notify: () => void) {
          observers.add(notify)
          return () => { observers.delete(notify) }
        }
        installQuality(ctx,React,update)
        ctx.on('command/executed', (session, name, result) => {
          if (!result.text) return
          if (name === 'fixnote') {
            window.dispatchEvent(new Event('fixnote:changed'))
            update({ session, text: result.text })
          }
          if (name !== 'fixdemo') return
          // Keep the lab's explanation separate from the recorded evidence and clipboard.
          const start = result.text.indexOf('\n\n## 修正记录 #')
          if (start > 0 && result.text.startsWith('### ')) {
            update({ session, text: result.text.slice(start + 2), guide: result.text.slice(0, start) })
          } else if (result.text.includes('/fixnote') || result.kind === 'error') {
            update({ session, text: result.text })
          }
        })

        function Exercise({ guide, status, raw }: { guide: string, status: string, raw: string }) {
          const [title, table, explanation] = guide.split('\n\n')
          const rows = (table ?? '').split('\n').map(row => row.split('|').slice(1, -1).map(cell => cell.trim()))
          const summary = raw.split('\n').filter(l => l.startsWith('- ') && l.includes(' · '))
            .map(l => l.slice(2).split(' · ')[0]).join('  →  ')
          return <section className="exercise">
            <h2>{title?.replace(/^### /, '')}</h2>
            <p>{explanation}</p>
            <table>
              <thead><tr>{rows[0]?.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
              <tbody>{rows.slice(2).map((row, i) => <tr key={i}>{row.map((cell, j) => {
                const tone = cell.endsWith('（错）') ? 'wrong' : cell === '未复测' ? 'pending'
                  : j === row.length - 1 ? 'checked' : ''
                return <td key={j} className={tone}>{cell}</td>
              })}</tr>)}</tbody>
            </table>
            <div className="progress"><strong>{status}</strong><span>{summary}</span></div>
            {status === '待全量复测'
              ? <p className="hint">关闭窗口，发送 <code>/fixdemo full</code> 复测所有订单。</p>
              : <p className="hint">关闭窗口，发送 <code>/fixnote</code> 查看记录、填写说明并复制 Markdown。</p>}
          </section>
        }

        function Review({ view }: { view: NoteView }) {
          const modal = React.useRef<HTMLDialogElement>(null)
          const [guide, setGuide] = React.useState(view.guide)
          const [text, setText] = React.useState(view.text)
          const [message, setMessage] = React.useState('')
          const [saving, setSaving] = React.useState(false)
          const raw = text.split('\n\n\x60/fixnote note ')[0]!
          const title = /^## 修正记录 #(\d+) · (.+)$/mu.exec(raw)
          const field = (key: string) => (raw.split('\n').find(l => l.startsWith('**' + key + '**')) ?? '')
            .slice(key.length + 4).trim().replace(/\\([\\\x60*_[\]<>|~])/gu, '$1')
          const [suggestion, setSuggestion] = React.useState(() => field('原建议'))
          const [reason, setReason] = React.useState(() => field('检查与修正依据'))
          const changed = suggestion !== field('原建议') || reason !== field('检查与修正依据')
          const close = () => update(null)
          React.useEffect(() => {
            const el = modal.current!
            el.showModal()
            return () => el.close()
          }, [])

          async function save() {
            if (!suggestion.trim() || !reason.trim() || suggestion.includes('|')) {
              setMessage(t('请填好两项，原建议中不能包含 |。', 'Fill in both fields. Remove | from the original suggestion.'))
              return
            }
            setSaving(true)
            try {
              const line = '/fixnote note ' + title![1] + ' ' + suggestion.trim() + ' | ' + reason.trim()
              const response = await ctx.remote.commands.execute(view.session, line, [])
              const reply = response.value?.result
              if (!response.ok || reply?.kind !== 'success' || !reply.text?.startsWith('## 修正记录')) {
                setMessage(response.error?.message ?? reply?.text ?? t('记录已失效，请重试。', 'Refresh this note and try again.'))
                return
              }
              setText(reply.text)
              window.dispatchEvent(new Event('fixnote:changed'))
              setSuggestion(suggestion.trim())
              setReason(reason.trim())
              setMessage(t('已保存到当前会话', 'Saved in this session'))
            } catch (error) {
              setMessage(t('保存失败，可使用 /fixnote note。', 'Save failed. Try /fixnote note.') +
                (error instanceof Error ? ' ' + error.message.slice(0, 160) : ''))
            } finally { setSaving(false) }
          }

          async function copy() {
            try {
              await navigator.clipboard.writeText(raw)
              setMessage(t('已复制 Markdown', 'Markdown copied'))
            } catch {
              setMessage(t('剪贴板不可用，请从源码区域手动复制。', 'Select the Markdown below to copy manually.'))
              modal.current?.querySelector('details')?.setAttribute('open', '')
            }
          }

          return <dialog ref={modal} className="fixnote" aria-label="Fixnote" onCancel={close}>
            <style>{styles}</style>
            <header>
              <b><span aria-hidden="true">✓</span> Fixnote</b>
              {title && <small>{guide ? '演示 · ' : ''}#{title[1]}</small>}
              <button className="dismiss" aria-label={t('关闭', 'Close')} onClick={close}>×</button>
            </header>
            <div className="review">
              {title && guide ? <Exercise guide={guide} status={title[2]!} raw={raw}/> : title ? <>
                <h2>{title[2]}</h2>
                {raw.split('\n').filter(l => l.startsWith('- ')).map((l, i) => {
                  const [count, status, cmd, exit] = l.slice(2).split(' · ')
                  const tone = status === '通过' ? 'ok' : status === '失败' ? 'fail' : 'check'
                  return <div key={i} className="run">
                    <strong>{count}</strong><span className={tone}>{status}</span>
                    <code>{cmd?.replaceAll('\x60', '')}</code><small>{exit}</small>
                  </div>
                })}
                {raw.split('\n').filter(l => /^(?:工作目录 |编辑后|> |\*\*观察到)/u.test(l)).map((l, i) =>
                  <p key={i} className={l.startsWith('>') ? 'hint' : ''}>{l.replace(/^> /u, '').replaceAll('**', '').replaceAll('\x60', '')}</p>)}
                <label>{t('原建议', 'Original suggestion')}
                  <input maxLength={300} value={suggestion} disabled={saving} onChange={e => { setSuggestion(e.currentTarget.value); setMessage('') }}
                    placeholder={t('当时的建议或假设是什么？', 'What was proposed?')}/></label>
                <label>{t('检查与修正依据', 'Review and reasoning')}
                  <input maxLength={600} value={reason} disabled={saving} onChange={e => { setReason(e.currentTarget.value); setMessage('') }}
                    placeholder={t('如何验证？为什么这样改？', 'How did you check it? Why this change?')}/></label>
                <details><summary>{t('查看 Markdown', 'View Markdown')}</summary><pre>{raw}</pre></details>
              </> : <pre>{raw}</pre>}
            </div>
            <footer>
              <small aria-live="polite">{guide ? '演示脚本已运行，Fixnote 已记录结果' : message}</small>
              {guide
                ? <button className="primary" onClick={() => setGuide(undefined)}>查看修正记录</button>
                : title && changed
                ? <button className="primary" disabled={saving} onClick={save}>{t('保存说明', 'Save note')}</button>
                : <button className="primary" onClick={copy}>{t('复制 Markdown', 'Copy Markdown')}</button>}
            </footer>
          </dialog>
        }

        function Overlay() {
          const view = React.useSyncExternalStore(subscribe, () => current)
          return view ? <Review key={view.session + view.text} view={view}/> : null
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
        `
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'dsh-fixnote.review' }, Overlay))
      }
    }
  }
})
