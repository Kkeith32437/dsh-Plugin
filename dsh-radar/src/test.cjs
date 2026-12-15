const {test}=require('node:test')
const assert=require('node:assert/strict')
const {analyse,warnings}=require('./core.cjs')
const entry=(type,time,data={})=>({type:'event',event:{type,time,data}})
const call=(callId,name='edit',path='a.txt')=>entry('tool/call',callId*10,{callId,name,arguments:JSON.stringify({file_path:path})})
const result=(callId,isError=false)=>entry('tool/result',callId*10+5,{message:{source:{callId},isError}})
test('counts settled input, caches and output exactly once',()=>{
  const usage={inputTokens:3,cacheReadTokens:5,cacheWriteTokens:7,outputTokens:11,totalTokens:26}
  const e=entry('assistant/message',100,{usage})
  const m=analyse([{...e,type:'transient'},e],false)
  assert.deepEqual([m.input,m.output,m.points.length],[15,11,1])
})
test('only successful, distinct file writes count',()=>{
  const m=analyse([call(1),result(1),call(2),result(2),call(3,'write','b'),result(3,true),call(4,'read','c'),result(4)],false)
  assert.deepEqual([m.calls.length,m.files,m.errors],[4,1,1])
})
test('tracks consecutive errors separately from historical peaks',()=>{
  const entries=[1,2,3].flatMap(i=>[call(i),result(i,true)])
  const m=analyse([...entries,call(4),result(4)],false)
  assert.deepEqual([m.streak,m.peak],[0,3])
  assert.deepEqual(warnings(m,{tokens:10,minutes:1,fail:3}).map(a=>a.id),['fail'])
})
test('sums running turns without counting idle gaps, latest todo wins',()=>{
  const m=analyse([entry('turn/start',0),entry('todo/write',2,{todos:[{}]}),entry('turn/end',3000),entry('turn/start',100000),entry('todo/write',100010,{todos:[]})],true,101000)
  assert.equal(m.duration,4000);assert.deepEqual(m.todos,[])
})
test('matches nested dispatches, patch files and pending calls',()=>{
  const inner={name:'apply_patch',rootCallId:'r',subCallId:0,arguments:{input:'*** Add File: one\n*** Update File: two'}}
  const m=analyse([entry('tool/ptc-dispatch-start',1,inner),entry('tool/ptc-dispatch',2,inner),call(3)],true,40)
  assert.equal(m.files,2);assert.deepEqual(m.calls.map(c=>c.state),['ok','wait'])
})
test('budget and time alerts include exact threshold',()=>{
  const m=analyse([entry('turn/start',0),entry('assistant/message',1,{usage:{inputTokens:10}})],true,60000)
  assert.deepEqual(warnings(m,{tokens:10,minutes:1,fail:3}).map(a=>a.id),['tokens','time'])
})
