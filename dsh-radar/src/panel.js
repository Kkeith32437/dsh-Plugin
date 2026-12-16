const icons={
  radar:'M21.9 11a10 10 0 1 1-8.8-9 M17.4 11a5.5 5.5 0 1 1-4.5-4.5 M12 12 21 3 M12 12h.01',
  settings:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  tools:'M8 6 2 12l6 6M16 6l6 6-6 6M14 4l-4 16',
  files:'M6 2h8l5 5v14H5V2h1M14 2v6h5M8 13h8M8 17h5',
  agents:'M14 20v-2a5 4 0 0 0-5-4H7a5 4 0 0 0-5 4v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4q6 3 0 7M17 14q5 1 5 6',
  pause:'M8 5v14M16 5v14',play:'M6 4l13 8-13 8Z',stop:'M5 5h14v14H5Z',
  replay:'M4 4v6h6M4 10A8.5 8.5 0 1 1 6 18',
  warn:'M10 4q2-3 4 0l8 14q1 3-2 3H4q-3 0-2-3ZM12 9v4M12 17h.01',
  next:'M9 6l6 6-6 6',close:'M6 6l12 12M18 6 6 18',ok:'M5 12l5 5L20 7',
  term:'M4 5l7 7-7 7M13 19h7',pulse:'M2 12h5l3-8 4 16 3-8h5',
  tokens:'M3 7l9-5 9 5-9 5-9-5M3 12l9 5 9-5M3 17l9 5 9-5'
}
const svg=(name,size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='pause'?3:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=n=>n.toLocaleString('en-US'),pad=n=>String(n).padStart(2,'0')
const elapsed=n=>[Math.floor(n/3600000),Math.floor(n/60000)%60,Math.floor(n/1000)%60].map(pad).join(':')
const stamp=t=>new Date(t).toTimeString().slice(0,8)
function graph(m,range,width){
  if(!m.points.length)return '<div class="empty">收到模型用量后将在这里显示趋势</div>'
  const start=Math.max(m.first,m.end-(range||Infinity)), span=Math.max(m.end-start,1)
  const n=Math.min(50,Math.max(12,Math.floor(width/15)),Math.max(5,m.points.length))
  const bins=Array.from({length:n},()=>[0,0])
  for(const p of m.points)if(p.t>=start){
    const b=bins[Math.max(0,Math.min(n-1,Math.floor((p.t-start)*n/span)))]
    b[0]+=p.i;b[1]+=p.o
  }
  const top=Math.max(10,...bins.flat()), unit=10**Math.max(0,Math.floor(Math.log10(top))-1)
  const max=Math.ceil(top/(4*unit))*unit*4
  const short=x=>x>=1e6?+(x/1e6).toFixed(1)+'M':x>=1000?+(x/1000).toFixed(1)+'k':x
  const defs=['#4169ef','#19b19b'].map((color,j)=>`<linearGradient id="g${j}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity=".015"/></linearGradient>`).join('')
  const series=['#4169ef','#19b19b'].map((color,j)=>{
    const path=bins.map((p,i)=>`${i?'L':'M'}${i*600/(n-1)} ${106-p[j]/max*100}`).join('')
    return `<path d="${path}V106H0Z" fill="url(#g${j})"/><path d="${path}" stroke="${color}" fill="none" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
  }).join('')
  return `<div class="chart"><aside>${[4,3,2,1,0].map(k=>`<span>${short(k*max/4)}</span>`).join('')}</aside>
    <div class="plot"><svg width="100%" height="112" viewBox="0 0 600 112" preserveAspectRatio="none" role="img" aria-label="每个时间段的输入和输出 Token 数量"><defs>${defs}</defs>
    ${[6,31,56,81,106].map(y=>`<path d="M0 ${y}H600" stroke="var(--line)" stroke-dasharray="4 4"/>`).join('')}${series}</svg>
    <div class="zones">${bins.map(([i,o],k)=>`<i data-tip="${stamp(start+span*k/n)} – ${stamp(start+span*(k+1)/n)}<br>输入 ${fmt(i)} · 输出 ${fmt(o)}"></i>`).join('')}</div><div class="tip"></div>
    <footer>${(span<240000?[0,.5,1]:[0,.25,.5,.75,1]).map(f=>`<span>${stamp(start+span*f).slice(0,span<240000?8:5)}</span>`).join('')}</footer></div></div>`
}
function mount(host,source){
  const root=host.shadowRoot||host.attachShadow({mode:'open'})
  root.innerHTML=`<style>${styles}</style><div class="viewport"><main></main></div><div class="overlay" hidden></div>`
  const $=s=>root.querySelector(s),body=$('main'),viewport=$('.viewport'),overlay=$('.overlay')
  const defaults={tokens:100000,minutes:30,fail:3}
  let limits={...defaults},m,frozen=false,range=0,filter='all',limit=8,stopped=false,confirmTurn,busy=false
  const key='dsh-radar.v1.'+(source.demo?'demo':'live')
  try{const saved=JSON.parse(localStorage.getItem(key));for(const k in defaults)if(Number.isSafeInteger(saved?.[k])&&saved[k]>0)limits[k]=saved[k]}catch{}
  const button=(id,label,icon,cls='')=>`<button data-act="${id}" title="${label}" aria-label="${label}" class="${cls}">${svg(icon,17)}<span>${label}</span></button>`
  function dialog(title,html){
    overlay.hidden=false
    overlay.innerHTML=`<section class="modal" role="dialog" aria-modal="true" aria-label="${title}"><div class="row"><h2>${title}</h2>${button('close','关闭','close','icon')}</div>${html}</section>`
    overlay.querySelector('input,button')?.focus()
  }
  function close(){overlay.hidden=true;overlay.innerHTML=''}
  function settings(){
    dialog('提醒设置',`<form><p>按当前会话已加载的记录统计。达到阈值后仅在面板内提醒，不会自动停止任务。</p>
    ${[['tokens','Token 预算'],['minutes','运行时长（分钟）'],['fail','工具连续失败次数']].map(([k,label])=>`<label>${label}<input type="number" name="${k}" value="${limits[k]}" min="1" max="999999999" step="1" required></label>`).join('')}
    <div class="row actions"><button type="button" data-act="reset">恢复默认</button><button class="primary">保存设置</button></div></form>`)
  }
  function render(){
    if(stopped)return
    if(!frozen)m=source.get()
    const alerts=warnings(m,limits),done=m.todos.filter(t=>t.status==='completed').length,now=m.todos.find(t=>t.status==='in_progress')
    const total=m.input+m.output,percent=Math.round(100*total/limits.tokens)
    const visible=m.calls.filter(c=>filter==='all'||c.state===filter).reverse()
    const metrics=[['time','运行时长',elapsed(m.duration),'各轮运行时长之和，不含轮次间空闲时间'],['tools','工具调用',fmt(m.calls.length),'包含嵌套工具调用'],['files','修改文件',fmt(m.files),'只统计成功写入或编辑的不同文件路径，不含终端操作'],['agents','活跃子代理',fmt(m.agents),'会话目录中运行中的直接子代理']]
    const tab=(id,label,active)=>`<button data-act="${id}" aria-pressed="${active}">${label}</button>`
    const state=frozen?'显示已暂停':m.offline?'未就绪':m.running?'运行中':m.stopped?'已停止':'空闲'
    const lastTip=$('.zones i:hover')
    const tipIndex=lastTip?[...lastTip.parentNode.children].indexOf(lastTip):-1
    const focus=root.activeElement?.dataset?.act
    const status={ok:'成功',fail:'失败',wait:'执行中',unknown:'无结果'}
    body.innerHTML=`<header class="row"><div class="flex"><b class="logo">${svg('radar',23)}</b><strong>Radar</strong><span class="sub">运行监控</span></div>
      <div class="flex">${source.demo?'<span class="demo">模拟数据</span>':''}${button('settings','提醒设置','settings','icon')}</div></header>
      <section class="task"><div class="row">
      <div class="flex grow"><span class="state ${m.running&&!frozen&&!m.offline?'live':''}">${state}</span><h1 title="${esc(m.title)}">${esc(m.title)}</h1></div>
      <div class="flex">${source.demo&&m.stopped?button('restart','重新演示','replay'):button('pause',frozen?'恢复显示':'暂停显示',frozen?'play':'pause','toggle')+(m.running&&!frozen&&!m.offline?button('stop',source.demo?'停止演示':'停止任务','stop','danger icon'):'')}</div></div>
      ${m.todos.length?`<div class="row progress"><span>${esc(now?.content||'待办进度')}</span><b>${done} / ${m.todos.length} 项</b></div><div class="track"><i style="width:${done/m.todos.length*100}%"></i></div>`:''}
      ${m.partial?`<div class="partial">统计仅覆盖已加载记录 ${m.canLoad?'<button data-act="older">加载更早记录</button>':'正在加载…'}</div>`:''}</section>
      <div class="metrics">${metrics.map(([icon,name,v,title])=>`<section title="${title}"><div class="flex">${svg(icon)}${name}</div><strong>${v}</strong></section>`).join('')}</div>
      <section class="tokens"><div class="row"><h2>Token 用量</h2><div class="tabs">${tab('whole','全部',!range)}${tab('recent','近 5 分钟',!!range)}</div></div>
      <div class="row usage"><div><strong>${m.reported?fmt(total):'—'}</strong> <span>/ ${fmt(limits.tokens)}</span></div><b>${m.reported?'预算已用 '+percent+'%':'等待用量上报'}</b></div>
      <div class="track"><i style="width:${Math.min(total/limits.tokens*100,100)}%;background:${percent>=100?'#e3932d':'var(--blue)'}"></i></div>
      <div class="flex legend"><span>输入 <b>${fmt(m.input)}</b></span><span>输出 <b>${fmt(m.output)}</b></span><small>分时用量</small></div>
      ${graph(m,range,body.clientWidth-80)}</section>
      ${alerts.map(a=>`<button class="alert" data-act="${a.id==='fail'?'inspect':'settings'}">${svg('warn',19)}<span><b>${a.label}</b>${a.note}</span>${svg('next')}</button>`).join('')}
      <section class="tokens repair" title="从首次测试失败到同目录同组全量通过，未完成时计至最后事件。重叠时间只计一次，含等待时间和区间内其他任务。">
        <div class="row"><h2>测试修复</h2><b>${m.repairs.closed} / ${m.repairs.total} 已修复</b></div>
        <div class="row usage"><strong>${m.repairs.reruns} 次复测</strong><span>${elapsed(m.repairs.duration)} · ${m.repairs.tokens==null?'—':fmt(m.repairs.tokens)} Token</span></div>
        <small>失败至全量通过，含等待和同期任务</small></section>
      <section class="events"><div class="row"><h2>工具记录 <small>${m.calls.length}</small></h2><div class="tabs">${tab('all','全部',filter==='all')}${tab('fail','失败 '+m.errors,filter==='fail')}</div></div>
      ${visible.slice(0,limit).map(c=>`<div class="event"><time>${stamp(c.t)}</time><div class="flex grow">${svg(c.name==='pwsh'||c.name==='bash'?'term':'tools',15)}<b>${esc(c.name)}</b><span title="${esc(c.paths[0])}">${esc(c.paths[0]?.split(/[\\/]/).pop())}</span></div><time>${c.end!=null?Math.max(0,(c.end-c.t)/1000).toFixed(1)+'s':'—'}</time><span class="result ${c.state}">${status[c.state]}</span></div>`).join('')||`<p class="empty">${filter==='fail'?'未发现失败记录':'暂无工具调用'}</p>`}
      ${visible.length>limit?'<button class="more" data-act="more">查看更多</button>':''}</section>`
    if(tipIndex>=0) showTip(root.querySelectorAll('.zones i')[tipIndex])
    if(focus&&overlay.hidden)Array.from(body.querySelectorAll('button')).find(x=>x.dataset.act===focus)?.focus({preventScroll:true})
  }
  function showTip(i){
    if(!i)return
    const tip=$('.tip')
    tip.innerHTML=i.dataset.tip
    tip.style.display='block'
    tip.style.left=Math.max(0,Math.min(i.offsetLeft-70,i.parentNode.clientWidth-tip.offsetWidth))+'px'
  }
  body.onpointerover=e=>{if(e.target.dataset.tip)showTip(e.target)}
  body.onpointerout=e=>{if(e.target.dataset.tip)$('.tip').style.display='none'}
  overlay.onsubmit=e=>{
    e.preventDefault()
    limits=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,Number(v)]))
    try{localStorage.setItem(key,JSON.stringify(limits))}catch{}
    close();render()
  }
  overlay.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}}
  body.onclick=overlay.onclick=async e=>{
    const a=e.target.closest('button')?.dataset.act
    if(e.target===overlay||a==='close')return close()
    if(!a||busy)return
    if(a==='settings')return settings()
    if(a==='reset'){for(const k in defaults)$(`input[name="${k}"]`).value=defaults[k];return}
    if(a==='stop'){
      confirmTurn=m.turn
      return dialog(source.demo?'停止演示？':'停止当前任务？',`<p>${source.demo?'模拟事件将停止生成，之后可以重新演示。':'将向 dsh 发送取消请求。已经执行的文件修改不会撤销。'}</p><div class="row actions"><button data-act="close">返回</button><button class="red" data-act="confirm">确认停止</button></div>`)
    }
    if(a==='confirm'||a==='older'){
      busy=true
      try{
        if(a==='confirm'){
          const live=source.get()
          if(!live.running||live.turn!==confirmTurn||live.offline)return dialog('任务状态已变化','<p>未发送停止请求，请检查当前任务。</p>')
          await source.stop()
        }else await source.load()
        close()
      }catch{dialog('操作失败','<p>请检查会话状态后重试。</p>')}
      finally{busy=false}
    }
    if(a==='pause')frozen=!frozen
    if(a==='restart'){source.restart();filter='all';limit=8}
    if(a==='whole'||a==='recent')range=a==='whole'?0:300000
    if(['all','fail','inspect'].includes(a)){filter=a==='all'?'all':'fail';limit=8}
    if(a==='more')limit+=20
    render()
    if(a==='inspect')$('.events').scrollIntoView({behavior:'smooth',block:'nearest'})
  }
  render()
  const timer=setInterval(()=>{if(!frozen&&overlay.hidden&&host.clientWidth&&host.clientHeight&&!document.hidden&&!body.matches(':active')&&!source.idle?.())render()},1000)
  return ()=>{stopped=true;clearInterval(timer);root.replaceChildren()}
}
