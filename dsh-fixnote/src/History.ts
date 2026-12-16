import type {Session} from './Host.js'
type Entry = {type:string, time:number, data?:{name?:string,commandId?:string,kind?:string,text?:string}}
type StoredSession = Session & {seq?:number,eventAt?:(seq:number)=>Entry|undefined}

// Pair the most recent successful Markdown receipt with its original Fixnote command.
// This is historical evidence. Never turn it into new tool calls or live test results.
export function lastReceipt(session:StoredSession) {
  if (!session.eventAt || !session.seq) return
  const done=new Map<string,{text:string,time:number}>()
  for(let i=session.seq-1;i>=0;i--){
    const e=session.eventAt(i)
    const d=e?.data
    if(!e||!d?.commandId)continue
    if(e.type==='command/done'&&d.kind==='success'&&d.text?.startsWith('## 修正记录 #')){
      done.set(d.commandId,{text:d.text,time:e.time})
    }
    if(e.type!=='command/run'||d.name!=='fixnote')continue
    const hit=done.get(d.commandId)
    if(!hit)continue
    const text=hit.text.split('\n\n\x60/fixnote note ')[0]!
    const title=/^## 修正记录 #(\d+) · (全量通过|待全量复测|待复核)$/m.exec(text)
    if(!title)continue
    const id=Number(title[1])
    if(!Number.isSafeInteger(id)||id<1)continue
    const reason=(/^\*\*检查与修正依据\*\*  (.+)$/m.exec(text)?.[1]||'').replace(/\\([\\\x60*_[\]<>|~])/gu,'$1')
    return {time:hit.time,id,text,reason}
  }
}
