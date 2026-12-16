function apply(ctx){
  ctx.effect(()=>{
    const identify=e=>e.detail?.add?.('radar')
    window.addEventListener('dsh-quality:discover',identify)
    return ()=>window.removeEventListener('dsh-quality:discover',identify)
  },'radar: quality')
  const React=require('react'),h=React.createElement
  const id='dsh-radar',kind='radar'
  function Logo({size=24}){
    return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'#4168ed',strokeWidth:1.8,strokeLinecap:'round'},
      h('circle',{cx:12,cy:12,r:10}),h('path',{d:'M17 12a5 5 0 1 1-5-5M12 12l7-7'}),h('circle',{cx:12,cy:12,r:1.2}))
  }
  function Body({sessionId}){
    const ref=React.useRef(null)
    React.useEffect(()=>{
      const binding=ctx.sessions.binding(sessionId)
      if(!binding){ref.current.textContent='会话尚未就绪，请重新打开 Radar';return}
      const {session,eventSource}=binding
      const list=ctx.sessions.list
      let previous
      const source={
        idle(){
          return previous && !previous.running && previous.win===eventSource.getSnapshot()
            && previous.info===session.getSnapshot() && previous.items===list.getSnapshot().byId
        },
        get(){
          const info=session.getSnapshot(),win=eventSource.getSnapshot(),items=list.getSnapshot().byId
          previous={info,win,items,running:info.running}
          const stats=analyse(win.entries,info.running)
          return {...stats,title:items[sessionId]?.title||'当前会话',partial:win.hasMore,
            turn:win.entries.findLast(e=>e.event.type==='turn/start')?.event.seq,
            agents:Object.values(items).filter(a=>a?.parentSessionId===sessionId&&a.running).length,
            offline:info.openState!=='open',canLoad:win.hasMore&&!info.loadingOlder}
        },
        load:()=>session.loadOlder(),
        async stop(){
          const result=await session.cancel()
          if(result?.ok===false||result?.error)throw Error('stop')
        }
      }
      return mount(ref.current,source)
    },[sessionId])
    return h('div',{ref,style:{width:'100%',height:'100%',minHeight:0,overflow:'hidden'}})
  }
  ctx.effect(()=>ctx.sidebarRightTabs.register({id,kind,title:()=> 'Radar',guide:[
    {id:'monitor',order:16,title:()=> 'Radar 运行监控',description:()=> '查看 Token、工具调用与异常提醒',icon:Logo}
  ]}),'radar: guide')
  ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register({name:'sidebar.right.pane.tab',key:id},Body)),'radar: panel')
}
return {apply,inject:['slots','sessions','sidebarRightTabs']}
