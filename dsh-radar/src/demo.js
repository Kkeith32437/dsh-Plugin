function demo(){
  let base,events,step,stopped
  const files=['UserTable.tsx','useUsers.ts','SearchBar.tsx','users.ts','api.ts','types.ts','pagination.ts','users.test.ts']
  function add(type,t,data){events.push({type:'event',event:{type,time:t,data}})}
  function append(k,t){
    const fail=k>=34&&k<=36||k>36&&k%20>=17
    const name=fail?'pwsh':['read','edit','write','read','pwsh'][k%5]
    const p=files[k%8]
    add('assistant/message',t-2800,{usage:{inputTokens:Math.round(540+Math.cos(k*.8)*390+(k*181%730)),outputTokens:Math.round(90+Math.sin(k)*60+(k*47%200))}})
    add('tool/call',t-1200-k%4*500,{name,callId:k,arguments:JSON.stringify(name==='pwsh'?{}:{file_path:'src/users/'+p})})
    add('tool/result',t,{message:{source:{callId:k},isError:fail}})
  }
  function restart(){
    events=[];step=0;stopped=0;base=Date.now()
    add('turn/start',base-756000,{})
    add('todo/write',base-755000,{todos:Array.from({length:10},(_,i)=>({status:i<7?'completed':i===7?'in_progress':'pending',content:i===7?'验证用户列表的搜索与分页功能':'开发页面'}))})
    for(let k=0;k<37;k++)append(k,base-(36-k)*20000)
  }
  restart()
  return {demo:true,restart,stop(){stopped=Date.now();add('turn/end',stopped,{})},
    get(){
      const now=stopped||Date.now()
      while(!stopped&&step<Math.floor((now-base)/7000))append(37+step,base+(++step)*7000)
      return {...analyse(events,!stopped,now),title:'重构用户管理模块',agents:stopped?0:2,stopped}
    }}
}
mount(document.querySelector('main'),demo())
