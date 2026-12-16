import {readFileSync as read,writeFileSync as write} from 'node:fs'
const src=f=>read('src/'+f,'utf8')
const base=src('quality.cjs').split('if(typeof module')[0]+src('core.cjs').replace("const quality=require('./quality.cjs')","").split('if(typeof module')[0]+'\nconst styles='+JSON.stringify(src('theme.css'))+'\n'+src('panel.js')+'\n'
write('client.js','window.__ModuleLoader__.load({id:"dsh-radar",factory:require=>{\n'+base+src('native.js')+'\n}});\n')
write('Radar.html',`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Radar · DSH 运行监控演示</title><style>body{margin:0;background:#f5f7fc}main{height:100vh;height:100dvh}</style><main></main><script>(()=>{${base}${src('demo.js')}})()</script></html>`)
