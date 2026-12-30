// Side-effect-free host emulator. All inputs stay in memory. Every run has its own plugin copy.
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
export const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
export const save=(f,x)=>fs.writeFileSync(f,JSON.stringify(x,null,2),{flag:'wx'})
export const hash=s=>createHash('sha256').update(typeof s==='string'||Buffer.isBuffer(s)?s:JSON.stringify(s)).digest('hex')
export const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{N}\p{L}+#]/gu,'')
export const check=(ok,why)=>{if(!ok)throw Object.assign(Error('invariant'),{why})}
export const safeError=(e,stage)=>{console.error('Stopped',stage,e.why||e.name,e.code||'',e.stack?.split('\n').slice(1,4).map(x=>x.match(/(?<!\w)([\w-]+\.[cm]?js):(\d+):\d+/u)?.slice(1)));process.exitCode=1}
export const has=(p,s)=>!!norm(s)&&norm(p).includes(norm(s))
export const loc=f=>pathToFileURL(path.resolve(f)).href
export async function openHost(folder,{start=Date.parse('2026-10-14T13:30:00+08:00'),domain='run',expose=false,reuse=false,origin=null,proxy=null,cfg={}}={}){
 const settings=read(folder+'/skill.json')
 const dir=origin||fs.mkdtempSync(domain+'-')
 check(reuse||!fs.existsSync(dir+'/index.js'),'pristine')
 for(const name of ['src','index.js','skill.json','package.json','data/dict.txt'])
  if(!reuse)fs.cpSync(folder+'/'+name,dir+'/'+name,{recursive:true})
 const config={...settings.settings,semanticMode:'off',importLegacyMemory:false,...cfg}
 if(proxy)proxy(dir)
 const api=await import(loc(dir+'/index.js'))
 const tools=new Map()
 const original=Date.now
 let t=start,seq=0,counter=0
 Date.now=()=>t
 const time=x=>t=x
 const advance=ms=>t+=ms
 const setup=()=>api.setup({log(){},config:()=>structuredClone(config),registerTool:f=>tools.set(f.id,f)})
 setup()
 function chat({g=true,user=String(7600000+ ++counter),groupId=user,prefix=domain,log=[],cap=512,advice={},newKey,paged=false,onHistory}={}){
  const key=newKey||(g?'group:':'private:')+groupId
  async function say(text,at=t,more={},delivery=true,options={}){
   t=at
   const entry={id:++seq,mid:prefix+'-in-'+seq,senderId:user,senderName:'花枝',chatKey:key,text,ts:t,...more}
   log.push(entry)
   const ctx={chatKey:key,sessionId:prefix+'-s-'+seq,triggerEntries:[entry],messages:[],assistantNames:['助手'],assistantOwnerId:'99113388',
    store:{recent:(room,{limit=512,includeSelf=true,offset=0}={})=>{
     const view=log.filter(e=>e.chatKey===room&&(includeSelf||!e.self))
     const end=Math.max(0,view.length-(paged?offset:0))
     const rows=view.slice(Math.max(0,end-Math.min(limit,cap)),end)
     onHistory?.(rows,offset)
     return rows
    }},...advice,...options}
   api.hooks['before-context'](ctx)
   if(delivery)await api.hooks['before-llm-messages'](ctx)
   const prompt=ctx.messages.map(m=>m.content).join('\n')
   return {ctx,entry,prompt,valid:(draft='我记得。')=>api.checkMemoryDraft?.(ctx,draft)===true,
    audience:()=>g?api.groupAudience?.(ctx):'private'}
  }
  function sent(req,text,at=t+5000,patch={},row=true){
   t=at
   const messageId=prefix+'-out-'+ ++seq
   const sent={type:'text',text,at,messageId,recipientId:req.entry.senderId,receipt:{status:'delivered',messageId},...patch}
   const receipt=()=>api.hooks['after-tool']({chatKey:key,session:{id:req.ctx.sessionId,sent:[sent]}})
   receipt()
   const e={id:seq,mid:sent.messageId,senderId:'self',chatKey:key,text,ts:at,self:true,replyLocal:req.entry.id}
   if(row)log.push(e)
   return {entry:e,sent,receipt}
  }
  return {say,sent,log,key,user}
 }
 function fresh(){return {seq,counter,t}}
 function restore(x){seq=x.seq;counter=x.counter;t=x.t}
 async function close(){try{await api.dispose()}finally{Date.now=original}}
 return {api,tools,chat,close,dir,config,version:settings.version,time,advance,fresh,restore,setup}
}

