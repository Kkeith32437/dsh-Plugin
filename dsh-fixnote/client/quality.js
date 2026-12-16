function installQuality(ctx,R,show){
  const h=R.createElement
  function Logo({size=24}){
    return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'#4168ed',strokeWidth:1.8,strokeLinejoin:'round',strokeLinecap:'round'},h('path',{d:'M12 2 3 6v6q1 6 9 10 8-4 9-10V6ZM8 12l3 3 5-6'}))
  }
  function Body({sessionId}){
    const ref=R.useRef(null)
    R.useEffect(()=>{
      const b=ctx.sessions.binding(sessionId)
      if(!b){ref.current.textContent='会话未加载，请稍后再打开 Quality';return}
      const root=ref.current.shadowRoot||ref.current.attachShadow({mode:'open'})
      root.innerHTML='<style>'+qualityCSS+'</style><div class="desk"><header><strong>Quality</strong><button data-q="refresh">刷新</button></header><main>正在读取记录…</main><output role="status"></output></div>'
      const main=root.querySelector('main'),feedback=root.querySelector('output')
      let active=true,version=0,selected,current,saved,timer,toast,busy=false
      const valid=()=>active&&ctx.sessions.binding(sessionId)===b
      const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
      const notify=s=>{feedback.textContent=s;clearTimeout(toast);toast=setTimeout(()=>feedback.textContent='',4200)}
      async function request(path){
        if(!valid())throw Error('会话已切换')
        const response=await fetch('api/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sessionId})})
        if(!response.ok)throw Error('插件服务未就绪')
        const data=await response.json()
        if(!data.ok)throw Error(data.error||'获取失败')
        return data.value
      }
      const plugins=[['radar','Radar','用量与耗时'],['retro','Retro','项目经验']]
      const time=t=>new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})
      function receiptBody(text){
        return text.split('\n').filter(Boolean).map(line=>{
          if(line.startsWith('## '))return '<h2>'+esc(line.slice(3))+'</h2>'
          if(line.startsWith('- ')){
            const [range,result,command,exit]=line.slice(2).split(' · ')
            const tone=result==='通过'?'pass':result==='失败'?'fail':'review'
            return '<div class="run"><div class="line"><b>'+esc(range)+'</b><b class="'+tone+'">'+esc(result)+'</b></div><code>'+esc(command?.replaceAll('\x60',''))+'</code> <small>'+esc(exit)+'</small></div>'
          }
          const field=line.match(/^\*\*(.+?)\*\*\s*(.*)$/)
          if(field)return '<div class="run"><small>'+esc(field[1])+'</small><p>'+esc(field[2].replaceAll('\x60',''))+'</p></div>'
          return '<p>'+esc(line)+'</p>'
        }).join('')
      }
      async function render(){
        const v=++version
        const ready=new Set()
        window.dispatchEvent(new CustomEvent('dsh-quality:discover',{detail:ready}))
        try{
          const {rows,receipt}=await request('dsh-fixnote/records')
          if(!valid()||v!==version)return
          saved=receipt
          current=rows.find(r=>r.id===selected)??rows[0]
          const r=current,ok=r?.status==='全量通过'
          let markup=`<div class="tools">${plugins.map(([k,n,t])=>`<button data-q="${k}" ${ready.has(k)?'':'disabled'}><i></i><b>${n}</b><small>${ready.has(k)?t:'未连接'}</small></button>`).join('')}</div>
            <div class="line"><h2>Fixnote <span>${saved?'最近保存':rows.length}</span></h2><button data-q="view">${r?'填写说明 / 导出':'命令帮助'}</button></div>`
          if(!r&&saved){
            markup+=`<section class="receipt"><small>会话历史 · ${time(saved.time)}</small>${receiptBody(saved.text)}</section>
              <div class="line"><button data-q="copy">复制 Markdown</button>
              <button class="primary" data-q="rule" ${saved.reason&&ready.has('retro')?'':'disabled'}>存为 Retro 经验</button></div>`
          }else if(!r)markup+=`<section><b>还没有复测记录</b><p>让智能体在项目目录前台运行 npm test、pytest 或 mvn test。失败后用同一命令复测，记录会在这里更新。</p></section>`
          if(r){
            markup+=`<select aria-label="选择修正记录">${rows.map(x=>`<option value="${x.id}" ${x.id===r.id?'selected':''}>#${x.id}　${esc(x.directory)} · ${esc(x.suite)} · ${x.status}</option>`).join('')}</select>
            <section><div class="line"><b class="${ok?'pass':'review'}">${r.status}</b><small>${r.runs.length+r.hidden} 次运行</small></div>
            ${r.runs.map((run,i)=>`${i===1&&r.hidden?'<small>中间省略 '+r.hidden+' 次运行</small>':''}<div class="run"><div class="line"><code>${esc(run.command)}</code><b class="${run.outcome}">${run.total!=null?run.passed+'/'+run.total:run.exit!=null?'退出 '+run.exit:'—'}</b></div><small>${time(run.time)} · ${({full:'全量',partial:'局部',unknown:'范围未知'})[run.scope]} · ${esc(run.reason||({pass:'通过',fail:'失败'})[run.outcome])}</small></div>`).join('')}
            ${r.files.length?'<p>改动 · '+r.files.map(esc).join('、')+'</p>':''}${r.changed?'<p class="review">测试文件有改动，请核对断言与覆盖范围。</p>':''}</section>
            <div class="line"><h2>修正依据</h2><button class="primary" data-q="rule" ${r.reason&&ready.has('retro')?'':'disabled'}>存为 Retro 经验</button></div>
            <p>${esc(r.reason||'先填写说明，再将核对过的依据保存到当前项目。')}</p>`
          }
          main.innerHTML=markup+'<footer>'+(saved?'这是上次保存的记录，重新测试后会显示本次结果。':'保存修正说明后，下次打开会话可查看最近一份记录。')+'</footer>'
        }catch(err){if(valid()&&v===version)main.textContent='加载失败 · '+err.message}
      }
      const schedule=()=>{clearTimeout(timer);timer=setTimeout(render,240)}
      const onChange=e=>{if(e.target.matches('select')){selected=Number(e.target.value);render()}}
      async function onClick(e){
        const key=e.target.closest('button')?.dataset.q
        if(!key||!valid()||busy)return
        busy=true
        const r=current||saved
        try{
          if(key==='refresh'){selected=undefined;await render()}
          else if(key==='copy'&&saved){
            await navigator.clipboard.writeText(saved.text)
            notify('已复制 Markdown')
          }else if(key==='view'){
            const res=await ctx.remote.commands.execute(sessionId,'/fixnote '+(current?.id||'help'),[])
            const reply=res.value?.result
            if(!reply?.text)throw Error('请在对话框输入 /fixnote')
            if(valid())show({session:sessionId,text:reply.text})
          }else if(key==='rule'&&r?.reason){
            window.dispatchEvent(new CustomEvent('dsh-quality:rule',{detail:{sessionId,id:r.id,text:r.reason,done:notify}}))
          }else if(plugins.some(([id])=>id===key))ctx.sidebarRight.openTab(key)
        }catch(err){notify(err.message)}finally{busy=false}
      }
      root.addEventListener('click',onClick);root.addEventListener('change',onChange)
      window.addEventListener('fixnote:changed',schedule)
      const stop=b.eventSource.subscribe(()=>{
        const c=b.eventSource.getSnapshot().change
        if(c?.kind!=='append'||c.entries.some(e=>e.type==='event'&&['tool/result','tool/ptc-dispatch','turn/end'].includes(e.event.type)))schedule()
      })
      let running=b.session.getSnapshot().running
      const off=b.session.subscribe(()=>{
        const next=b.session.getSnapshot().running
        if(running!==next){running=next;schedule()}
      })
      render()
      return ()=>{active=false;stop();off();clearTimeout(timer);clearTimeout(toast);root.removeEventListener('click',onClick);root.removeEventListener('change',onChange);window.removeEventListener('fixnote:changed',schedule);root.replaceChildren()}
    },[sessionId])
    return h('div',{ref,style:{width:'100%',height:'100%',minHeight:0}})
  }
  ctx.effect(()=>ctx.sidebarRightTabs.register({id:'dsh-fixnote',kind:'quality',title:()=> 'Quality',guide:[
    {id:'quality',order:16,title:()=> 'Quality 质量中心',description:()=> '复测记录、运行开销与项目经验',icon:Logo}
  ]}),'fixnote: guide')
  ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:'dsh-fixnote'},Body)),'fixnote: quality')
}
