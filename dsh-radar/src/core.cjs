const quality=require('./quality.cjs')
const count = value => Number.isFinite(value) && value>0 ? value : 0
function targets(name, args) {
  let obj = args
  if (typeof args === 'string') {
    try { obj = JSON.parse(args) } catch { return [] }
  }
  if (name === 'apply_patch') return Array.from(String(obj?.patch ?? obj?.input ?? obj?.patchText ?? '').matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm), x=>x[1].trim())
  const path = obj?.path ?? obj?.file_path ?? obj?.filePath
  return typeof path === 'string' && path ? [path] : []
}
function analyse(entries, running, now=Date.now()) {
  const calls=[], pending=new Map(), modified=new Set(), points=[], turns=[]
  let todos=[], input=0, output=0, errors=0, streak=0, peak=0, first, last, start, model='',reported=0
  for(const item of entries) {
    if(item.type!=='event') continue
    const {type,data:d,time:t}=item.event
    if(!Number.isFinite(t)||!d) continue
    first ??= t
    last = t
    if(type==='turn/start') start=t
    if(type==='turn/end') { turns.push([start??first,t]);start=undefined }
    if(type==='todo/write' && Array.isArray(d.todos)) todos=d.todos
    if(type==='assistant/message' && d.usage) {
      const u=d.usage
      const i=count(u.inputTokens)+count(u.cacheReadTokens)+count(u.cacheWriteTokens),o=count(u.outputTokens)
      input+=i; output+=o; reported++
      points.push({t,i,o})
    }
    if(type==='request/header' && typeof d.header?.model==='string')model=d.header.model
    const inner=type.startsWith('tool/ptc-dispatch')
    const open=type==='tool/call'||type==='tool/ptc-dispatch-start'
    const close=type==='tool/result'||type==='tool/ptc-dispatch'
    if(!open&&!close)continue
    const id=inner?'inner:'+d.rootCallId+':'+d.subCallId:'call:'+(d.callId??d.message?.source?.callId)
    let c=pending.get(id)
    if(!c) {
      c={name:d.name||d.message?.source?.name||'tool', t, paths:targets(d.name,d.arguments),state:running?'wait':'unknown',inner}
      calls.push(c)
      pending.set(id,c)
    }
    if(close) {
      if(inner) { c.name=d.name||c.name;c.paths=targets(c.name,d.arguments) }
      c.end=t
      c.state=(inner?d.isError:d.message?.isError)||d.error!=null||(['bash','pwsh'].includes(c.name)&&quality.exit(d,inner)!==0)?'fail':'ok'
      pending.delete(id)
      if(c.state==='fail'){errors++;streak++;peak=Math.max(peak,streak)}
      else {
        streak=0
        if(/^(write|edit|apply_patch|write_file|edit_file|str_replace_editor)$/.test(c.name))
          for(const p of c.paths)modified.add(p.replaceAll('\\','/'))
      }
    }
  }
  const end=running?now:last??now
  if(start!==undefined) turns.push([start,end])
  const duration=turns.reduce((sum,[a,b])=>sum+Math.max(0,b-a),0)
  return {repairs:quality.replay(entries).stats,first:first??end,end,duration,calls,input,output,reported,points,todos,model,files:modified.size,errors,streak,peak,running}
}
function warnings(m,limits){
  const list=[]
  if(m.peak>=limits.fail)list.push({id:'fail',label:`工具连续失败 ${m.peak} 次`,note:m.streak>=limits.fail?'仍在连续失败，建议检查调用参数':'历史峰值，后续调用已成功'})
  if(m.input+m.output>=limits.tokens)list.push({id:'tokens',label:'Token 已达到预算',note:`提醒阈值 ${limits.tokens.toLocaleString('en-US')}`})
  if(m.duration>=limits.minutes*60000)list.push({id:'time',label:'运行时间已达到上限',note:`提醒阈值 ${limits.minutes} 分钟`})
  return list
}
if(typeof module!=='undefined')module.exports={analyse,warnings}
