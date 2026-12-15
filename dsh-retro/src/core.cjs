const categories=[
 ['包管理',['pnpm','npm','yarn','bun','依赖','装包','安装包','包管理','lockfile']],
 ['测试验收',['测试','验收','pytest','test','jest','vitest','回归','覆盖率']],
 ['版本管理',['git','提交','commit','分支','合并','推送']],
 ['代码规范',['格式化','缩进','命名','eslint','prettier','编码规范','typescript']],
 ['运行环境',['环境变量','虚拟环境','conda','docker','端口','venv','python']],
 ['界面设计',['界面','布局','配色','样式','移动端','UI','字体']],
 ['文档表达',['文档','中文','英文','注释','Markdown','README','报告']]
]
const marker='【Retro 项目经验】'
const sensitive=s=>/(?:sk-|ghp_|github_pat_|AKIA)[\w-]{8,}|(?:api[-_ ]?key|secret|password|token|passwd|密码|密钥|令牌|cookie|authorization)\s*(?:[:=：]|是|为|\s)\s*\S+|bearer\s+\S+|BEGIN [A-Z ]*PRIVATE KEY|:\/\/[^\s/]+:[^\s/]+@/i.test(s)
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
function projectKey(cwd){
  if(typeof cwd!=='string'||!cwd.trim())return ''
  const win=/^[a-z]:[\\/]|^\\\\/i.test(cwd)
  if(!win&&!cwd.startsWith('/'))return ''
  let id=win?cwd.replaceAll('\\','/').replace(/^([a-z]):/i,(_,d)=>d.toUpperCase()+':'):cwd
  return 'dsh-retro:v1:'+(id.replace(/\/+$/,'')||'/')
}
function contains(text,tag){
  const t=normalize(tag)
  if(!t)return false
  return /^[a-z0-9_]+$/.test(t)?new RegExp('(?:^|[^a-z0-9_])'+t+'(?=$|[^a-z0-9_])','i').test(text):normalize(text).includes(t)
}
function keywords(s){return [...new Set(s.split(/[,，、\n]+/).map(t=>t.trim()).filter(Boolean))]}
function related(r,draft){
  return r.enabled&&!!draft.trim()&&!draft.includes(r.text)&&(r.always||r.tags.some(k=>contains(draft,k)))
}
function classify(text){
  const match=categories.find(([_,tags])=>tags.some(t=>contains(text,t)))
  return match?{kind:match[0],tags:match[1].slice()}:{kind:'通用约定',tags:[]}
}
function checksum(s){
  let h=2166136261
  for(const c of s)h=Math.imul(h^c.codePointAt(0),16777619)
  return (h>>>0).toString(36)
}
function candidates(entries){
  const items=new Map(),pending=new Map(),failed=new Map()
  let skipped=0
  function add(text,seq,source,custom){
    const norm=normalize(text)
    if(!norm||norm.length<4)return
    if(text.length>320||sensitive(text)){skipped++;return}
    const id=checksum(norm)
    const count=(items.get(id)?.count||0)+1
    items.set(id,{id,text,seq,source,count,...(custom||classify(text))})
  }
  for(const item of entries){
    if(item.type!=='event')continue
    const {type,seq,data:d}=item.event
    if(!d)continue
    if(type==='user/message'&&d.source?.kind==='user'){
      const text=(d.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
      if(text.startsWith(marker))continue
      for(let line of text.replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g,'').split(/[\n。；！？]/)){
        line=line.trim()
        if(!line||line.includes(marker)||/^(?:>|#|https?:|\/)/.test(line))continue
        if(!/(?:不要|别再|不应该|不允许|不能再|请改用|改成|应该用|必须|记住|以后|下次|每次|一律|禁止|请始终|我说过|说过很多次|统一使用|只能用|而不是|不要再|请用|\bnever\b|\balways\b|\binstead of\b|\bdon't\b)/i.test(line))continue
        add(line,seq,'用户纠正')
      }
    }
    if(type==='tool/call'&&['pwsh','bash'].includes(d.name)){
      let a=d.arguments
      if(typeof a==='string')try{a=JSON.parse(a)}catch{continue}
      const command=a?.command?.trim?.()
      if(!command||command.length>120||sensitive(command)||/[;&|\r\n<>]/.test(command))continue
      if(!/^(?:(npm|pnpm|yarn|bun) (?:run )?(test|build|lint|typecheck)|pytest|node --test|cargo test|go test|dotnet test|mvn test)(?:\s|$)/i.test(command))continue
      pending.set(d.callId,{command,name:d.name})
    }
    if(type==='tool/result'){
      const key=d.message?.source?.callId,c=pending.get(key)
      pending.delete(key)
      if(!c)continue
      const body=(d.message.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
      const code=d.exitCode??d.meta?.exitCode??body.match(/\[exit code:\s*(-?\d+)\]/i)?.[1]
      const id=c.name+' '+c.command
      if(d.message.isError||d.error!=null||code!=null&&Number(code)!==0||/\b[1-9]\d* failed|(?:#|ℹ) fail [1-9]|\[timed out|^FAIL\b/im.test(body)){
        failed.set(id,seq)
      }else if(failed.has(id)&&!/\[still running|background job|\[sandbox:|no tests|killed by signal/i.test(body)&&/(?:\b[1-9]\d* passed\b|(?:#|ℹ) pass [1-9]|built in |BUILD SUCCESS|^ok\s+|^test result: ok\.)/im.test(body)){
        add('交付前运行 '+c.command+'，检查最终结果，失败时修复后重新验证。',seq,'重试成功 · #'+failed.get(id)+' → #'+seq,{kind:'验证流程',tags:['测试','验证','构建','交付','验收']})
        failed.delete(id)
      }
    }
  }
  return {items:[...items.values()].sort((a,b)=>b.seq-a.seq),skipped}
}
function outstanding(suggestions,book){
  return suggestions.filter(c=>!book.hidden.includes(c.id)&&!book.rules.some(r=>r.origin===c.id||normalize(c.text)===normalize(r.text)))
}
function quote(rules){
  return marker+'\n'+rules.map(r=>'- '+r.text).join('\n')
}
function overlap(rule,others){
  return others.filter(r=>r.enabled&&rule.enabled&&r.id!==rule.id&&(r.always&&rule.always||r.tags.some(t=>rule.tags.some(k=>normalize(k)===normalize(t)))))
}
if(typeof module!=='undefined')module.exports={sensitive,normalize,projectKey,keywords,related,classify,candidates,outstanding,quote,overlap,marker}
