const test=require('node:test'),assert=require('node:assert/strict')
const {projectKey,related,keywords,quote,candidates,outstanding,overlap,sensitive}=require('./core.cjs')
const ev=(type,data,seq=1)=>({type:'event',event:{type,data,seq}})
const user=(text,kind='user')=>ev('user/message',{source:{kind},content:[{type:'text',text}]})
const call=(id,command)=>ev('tool/call',{name:'pwsh',callId:id,arguments:JSON.stringify({command})},id)
const end=(id,text)=>ev('tool/result',{message:{source:{callId:id},content:[{type:'text',text}]}},id+1)
const rule={id:'a',enabled:true,text:'安装依赖统一使用 pnpm',tags:['依赖','pnpm']}
test('工作区隔离，无法识别目录时不回退到公共空间',()=>{
 assert.equal(projectKey('c:\\Users\\demo\\'),projectKey('C:/Users/demo'))
 assert.notEqual(projectKey('/a/demo'),projectKey('/b/demo'))
 assert.equal(projectKey(undefined),'');assert.equal(projectKey('relative'),'')
})
test('只考虑真实用户纠正',()=>{
 const items=candidates([user('不要使用 npm','runtime-context'),user('不要使用 npm','agent-message'),user('请查看文件'),user('> 不要使用 npm'),user('【Retro 项目经验】\n- 每次都要测试'),user('以后统一使用 pnpm')]).items
 assert.equal(items.length,1);assert.equal(items[0].kind,'包管理')
})
test('去重、忽略和保存后排除',()=>{
 const items=candidates([user('以后使用 pnpm。以后使用 pnpm。')]).items
 assert.equal(items[0].count,2)
 assert.equal(outstanding(items,{hidden:[items[0].id],rules:[]}).length,0)
 assert.equal(outstanding(items,{hidden:[],rules:[{...rule,origin:items[0].id}]}).length,0)
})
test('跳过疑似密钥和代码块',()=>{
 assert(sensitive('token=abc123'))
 assert.equal(candidates([user('以后请用 API_KEY=abcdef'),user('```\n不要修改任何代码\n```')]).items.length,0)
})
test('重试成功必须来自相同命令且有结果',()=>{
 const fail=[call(1,'npm test'),end(1,'1 failed\n[exit code: 1]')]
 assert.equal(candidates([...fail,call(3,'pytest'),end(3,'2 passed')]).items.length,0)
 assert.equal(candidates([...fail,call(3,'npm test'),end(3,'no tests found')]).items.length,0)
 assert.equal(candidates([...fail,call(3,'npm test'),end(3,'2 passed')]).items.length,1)
})
test('英文匹配有单词边界，中文按子串，已插入不重复推荐',()=>{
 assert(related(rule,'请安装依赖'))
 assert(related(rule,'PNPM install'))
 assert(!related({...rule,tags:['npm']},'pnpm install'))
 assert(!related(rule,quote([rule])))
 assert(!related({...rule,enabled:false},'依赖'))
 assert(!related({...rule,always:true},' '))
})
test('重叠关键词提醒，编辑自身不报警',()=>{
 assert.deepEqual(keywords('依赖，依赖、 npm'),['依赖','npm'])
 assert.equal(overlap(rule,[rule]).length,0)
 assert.equal(overlap({...rule,id:'b'},[rule]).length,1)
})
