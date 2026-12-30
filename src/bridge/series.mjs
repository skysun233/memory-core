// Explicitly requested sets. A count is a constraint on related exchanges.
// Never fill a missing slot with an unrelated message to reach that count.
import {norm,body,statement} from './subject.mjs'
import {audience,instruction} from './transcript.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
const risky=/不是我|[他她]说|如果|假如|听说|转述|别人|已经取消|作废|放弃|不要了|取消了|不再|未确定|猜的|还没|暂时没有/u
const safe=t=>!risky.test(t)&&!evidenceType(t)&&!avoidCallback(t)
const bridging=/^(?:那|还有|另|再|第二|第三|右[面边侧]|后[面半]|中间|最后|结尾|这个|收尾|剩下)|^(?:照|按)你说|呢[?？]*$/u
const other=/还[要有拿带收加给买负责做放]了?|也[收带放买拿给要]|另[一外有]|再[加放带拿做买]|追加|还有|又[放收到添带拿买]|除此|另外|接着/u
const muchLater=(first,last)=>last.at-first.at>600000||last.at<=first.at
const contains=(t,terms)=>[...terms].some(w=>t.includes(w))
const noisy=/[吗呢嘛那我你他她种了个的过还刚才给这哪些都件也用是再先都啥一有之后]/u
const informative=q=>{
 const out=new Set()
 for(const phrase of q.split(/[\p{P}\s]|什么|怎么|地方|后来|提醒|建议|办法|一起|替我|最后|那会儿|全部|整套|回来|分别|还有|多少|最先|定下|记得|具体|帮忙|前面|挑选|最近|想到/gu))
  for(let i=1;i<phrase.length;i++){
   const w=phrase.slice(i-1,i+1)
   if(!noisy.test(w)&&!/^(?:不同|单独|漏记|麻烦|到底|全部|发来|两句|三页|两面|两条|两张)$/u.test(w))out.add(w)
  }
 return out
}
export function seriesRequest(raw,req,spec){
 if(!raw||raw.length>90||req?.cue||spec||/[“「『"]|昨天|前天|今天|昨晚|小时|上周|月|刚才这两轮|双轮|接下来|下一次/u.test(raw)||
    audience.test(raw)||instruction.test(raw)||avoidCallback(raw)||risky.test(raw))return
 const q=norm(raw),terms=informative(raw)
 if(/我.{0,11}(?:报|说|量|提).{0,12}(?:尺寸|大小|长度|数量|重量).{0,7}还有你.{0,15}(?:分别|各)/u.test(q))return {type:'mixed',q,terms}
 const grouped=/(?:[两二三23])(?:种|页|件|个|款|样|面|边|处|句)|一对|两侧|成套|整套/u.test(q)
 if(grouped&&/建议|你.{0,10}(?:给|替|选|回复|挑|教|说过|配|出的)|你各/u.test(q)&&
    /一起|整套|都[要给找说是]|分别|各给|两面|全找|一块/u.test(q)){
  const n=/[三3](?:件|页|个|处|种|句|项|条)/u.test(q)?3:2
  return {type:'advice',n,q,terms}
 }
 if(!/我/u.test(q)||/你|之前定|更正|现在|改了|最后|计划|安排|打算|喜欢|账号|原话|原句|怎么做|当时说的|这两轮|这几轮|作废/u.test(q))return
 if(/(?:都[有收带配装拿买放借做加挑选给]|[收放拿带买借装加配]了?些什么|[拿放带装收买配]过什么|负责.{0,3}什么)/u.test(q)&&
    /[收放配装拿带借搬做加买]|负责/u.test(q)&&terms.size)return {type:'items',q,terms}
}
function items(request,mine,usable){
 const {terms,q}=request
 const move=/负责.{0,3}([搬带借拿做买送])/u.exec(q)?.[1]
 const valid=mine.slice(0,40).reverse().map(e=>({e,t:body(e)})).filter(({e,t})=>
  usable(e)&&statement(t)&&safe(t)&&!/先不|不想|算了|可能|撤回|不是|假设|记错|更正|说错|改成|想要|准备|打算|计划/u.test(t))
 const matches=[]
 for(const row of valid){
  const t=norm(row.t)
  const direct=contains(t,terms)&&(!move||t.includes('负责')&&t.includes(move))
  if(direct)matches.push(row.e)
  else if(matches.length&&other.test(t)&&!muchLater(matches.at(-1),row.e)){
   const between=mine.filter(e=>e.at>matches.at(-1).at&&e.at<row.e.at)
   if(between.some(e=>!/^(?:嗯+|好[啊呀的]?|明白了?|知道了?|收到|多谢|谢谢)[。!！ ]*$/u.test(body(e))))continue
   if(/另外一件事|别的|换个话题|去.{1,9}用的|给.{1,8}用的|另外一趟|另一天/u.test(t))continue
   const action=/[装放拿配带借搬收买寄]/u.exec(q)?.[0]
   if(action&&t.includes(action)&&/^(?:我)?(?:还|又|也|另外)(?:[给从])?[装放拿配带借搬收买寄]/u.test(t))matches.push(row.e)
  }
 }
 if(!matches.length||matches.length>5||matches.some((e,i)=>i&&muchLater(matches[i-1],e)))return
 if(matches.length>1&&!move&&!matches.slice(1).every(e=>other.test(body(e))))return
 if(mine.some(e=>e.at>matches[0].at&&/撤回|说错|更新|改成|划掉|作废|取消|拿走|取走|退掉|退回|不算|不要|不再|纠正|更正|没有|收回/u.test(body(e))))return
 return {role:'own',events:matches}
}
function connected(request,a,b){
 const x=body(a),y=body(b)
 if(!bridging.test(y)||muchLater(a,b))return false
 if(/一对|两件/u.test(request.q)&&/一对|两件/u.test(x)&&/另一|再一|第二|另外/u.test(y))return true
 if(/左[边侧面]/u.test(x)&&/右[边侧面]/u.test(y)||/前[边半面]/u.test(x)&&/后[边半面]/u.test(y))return true
 const common=[...new Set(y)].filter(c=>/[\p{Script=Han}]/u.test(c)&&!noisy.test(c)&&request.q.includes(c)&&!/[点来想问给个哪把说前提另当回语先跟时句会做出后也第各]/u.test(c))
 return common.length>=2
}
export function chooseSeries(request,mine,replies,pair,usable,at){
 if(request.type==='items')return items(request,mine,usable)
 const {q,terms,type,n}=request
 const linked=[]
 for(const response of replies.slice(0,25).reverse()){
  const parent=pair(response)
  if(!parent||at-parent.at>1800000||!safe(body(parent))||!safe(response.text))continue
  if(linked.some(p=>p.parent===parent))return
  linked.push({parent,response,hit:contains(norm(body(parent)),terms)})
 }
 if(type==='mixed'){
  const a=linked.filter(p=>p.hit)
  if(a.length!==1)return
  const first=a[0],second=linked[linked.indexOf(first)+1]
  if(!second||muchLater(first.parent,second.parent)||!/^(?:照|按)你|原来的|接着|然后/u.test(body(second.parent))||
     !/[一二两三四五六七八九十百千\d]+[公厘毫千米分拃寸斤尺克个箱袋件]/u.test(body(first.parent)))return
  return {role:'mixed',events:[first.parent,second.response],proof:[second.parent.id]}
 }
 // An explicit object before a count (e.g. "旅行手册三页") must
 // anchor the set. Page numbers alone never identify the book.
 const title=/(?:^|我的|关于|把|我说的|那套|给我找)([\p{Script=Han}]{2,10}?)(?:的)?[三两二23](?:页|面|张|款|种|件|套)/u.exec(q)?.[1]
 const named=title&&!/[让我给刚才和替你把想的那配要前教找挑帮说问]/u.test(title)?title:null
 if(named){
  for(const row of linked)row.hit=norm(body(row.parent)).includes(named)
 }
 let found=linked.filter(x=>x.hit)
 if(found.length!==n){
  const windows=[]
  for(let i=0;i+n<=linked.length;i++){
   const part=linked.slice(i,i+n)
   const first=body(part[0].parent)
   if(named&&!part[0].hit)continue
   if(!part[0].hit&&!/一对|两件|第一页|第一张|第一[种个]/u.test(first))continue
   const unit=/[两三二23]([页张件种面])/u.exec(q)?.[1]
   const ordered=unit&&part.every(x=>body(x.parent).includes(unit))&&/第一|开头|一对/u.test(first)&&
    part.slice(1).every(x=>x.hit||/^(?:那|接着|还有|再来|第二|第三|中间|最后|收尾|结尾|剩下|然后|右面)/u.test(body(x.parent)))
   if(named&&part.slice(1).some(x=>!x.hit&&!bridging.test(body(x.parent))))continue
   if(!ordered&&!part.slice(1).every((b,k)=>connected(request,part[k].parent,b.parent)))continue
   if(found.some(x=>!part.includes(x)))continue
   windows.push(part)
  }
  if(windows.length!==1)return
  found=windows[0]
 }
 if(found.length!==n||found.some((v,i)=>i&&muchLater(found[i-1].parent,v.parent)))return
 const events=found.map(x=>x.response)
 if(new Set(events.map(e=>e.at)).size!==n||events.some((e,i)=>i&&e.at<=events[i-1].at))return
 return {role:'reply',events,proof:found.map(p=>p.parent.id)}
}
