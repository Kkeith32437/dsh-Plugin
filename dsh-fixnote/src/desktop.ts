import type {Host,Session} from './Host.js'
import {FixnotePlugin} from './FixnotePlugin.js'
import {lastReceipt} from './History.js'
export {name} from './index.js'
export const inject = ['commands','tools','connection','sessions']
interface Desktop extends Host {
  effect(register:()=>unknown,label:string):unknown
  sessions:{get(id:string):Session|undefined}
  connection:{fetch:{register(options:{path:string,methods:string[],requestBody:string,fetch:(request:Request)=>Promise<Response>}):unknown}}
}
export function apply(ctx:Desktop){
  const plugin=new FixnotePlugin()
  plugin.activate(ctx)
  ctx.effect(()=>ctx.connection.fetch.register({
    path:'/api/dsh-fixnote/records',methods:['POST'],requestBody:'buffered',
    async fetch(request){
      const reply=(body:unknown)=>Response.json(body,{headers:{'Cache-Control':'no-store'}})
      try {
        if(!request.headers.get('content-type')?.includes('application/json'))throw Error()
        const {sessionId}=await request.json() as {sessionId:string}
        const s=typeof sessionId==='string'&&ctx.sessions.get(sessionId)
        if(s){
          const rows=plugin.snapshot(s)
          return reply({ok:true,value:{rows,receipt:rows.length?undefined:lastReceipt(s)}})
        }
      }catch{}
      return reply({ok:false,error:'会话未加载'})
    }
  }),'fixnote: session records')
}
