import test from 'node:test'
import assert from 'node:assert/strict'
import {lastReceipt} from '../dsh-fixnote/dist/History.js'
const run=(id,name='fixnote')=>({type:'command/run',data:{commandId:id,name}})
const done=(id,kind='success')=>({type:'command/done',time:33,data:{commandId:id,kind,text:'## 修正记录 #1 · 全量通过\n\n- 全量 3/3 · 通过\n\n**检查与修正依据**  保留三笔订单\n\n\x60/fixnote note 1'}})
const history=(...events)=>lastReceipt({seq:events.length,eventAt:i=>events[i]})
test('reopens the saved receipt without executing a command',()=>{
 const r=history(run('a'),done('a'),run('b'),done('b','error'))
 assert.equal(r.reason,'保留三笔订单')
 assert.equal(r.id,1)
 assert.doesNotMatch(r.text,/fixnote note/)
})
test('ignores unrelated messages, foreign commands and missing pairs',()=>{
 assert.equal(history(run('x','other'),done('x'),run('a'),done('b')),undefined)
 assert.equal(history(run('x'),{...done('x'),type:'assistant/message'}),undefined)
})
