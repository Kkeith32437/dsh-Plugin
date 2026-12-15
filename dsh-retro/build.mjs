import {readFileSync as read,writeFileSync as write} from 'node:fs'
const src=f=>read('src/'+f,'utf8')
const base=src('core.cjs').split('if(typeof module')[0]+'\nconst css='+JSON.stringify(src('theme.css'))+'\n'+src('panel.js')+'\n'
write('client.js','window.__ModuleLoader__.load({id:"dsh-retro",factory:require=>{\n'+base+src('native.js')+'\n}});\n')
write('Retro.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Retro 经验复盘 · 交互演示</title><style>body{background:#f4f6fb;margin:0}#app{height:100vh;height:100dvh}</style><div id="app"></div><script>(()=>{${base}${src('demo.js')}})()</script></html>`)
