const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const paths={
 logo:'M3 4v6h6M3 10a9 9 0 1 1 3 9M12 7v6l4 2',folder:'M3 6h7l2 2h9v12H3ZM3 6V4h7l2 2',add:'M5 12h14M12 5v14',
 ok:'M5 12l5 5L20 7',close:'M6 6l12 12M18 6 6 18',edit:'M15 5l4 4M4 20l1-5L17 3l4 4Z',send:'M5 5h14v10H9l-4 4ZM8 9h8M8 12h5',
 star:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'
}
const icon=(k,n=16)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`
const btn=(a,t,i,c='',disabled=false)=>`<button type="button" data-act="${a}" class="${c}" title="${esc(t)}" aria-label="${esc(t)}" ${disabled?'disabled':''}>${i?icon(i):''}<span>${esc(t)}</span></button>`
const empty=()=>({rules:[],hidden:[]})
function readBook(key){
  if(!key)return empty()
  const saved=JSON.parse(localStorage.getItem(key))
  if(!saved)return empty()
  if(!Array.isArray(saved.rules)||!Array.isArray(saved.hidden)||saved.rules.some(r=>typeof r.text!=='string'||!Array.isArray(r.tags)||typeof r.id!=='string'))throw Error('storage')
  return saved
}
function mount(host,source){
  const root=host.shadowRoot||host.attachShadow({mode:'open'})
  root.innerHTML=`<style>${css}</style><div class="wrap"><main></main><footer></footer></div><div class="back" hidden></div><div role="status" hidden></div>`
  const $=s=>root.querySelector(s),body=$('main'),back=$('.back'),toast=$('[role=status]')
  let key,book,all,queue,matched,tab='new',query='',proposal,editing,seen,alive=true,timer,delay,currentDraft='',auto=true
  const current=()=>projectKey(source.cwd())
  const get=()=>source.demo||readBook(key)
  function notify(text){
    toast.textContent=text;toast.hidden=false;clearTimeout(timer)
    timer=setTimeout(()=>toast.hidden=true,2700)
  }
  function close(){back.hidden=true;back.innerHTML=''}
  function commit(next){
    try{
      if(!key||current()!==key||JSON.stringify(get())!==seen){close();render();notify('项目或经验库已变化，请重新操作');return false}
      if(source.demo)Object.assign(source.demo,next)
      else localStorage.setItem(key,JSON.stringify(next))
      window.dispatchEvent(new Event('retro:changed'))
      return true
    }catch{notify('无法写入本地存储，未保存');return false}
  }
  function modal(t,html,action){
    back.innerHTML=`<form role="dialog" aria-label="${t}" aria-modal="true" data-form="${action}"><div class="between"><h2>${t}</h2>${btn('close','关闭','close','icon')}</div><div class="inner">${html}</div></form>`
    back.hidden=false
    $('form button').focus()
  }
  const tags=c=>`<div class="chips">${c.always?'<em>项目内始终提醒</em>':c.tags.slice(0,4).map(t=>`<em>${esc(t)}</em>`).join('')+(c.tags.length>4?`<small>+${c.tags.length-4}</small>`:'')||'<small>尚未设置触发词</small>'}</div>`
  function card(c,suggested){
    const id=esc(c.id),hit=!suggested&&matched.includes(c),inserted=!suggested&&currentDraft.includes(c.text)
    return `<article class="card ${hit?'hit':''}">
      <div class="between"><div class="line"><b class="badge">${esc(c.kind)}</b>${hit?'<b class="mark">已匹配</b>':''}</div>
      ${suggested?`<small>${esc(c.source)}${c.source==='用户纠正'?' · #'+c.seq:''}${c.count>1?' ×'+c.count:''}</small>`:btn('toggle:'+id,c.enabled?'已启用':'已停用',null,'switch '+(c.enabled?'on':''))}</div>
      <h3>${esc(c.text)}</h3>${tags(c)}
      <div class="between controls">${suggested?btn('ignore:'+id,'忽略',null,'quiet neutral')+btn('save:'+id,'审核并保存','ok','primary'):`<div class="line">${btn('edit:'+id,'编辑','edit','icon')+btn('delete:'+id,'删除','trash','icon')}<small>引用 ${c.used||0} 次</small></div>${btn('insert:'+id,inserted?'已引用':'插入草稿','send','',inserted||!c.enabled)}`}</div></article>`
  }
  function drawList(){
    const items=tab==='new'?queue:tab==='match'?matched:book.rules.filter(r=>normalize([r.text,r.kind,...r.tags].join(' ')).includes(normalize(query)))
    $('.list').innerHTML=items.map(c=>card(c,tab==='new')).join('')||`<section class="empty">${icon(tab==='match'?'star':'logo',26)}<h3>${tab==='new'?'暂无待审核经验':tab==='match'?'当前草稿没有匹配项':'暂无符合条件的经验'}</h3><p>${tab==='new'?'会话中出现纠正或相同命令重试成功后，这里会给出建议。':tab==='match'?'在对话框输入任务，或从经验库选择一条记录。':'可以手动添加一条项目约定。'}</p>${btn(tab==='match'?'tab:all':'add',tab==='match'?'查看经验库':'新增经验','add','quiet')}</section>`
  }
  function render(){
    if(!alive||!back.hidden)return
    const previous=key
    key=current()
    if(key!==previous){query='';tab='new';auto=true}
    const oldSearch=root.activeElement?.name==='search',cursor=oldSearch?root.activeElement.selectionStart:0
    const title=`<header><div class="line"><i class="logo">${icon('logo',23)}</i><strong>Retro</strong><span class="subtitle">经验复盘</span></div><div class="line">${source.demo?'<small>模拟数据</small>':''}${key?btn('add','新增经验','add','primary'):''}</div></header>`
    $('footer').innerHTML=''
    if(!key){body.innerHTML=title+'<section class="empty">请先选择工作区并打开会话。未识别项目路径时，Retro 不会跨项目读取或保存经验。</section>';return}
    try{book=get();seen=JSON.stringify(book)}
    catch{body.innerHTML='<section class="empty">经验库暂时无法读取，未覆盖已有内容。请检查本地存储。</section>';return}
    const win=source.events(),batch=candidates(win.entries)
    all=batch.items;queue=outstanding(all,book);currentDraft=source.draft()
    matched=book.rules.filter(r=>related(r,currentDraft))
    if(auto){tab=matched.length&&!source.demo?'match':queue.length?'new':book.rules.length?'all':'new';auto=false}
    const cwd=source.cwd(),project=cwd.split(/[\\/]/).filter(Boolean).at(-1)||cwd
    const nav=(k,t,n)=>`<button data-act="tab:${k}" aria-pressed="${tab===k}">${t} <b>${n}</b></button>`
    body.innerHTML=title+`<section class="summary">
      <div class="between"><h1 class="line" title="${esc(cwd)}">${icon('folder',19)}<span>${esc(project)}</span></h1><small>当前项目 · 本机保存</small></div>
      <div class="metrics">${[['待审核',queue.length],['已启用',book.rules.filter(r=>r.enabled).length],['累计引用',book.rules.reduce((n,r)=>n+(r.used||0),0)]].map(([t,n])=>`<div><strong>${n}</strong><small>${t}</small></div>`).join('')}</div>
      </section>
      ${source.demo?`<label class="mock">模拟对话输入框<textarea name="mock">${esc(currentDraft)}</textarea></label>`:''}
      ${matched.length?`<div class="suggestion">${icon('star',18)}<div class="grow"><b>草稿匹配 ${matched.length} 条经验</b><p>${esc(matched[0].text)}</p></div>${btn('tab:match','查看',null,'quiet')}</div>`:''}
      <nav>${nav('new','待审核',queue.length)}${nav('all','经验库',book.rules.length)}${nav('match','当前匹配',matched.length)}</nav>
      ${tab==='all'?`<label class="search">${icon('search')}<input name="search" value="${esc(query)}" placeholder="搜索内容、分类或触发词"></label>`:''}
      ${tab==='new'&&win.hasMore?btn('older','加载更早记录',null,'quiet'):''}
      ${tab==='new'&&batch.skipped?'<p>已跳过过长或疑似包含敏感信息的候选。</p>':''}
      <div class="list"></div>`
    drawList()
    $('footer').innerHTML=`<small>仅插入草稿，不自动发送</small>${tab==='match'&&matched.length?btn('insertAll','全部插入','send','primary'):tab==='new'&&book.hidden.length?btn('restore','恢复忽略项',null,'quiet'):btn('export','导出经验','export','',!book.rules.length)}`
    if(oldSearch&&$('[name=search]')){$('[name=search]').focus();$('[name=search]').setSelectionRange(cursor,cursor)}
  }
  function edit(c,existing){
    editing=existing?c:null
    proposal=existing?null:c
    modal(existing?'编辑项目经验':c?'审核候选经验':'新增项目经验',`<p>只在当前工作区使用。保存后可在其他会话匹配，确认内容中没有隐私信息。</p>
      <label>经验内容<textarea name="rule" maxlength="360" required placeholder="例如，项目使用 pnpm 安装依赖。">${esc(c?.text)}</textarea></label>
      <label>分类<input name="kind" required maxlength="20" value="${esc(c?.kind||'通用约定')}"></label>
      <label>触发词（任一匹配，用逗号分隔）<input name="tags" maxlength="350" value="${esc(c?.tags.join('，')||'')}" placeholder="依赖，pnpm，安装"></label>
      <label class="line"><input type="checkbox" name="always" ${c?.always?'checked':''}>在本项目的每份非空草稿中提醒</label>
      <p class="overlap"></p>
      <div class="actions">${btn('close','取消')}<button class="primary">保存经验</button></div>`,'save')
    hint()
  }
  function hint(){
    const f=new FormData($('form'))
    const conflict=overlap({enabled:true,id:editing?.id,always:!!f.get('always'),tags:keywords(f.get('tags'))},book.rules)
    $('.overlap').textContent=conflict.length?'触发范围与现有经验重叠，请检查是否冲突。已有内容为「'+conflict[0].text+'」':'未设置触发词时，可从经验库手动引用。'
  }
  function finish(next,text){
    if(commit(next)){close();render();notify(text)}
  }
  back.oninput=()=>{if($('.overlap'))hint()}
  back.onsubmit=e=>{
    e.preventDefault()
    const fd=new FormData(e.target)
    if(e.target.dataset.form==='delete')return finish({...book,rules:book.rules.filter(r=>r.id!==editing.id)},'经验已删除')
    const text=fd.get('rule').trim(),kind=fd.get('kind').trim(),tags=keywords(fd.get('tags')),always=!!fd.get('always')
    if(!text||!kind)return notify('请填写经验内容和分类')
    if(sensitive([text,kind,...tags].join(' ')))return notify('检测到疑似凭证，请先移除')
    if(book.rules.some(r=>r.id!==editing?.id&&normalize(r.text)===normalize(text)))return notify('这条经验已保存')
    const item={...(editing||{id:crypto.randomUUID(),origin:proposal?.id,enabled:true,used:0}),text,kind,tags,always}
    const next=editing?book.rules.map(r=>r.id===item.id?item:r):[item,...book.rules]
    tab='all';query=''
    finish({...book,rules:next},'已保存到当前项目')
  }
  function insert(rules){
    if(key!==current()||JSON.stringify(get())!==seen){render();return notify('经验已变化，请重新选择')}
    const text=source.draft()
    const ready=rules.filter(r=>r.enabled&&!text.includes(r.text))
    if(!ready.length)return notify('经验已在草稿中或已停用')
    if(!source.insert(quote(ready)))return notify('当前无法插入，请回到对话并检查输入框状态')
    const next=book.rules.map(r=>ready.includes(r)?{...r,used:(r.used||0)+1}:r)
    if(commit({...book,rules:next}))notify('已插入草稿，可在发送前移除')
    render()
  }
  const click=async e=>{
    if(e.target===back){close();render();return}
    const act=e.target.closest('button')?.dataset.act
    if(!act)return
    const [a,id]=act.split(':')
    if(a==='close'){close();render();return}
    if(!key||key!==current()){render();return}
    if(a==='tab'){tab=id;render();return}
    if(a==='add')return edit(null,false)
    if(a==='older'){try{await source.load();render()}catch{notify('加载失败，请稍后重试')}return}
    if(a==='save')return edit(queue.find(c=>c.id===id),false)
    if(a==='ignore')return finish({...book,hidden:[...book.hidden,id]},'已忽略此建议')
    if(a==='restore')return finish({...book,hidden:[]},'已恢复忽略项')
    if(a==='insertAll')return insert(matched.filter(r=>related(r,source.draft())))
    if(a==='export'){
      const link=document.createElement('a')
      link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,rules:book.rules},null,2)],{type:'application/json'}))
      link.download='retro-rules.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);return
    }
    const r=book.rules.find(r=>r.id===id)
    if(!r)return
    if(a==='edit')return edit(r,true)
    if(a==='insert')return insert([r])
    if(a==='toggle')return finish({...book,rules:book.rules.map(x=>x===r?{...x,enabled:!r.enabled}:x)},r.enabled?'已停用提醒':'已启用提醒')
    if(a==='delete'){
      editing=r
      modal('删除项目经验',`<p>${esc(r.text)}</p><div class="actions">${btn('close','取消')}<button class="primary">确认删除</button></div>`,'delete')
    }
  }
  body.oninput=e=>{
    if(e.target.name==='search'){query=e.target.value;drawList()}
    if(e.target.name==='mock'){
      const pos=e.target.selectionStart
      source.change(e.target.value);render()
      const input=$('[name=mock]');input.focus();input.setSelectionRange(pos,pos)
    }
  }
  back.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();render()}}
  root.addEventListener('click',click)
  render()
  const off=source.watch?.(()=>{clearTimeout(delay);delay=setTimeout(render,180)})
  return ()=>{alive=false;clearTimeout(timer);clearTimeout(delay);off?.();root.removeEventListener('click',click);root.replaceChildren()}
}
