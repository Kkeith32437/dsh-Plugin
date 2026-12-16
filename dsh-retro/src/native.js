function apply(ctx){
  ctx.effect(()=>{
    const identify=e=>e.detail?.add?.('retro')
    window.addEventListener('dsh-quality:discover',identify)
    return ()=>window.removeEventListener('dsh-quality:discover',identify)
  },'retro: quality')
  const R=require('react'),h=R.createElement,id='dsh-retro'
  ctx.effect(()=>{
    function save(e){
      const {sessionId,text,id,done}=e.detail||{}
      if(typeof done!=='function'||typeof text!=='string'||!Number.isSafeInteger(id))return
      try{
        const key=projectKey(ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd)
        if(!key||!ctx.sessions.binding(sessionId))return done('项目目录未就绪')
        if(sensitive(text)||!text.trim()||text.length>360)return done('请先移除凭证，并将依据控制在 360 字内')
        const book=readBook(key)
        if(book.rules.some(r=>normalize(r.text)===normalize(text)))return done('这条经验已保存')
        const rule={id:crypto.randomUUID(),origin:'Fixnote #'+id,text:text.trim(),kind:'测试验收',tags:['测试','复测','修复','test','pytest','vitest','junit'],enabled:true,used:0}
        localStorage.setItem(key,JSON.stringify({...book,rules:[rule,...book.rules]}))
        window.dispatchEvent(new Event('retro:changed'))
        done('已保存到 Retro 项目经验')
      }catch{done('经验库不可用，原内容已保留')}
    }
    window.addEventListener('dsh-quality:rule',save)
    return ()=>window.removeEventListener('dsh-quality:rule',save)
  },'retro: reviewed fixnote')
  function Logo({size=24}){
    return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'#4168ed',strokeWidth:1.8,strokeLinejoin:'round',strokeLinecap:'round'},h('path',{d:paths.logo}))
  }
  function forSession(sessionId){
    const b=ctx.sessions.binding(sessionId)
    if(!b)return
    const input=ctx.conversation.input.for(b.ctx)
    const list=ctx.sessions.list
    const cwd=()=>list.getSnapshot().byId[sessionId]?.cwd
    return {
      cwd,draft:()=>input.state.getSnapshot().draft,
      events:()=>b.eventSource.getSnapshot(),
      load:()=>b.session.loadOlder(),
      insert(text){
        if(ctx.sessions.binding(sessionId)!==b)return false
        return input.insertQuote(text)
      },
      watch(fn,withEvents=true){
        const subs=[input.state.subscribe(fn),list.subscribe(fn)]
        if(withEvents)subs.push(b.eventSource.subscribe(()=>{
          const c=b.eventSource.getSnapshot().change
          if(c?.kind!=='append'||c.entries.some(e=>e.type==='event'))fn()
        }))
        window.addEventListener('storage',fn)
        window.addEventListener('retro:changed',fn)
        return ()=>{subs.forEach(f=>f());window.removeEventListener('storage',fn);window.removeEventListener('retro:changed',fn)}
      }
    }
  }
  function Indicator({sessionId}){
    const [count,setCount]=R.useState(0)
    R.useEffect(()=>{
      let s
      try{s=forSession(sessionId)}catch{return}
      if(!s)return
      let t
      const compute=()=>{
        try{
          const k=projectKey(s.cwd()),text=s.draft()
          setCount(k?readBook(k).rules.filter(r=>related(r,text)).length:0)
        }catch{setCount(0)}
      }
      compute()
      const stop=s.watch(()=>{clearTimeout(t);t=setTimeout(compute,120)},false)
      return ()=>{clearTimeout(t);stop()}
    },[sessionId])
    if(!count)return null
    return h('button',{type:'button',title:'查看匹配的项目经验','aria-label':'Retro 匹配 '+count+' 条经验',
      style:{display:'inline-flex',alignItems:'center',gap:3,color:'#4168ed',background:'#4168ed14',border:'none',padding:'4px 7px',borderRadius:9,fontSize:12,cursor:'pointer'},
      onClick:()=>ctx.sidebarRight.openTab('retro')},h(Logo,{size:16}),count)
  }
  function Body({sessionId}){
    const ref=R.useRef(null)
    R.useEffect(()=>{
      const source=forSession(sessionId)
      if(!source){ref.current.textContent='会话未就绪，请稍后重新打开 Retro';return}
      return mount(ref.current,source)
    },[sessionId])
    return h('div',{ref,style:{height:'100%',width:'100%',minHeight:0,overflow:'hidden'}})
  }
  ctx.effect(()=>ctx.sidebarRightTabs.register({id,kind:'retro',title:()=> 'Retro',guide:[
    {id:'review',order:18,title:()=> 'Retro 经验复盘',description:()=> '保存项目约定，输入时匹配经验',icon:Logo}
  ]}),'retro: guide')
  ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:id},Body)),'retro: panel')
  ctx.effect(()=>ctx.slots.inject('conversation.input.right',()=>ctx.slots.register({name:'conversation.input.right',id,order:50},Indicator)),'retro: reminder')
}
return {apply,inject:['slots','sessions','sidebarRight','sidebarRightTabs','conversation']}
