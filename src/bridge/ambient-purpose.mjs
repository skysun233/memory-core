// Distinguish a report of a new event from a request to recall one. This
// helper only constrains broad fallbacks, never the verified focused routes.
const ask=/[?？「」“”]|哪[位个人些样天时边种款次年月条句里儿]|谁|什么|为什么|多少|几个|几[时月日点次遍种回]|多久|多大|咋|怎么|如何|是否|能否|要不要|需不需要|有没有|有没|是不是|还算|来着|(?:对|行|好|可以)不[!。~]*$|[吗嘛呢啥][?。!~]*$|想知道|请问|想问|我问|帮我|麻烦|找[出回一]|提醒|捞[一回]|查查|查一下|看一[眼下]|记得|记不记|还记|再说|再讲|接着说|刚才说|之前提|说过|问过|还在吗|忘了|想不起来|回忆|原[文话句]|曾经|那件事|上次[你我]|帮忙/u
const marker=/^(?:刚|后来|结果|终于|总算|现在|今天|刚刚|我刚|这次|这回|昨天|前两天|当时|这[几两]天)|(?:完了|成了|开了|好了|走了|起来了|已经|原来|发现|碰到|收到了|遇上|后来|居然|没想到|刚好|总算|终于|不小心|可算|真的|真[挺好有亲不]|刚[跟在才到又把上从用拿走吃听讲看做弄试回])|了[呀啊啦。!~…]*$/u
export function narrative(value){
 if(typeof value!=='string'||value.length>300)return false
 const text=value.normalize('NFKC').replace(/\s/gu,'')
 return text.length>=10&&!ask.test(text)&&marker.test(text)&&
   (text.length>=16||/[,.。!;]|了.{1,8}了|完.{1,8}了/u.test(text))
}
const filler=/^[我你他她它们的上下左右前后里头外这那在有是了都呢么啊嘛真呀就也看为得过到能一三两天个下最次回把能着想个点量会今天没地跟给不又说好还而刚再要做来什么和常起同住去也正几早先被手整都全完让还现后面新小大中听时才很让只对别然开边怎么用见些适已以会]+$/u
const common=/^(?:分钟|时间|时候|最后|原来|一直|自己|刚才|今天|前面|下午|一刻|目前|厉害|东西|已经|刚好|突然|居然|终于|总算|感觉|知道|现在|朋友|大家|一个|虽然|还是|同时|突然|后面|出来|过去|剩下|其实|没有|好像|第一|下来|起来|开始|发现|眼前|直接|这么|个人|今天|第二|好久|上面|下面|以前|事情|一点|真的|自己|小时|晚上|下去|结果)$/u
export function carriesContent(report,previous){
 if(typeof report!=='string'||typeof previous!=='string')return false
 const b=previous.normalize('NFKC').toLowerCase()
 const runs=report.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]{2,}|[a-z][a-z0-9_.-]{1,}/gu)||[]
 for(const part of runs){
  if(/^[a-z]/.test(part)){if(b.includes(part))return true;continue}
  for(let i=0;i<part.length-1;i++){
   const key=part.slice(i,i+2)
   if(!filler.test(key)&&!common.test(key)&&b.includes(key))return true
  }
 }
 return false
}

// A shared locator (page, seat, last digits, etc.) does not identify
// the object on its own. This guard is for unsolicited narrative matches,
// never for a request to compare the available sources.
const locator=/(?:[0-9]{2,}|[〇零一二三四五六七八九十百千万两]{2,})/gu
const named=/[《「“]([^《》「」“”\n]{2,40})[》」”]/gu
export function reportCollision(value,events) {
 if(typeof value!=='string'||!Array.isArray(events)||events.length<2||value.length>300)return false
 const q=value.normalize('NFKC').replace(/\s+/gu,'')
 if(/[?？]|帮我|请问|还记得|能不能|想知道|不知道|来着|[吗呢嘛吧][。!~]*$/u.test(q))return false
 if(!narrative(q)&&!/(?:终于|总算|这下|现在|已经|才|刚)(?:知道|明白|搞清楚|弄清楚|看清|发现|搞懂|弄懂|认出|看懂)(?:了)?(?:是|该)?(?:谁|什么|哪|为什么|怎么|多少)/u.test(q))return false
 const texts=[...new Set(events.filter(e=>e&&e.kind!=='self').map(e=>e.groupBody??e.text)
   .filter(s=>typeof s==='string').map(s=>s.normalize('NFKC')))]
 for(const id of q.match(locator)||[]){
   const matches=texts.filter(s=>s.match(locator)?.includes(id))
   if(matches.length<2)continue
   const names=new Set(matches.flatMap(s=>[...s.matchAll(named)].map(m=>m[1])))
   if([...names].some(s=>q.includes(s)))continue
   if(names.size>=2||!matches.some(s=>carriesContent(q.replace(locator,' '),s)))return true
 }
 return false
}
// Correlation with a number of minutes alone is insufficient to retrieve
// a schedule. Preserve explicit questions and genuine schedule references.
export function incidentalDuration(query){
 if(!narrative(query)||!/(?:分钟|小时|一刻钟|半个钟)/u.test(query))return false
 return !/通勤|排班|上班|下班|值班|闹钟|早起|作息|加班|请假|调休|放假|早[上晨]|凌晨|明天|明早|下周|提醒|约定|约好|赶车|上课|下课|安排|日程|开会|打卡|航班/u.test(query)
}
