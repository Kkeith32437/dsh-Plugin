const entries=[]
const user=text=>entries.push({type:'event',event:{type:'user/message',seq:10+entries.length*8,data:{source:{kind:'user'},content:[{type:'text',text}]}}})
user('以后每次提交前，先跑一遍单元测试')
user('不要直接推送到主分支，请先新建功能分支')
user('这个项目统一使用 pnpm，不要再用 npm 安装依赖')
const demo={rules:[
 {id:'1',kind:'包管理',text:'添加依赖前先检查根目录的 pnpm-lock.yaml。',tags:['pnpm','依赖','安装'],enabled:true,used:4},
 {id:'2',kind:'代码规范',text:'修改 TypeScript 后执行 pnpm typecheck。',tags:['TypeScript','类型检查'],enabled:true,used:2},
 {id:'3',kind:'文档表达',text:'对外的使用说明提供中文示例。',tags:['文档','说明'],enabled:false,used:1}
],hidden:[]}
let draft='帮我安装图表依赖，更新用户列表。'
mount(document.querySelector('#app'),{
 demo,cwd:()=>'/projects/console-web',draft:()=>draft,events:()=>({entries}),
 insert(text){draft+='\n'+text;return true},
 change(text){draft=text}
})
