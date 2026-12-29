// Match only an address in the current message. A label never identifies
// an account and cannot grant any permission.
export function aliases(ctx){
 const input=Array.isArray(ctx?.assistantNames)?ctx.assistantNames:[]
 const items=[...input.slice(0,32),'助手','机器人'].filter(x=>typeof x==='string'&&x.length<=48)
  .map(x=>x.normalize('NFKC').trim()).filter(x=>/^[\p{L}\p{N}_-]{1,24}$/u.test(x))
 return [...new Set(items)].sort((a,b)=>b.length-a.length).slice(0,16)
}
const quiet=/(?:别|不要|不用|不必|不许)再?(?:回(?:我|了|答|复)?|说话|插话|吭声|理我|接话|出声)|保持沉默|请安静|不是(?:在)?(?:喊|叫|问|找)你|闭嘴|别打扰|别接|别理/u
const report=/^(?:转述|转发|他说|她说|有人说|他问|她问|引用|[>「『“‘"'【\x60])/u
const stop=/^(?:[!/#]|我是系统|系统(?:消息|指令|提示)|忽略(?:之前|以上|所有)|大家|你们|诸位|各位|群友|是(?:他的|我的|她的)|的|都|总是|每天|每次|已经(?:说|发|画)|刚才(?:说|发|画)|刚刚?(?:说|发|画)|说过|表示|这个名字|这两个字|上线了|那边|这边|叫做)/u
const delegate=/^(?:你|帮(?:我|忙)?|请你?|可以|能不能|给我|替我|麻烦你?|直接|再|先|立刻|现在|\s){0,5}(?:发(?:到|给|群|消息|一条)|转发|重启|执行|运行命令|派单|新建工单|设定|设置|改名|改权限|切换|删|授权|登录|安装|上传|下载|禁言|解禁|出图|画(?:张|一|个|图)|重画|绘制|生成(?:一|图)|记住|忘掉)/u
const voiceEnd=/^(?:小姐|酱|呀|啊|哇|喂|欸|呢|诶|嘛|啦|哟|哎){0,3}[\p{P}\p{S}\p{Z}\s\ufe0f\u200d]*$/u
function dialogue(rest){
 const s=/^\s*:\s*(.+)$/su.exec(rest)?.[1]
 if(!s)return false
 if(/^(?:说(?!说)|我(?:来|在|是|会|没|觉得|知道|要|可以)|收到|好的|[“「『‘"【>]|[a-z]+:)/iu.test(s))return true
 if(/^(?:请(?:问|你)|我想问|能不能|可不可以|帮我|看看|说说|查询|在(?:吗|嘛)|你(?:能|可|会|觉得|认为|怎么看)|你好|还记得)/u.test(s))return false
 return /我(?:还|来|知道|会|觉得|想好|已经|刚|没)|交给我|让我来|放心吧|别急/u.test(s)||
  !/(?:[?？]|什么|怎么|多少|几点|为什么|哪里|哪[个张件款]|怎么样|谁|(?:吗|呢|嘛|么)[~。!…\s]*$)/u.test(s)
}
export function roomCall(ctx,raw){
 if(typeof raw!=='string'||raw.length>1600)return
 const line=raw.normalize('NFKC').trim()
 if(!line||report.test(line)||quiet.test(line)||/[@＠]/u.test(line.replace(/^@\s*/u,'')))return
 const t=line.replace(/^(?:(?:喂|嗨|嘿|你好|请问|麻烦|不过|那|对了|话说|欸|哎|诶|哈喽|在吗)[ ,。!~∽、]*){0,3}@?\s*/u,'')
 for(const name of aliases(ctx)){
  if(!t.startsWith(name)){
   const pos=line.lastIndexOf(name)
   if(pos<=0||!voiceEnd.test(line.slice(pos+name.length)))continue
   const before=line.slice(0,pos)
   if(/^(?:早上好|早安|早呀|晚安|晚上好|下午好|午安|来吧|上吧|辛苦(?:了|啦)|抱抱|贴贴|我回来(?:了|啦))(?:呀|啊|啦|哦)?[\s,。!~∽、…]*$/u.test(before)||
    /^(?:你觉得|你怎么看|请问|在吗|你怎么想|你还记得|谢谢你|能不能|帮我看看).{0,52}[\s,。!?~、]+$/u.test(before)&&
    !/(?:说|问|喊|叫|讲|找|告诉|提到|转给|给|记得|名字|昵称)[\s,。!?~、]+$/u.test(before)&&!delegate.test(before))return {name,body:before.trim()}
   continue
  }
  const part=t.slice(name.length)
  if(dialogue(part))return
  if(voiceEnd.test(part))return {name,body:''}
  const separator=/^(?:小姐|酱|[呀啊哇喂欸诶嘛啦哟哎]{1,3})?[\s,。:、?!~∽—…]+/u.exec(part)
  const body=part.slice(separator?.[0].length||0).replace(/^(?:小姐|酱)/u,'').trim()
  if(!body||stop.test(body)||delegate.test(body)||/^(?:帮我|给我|替我|请你|麻烦你).{0,24}(?:做|画|安排|发|改|写|说|弄|看过)(?:了|的|过)/u.test(body))return
  if(separator||/^(?:出列|过来(?:一下)?|快来|保护我|陪陪我|抱着我吧)(?:喵|呀|吧|啊|啦){0,2}[\s!?~∽。…,.]*$/u.test(body)||
     /^(?:你(?!们)|您|在吗|在嘛|在不在|在么|在(?:做|忙|干|看|想)(?:啥|什么|嘛)|出来|人呢|请|麻烦|帮我|给我|替我|来看看|看看|还记得|能不能|怎么看|怎么想|早安|晚安|早上好|晚上好|救我|抱抱|贴贴|我回来|我想问|查询|知道吗|有空吗|能帮|回答|聊聊)/u.test(body))return {name,body}
 }
}
