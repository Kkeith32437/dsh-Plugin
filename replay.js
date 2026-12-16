const parser=new NodeTestParser()
const body=m=>(Array.isArray(m?.content)?m.content:[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
function exit(d,inner){
  const m=inner?d:d.message
  const codes=[d.exitCode,d.meta?.exitCode,m?.exitCode,...Array.from(body(m).matchAll(/\[exit code:\s*(-?\d+)\]/ig),m=>Number(m[1]))].filter(v=>v!==undefined)
  return codes.length===0?0:codes.every(c=>c===codes[0])?codes[0]:null
}
function replay(entries){
  const calls=new Map(), baselines=new Map(), runs=new Map(), repairs=[], open=new Map()
  let duration=0,tokens=0,reports=0,started
  for(const item of entries){
    if(item.type!=='event')continue
    const {type,seq,time,data:d}=item.event
    if(!d)continue
    if(open.size&&type==='assistant/message'&&d.usage){
      const u=d.usage,n=u.totalTokens??['inputTokens','cacheReadTokens','cacheWriteTokens','outputTokens'].reduce((s,k)=>s+(Number(u[k])||0),0)
      if(Number.isFinite(n)&&n>=0){reports++;tokens+=n}
    }
    const inner=type.startsWith('tool/ptc-dispatch')
    const key=inner?d.rootCallId+':'+d.subCallId:'tool:'+(d.callId??d.message?.source?.callId)
    if(type==='tool/call'||type==='tool/ptc-dispatch-start'){calls.set(key,d);continue}
    if(type!=='tool/result'&&type!=='tool/ptc-dispatch')continue
    const c=calls.get(key)??(inner?d:null)
    calls.delete(key)
    if(!c||!['bash','pwsh'].includes(c.name))continue
    let a=c.arguments??d.arguments
    if(typeof a==='string'){try{a=JSON.parse(a)}catch{continue}}
    const m=inner?d:d.message, text=body(m)
    const v={kind:'foreground',exitCode:exit(d,inner),timedOut:d.timedOut,stdout:{text,
      truncated:/\[(?:still running|timed out|killed by signal|sandbox:|permission denied|.*truncat|.*omitted|.*background)|started background job/i.test(text)}}
    let r=parser.parse(a?.command,v,!!(m?.isError||d.error!=null||!m))
    if(!r)continue
    const group=JSON.stringify([String(d.meta?.cwd??a.workdir??'.').replaceAll('\\','/').replace(/\/+$/,''),r.suite])
    const baseline=baselines.get(group)||0
    if(r.scope==='full'&&r.total!=null){
      if(r.total<baseline)r={...r,outcome:'review',reason:'用例数从 '+baseline+' 减少到 '+r.total}
      baselines.set(group,Math.max(baseline,r.total))
    }
    runs.set(seq,{...r,group})
    let repair=open.get(group)
    if(!repair&&r.outcome==='fail'){
      if(!open.size)started=time
      repair={start:time,reruns:0,closed:false}
      open.set(group,repair);repairs.push(repair)
    }else if(repair){
      repair.reruns++
      if(r.scope==='full'&&r.outcome==='pass'){
        repair.closed=true
        open.delete(group)
        if(!open.size)duration+=Math.max(0,time-started)
      }
    }
  }
  const last=entries.findLast(e=>e.type==='event')?.event.time
  if(open.size)duration+=Math.max(0,last-started)
  return {runs,stats:{total:repairs.length,closed:repairs.length-open.size,reruns:repairs.reduce((n,x)=>n+x.reruns,0),tokens:reports?tokens:null,duration}}
}
return {replay,identify,exit}
