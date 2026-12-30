// Local first-person ellipsis. Only an inbound event can supply the object.
// Matching a predicate does not prove a missing topic, category or outcome.
import {audience,calendar,instruction} from './transcript.mjs'
import {body,statement} from './subject.mjs'
import {ordinaryEvidence} from './event-frame.mjs'
import {extractQualifiers} from './evidence-qualifiers.mjs'
import {sourceMid} from './evidence.mjs'
import {canUse} from './preferences.mjs'
import {same} from './continuity.mjs'

const clean=t=>t.normalize('NFKC').replace(/\s+/gu,'').replace(/[。!?]+$/u,'')
const uncertain=/不|没|未|猜|好像|可能|打算|准备|也许|说错|改口|更正|作废|取消|其实|重新|假设|如果|例子|转述|据说|听说|引[用语]|[「『“"‘]/u
const metrics=[/^(?:测量|量|测)$/u,/^(?:计算|算)$/u,/^(?:清点|统计|数)$/u,/^(?:称重|称)$/u]
const sequence='(?:后来|接着|随后|然后|之后|另外)'
const count='[零〇一二两三四五六七八九十百千万\\d]+'
const han='\\p{Script=Han}'
const addition=new RegExp('^(?:我'+sequence+'|'+sequence+'我)(?:又|还|再|补|额外)('+
 han+'{1,3})的那('+count+')?('+han+')('+han+'{0,5})是(?:什么|啥)(?:来着|呀|呢)?$','u')
const added=new RegExp('^我'+sequence+'?(?:又|还|另外|额外|再)('+
 han+'{1,3})了('+count+')('+han+')('+han+'{2,20})$','u')
const attribute=/颜色|形状|位置|图案|时间|日期|方向|底色|日子|名字|用途|原因/u
export function ownRequest(text){
 if(text.length>60||!text.includes('我')||!ordinaryEvidence(text))return
 const q=clean(text)
 if(audience.test(q)||instruction.test(q)||uncertain.test(q)||calendar(q)!==null||
    /你|我们|助手|上次|以前|最[初后早]|之前|原先|现在|负责|接手|认领|答应|隐私|第|倒数/u.test(q))return
 const quote=/^我(?:刚才|刚刚|亲自)?(\p{Script=Han}{1,2})的(\p{Script=Han}{4,16})那一?[句条](?:话|消息)?(?:还在吗|还记得吗|怎么说的|是什么)$/u.exec(q)
 if(quote){
  const metric=metrics.find(m=>m.test(quote[1]))
  const [topic]=extractQualifiers(quote[2],{mode:'fact'})?.terms||[]
  if(metric&&topic&&quote[2].startsWith(topic)&&quote[2].length===topic.length+2&&!attribute.test(quote[2]))
   return {kind:'reading',metric,topic,field:quote[2].slice(topic.length)}
 }
 const who=/^(?:\p{Script=Han}{2,12},)?我(?:自己|本人|亲自)(\p{Script=Han}{1,3})的是?谁(?:来着|呀|呢)?$/u.exec(q)
 if(who)return {kind:'object',verb:who[1]}
 const more=addition.exec(q)
 if(more&&!attribute.test(more[4])&&!/[的和与或几]/u.test(more[3]+more[4]))
  return {kind:'addition',verb:more[1],count:more[2],unit:more[3],label:more[4]}
}

const dimensions=[
 [/容量|容积|体积/u,/(?:[毫公]?升|立方(?:[厘分毫千]?米|尺)|方|勺|杯|桶|加仑)(?:半)?$/u],
 [/面积/u,/(?:平方(?:[厘分毫千]?米|尺)|亩|公顷|平)(?:半)?$/u],
 [/重量|质量|体重|净重/u,/(?:[公千毫]?克|公斤|斤|两|吨|磅)(?:半)?$/u],
 [/温度/u,/(?:度|摄氏度)$/u],
 [/时长|用时|耗时/u,/(?:小时|分钟|秒|天|钟头|刻钟)(?:半)?$/u],
 [/长度|尺寸|宽度|深度|高度|厚度|距离|直径|周长|腰围|半径/u,/(?:[厘毫分千公]?米|尺|寸|拃|步|掌|丈|公里)(?:半)?$/u]
]
function compatible(field,value){
 const d=dimensions.find(([name])=>name.test(field))
 if(!d)return true
 // A final “米” in a square or cubic unit is not a length.
 return dimensions.find(([,suffix])=>suffix.test(value))===d
}
function fits(req,raw){
 const s=clean(raw)
 if(req.kind==='reading'){
  // A factual clause may be followed by a request for advice. A question
  // proposing a value, on its own, is not a reading.
  const [first,tail,...rest]=s.split(',')
  if(rest.length||tail&&(!/^(?:怎么|咋|如何|该怎么)/u.test(tail)||uncertain.test(tail))||!tail&&/[?？]/u.test(raw))return false
  if(!statement(first)||uncertain.test(first)||audience.test(first))return false
  const m=/^(\p{Script=Han}+?)我(\p{Script=Han}{1,2}?)(?:出来|出|得|到)?(?:是|为)([\p{N}零〇一二两三四五六七八九十百千万半点.]+\p{Script=Han}{1,4})$/u.exec(first)
  return m&&m[1]===req.topic&&req.metric.test(m[2])&&compatible(req.field,m[3])&&!/[吗呢吧么]|还是|或者/u.test(m[3])
 }
 if(!statement(raw)||audience.test(s)||uncertain.test(s)||/[你它]|那[个件位种样]|这[个件位种样]|什么|哪个|谁|东西|一样|或者|还是|[吗呢吧]$/u.test(s))return false
 const match=req.kind==='object'
  ?/^我(?:自己|本人|亲自)?(\p{Script=Han}{1,3})的是(\p{Script=Han}{2,20})$/u.exec(s)
  :added.exec(s)
 if(!match||match[1]!==req.verb||/同款|别的|相同|另外|其余|之前|上次|的$|[某该这那]|等$|和/u.test(match.at(-1)))return false
 if(req.kind==='addition'&&req.label&&!match[4].includes(req.label)&&
   !/^(?:东西|物[件品]|用品|礼物|道具|物料|材料|物资|配件|装备|工具|水果|蔬菜|食物|食材|点心|衣物|(?:外文|中文)?(?:读物|书籍|书))$/u.test(req.label))return false
 return req.kind==='object'||(!req.count||req.count===match[2])&&(req.unit===match[3]||/[个件样种]/u.test(req.unit))
}

export function ownEvidence(req,{store,key,here,idx,history,usable,view,ctx}){
 const {at,speakerId:by}=here
 if(idx.bounded||view.limits.all||ctx.proactive||ctx.reminder||ctx.orchestrator!=null||
    ctx.threadId!=null||ctx.memoryOwner!=null||ctx.windowMemory38||at>Date.now())return
 const since=at-1800000
 const local=e=>e!==here&&e.kind!=='self'&&same(e.speakerId,by)&&e.at>=since
 const rows=idx.events.filter(local).sort((a,b)=>b.at-a.at)
 if(!rows.length||rows[0].at>=at||at-rows[0].at>300000)return
 const chain=[here,...rows],mids=new Set(chain.map(sourceMid))
 if(mids.size!==chain.length||mids.has(''))return
 // The index omits rows without ids. An unmapped correction still vetoes.
 for(const r of history){
  if(!r.self&&same(r.senderId,by)&&(!Number.isSafeInteger(r.ts)||r.ts>=since&&!mids.has(String(r.mid??r.messageId??''))))return
 }
 const visible=[]
 for(const [i,e] of chain.entries()){
  const live=idx.live.get(sourceMid(e))
  if(live?.length!==1||live[0].ts!==e.at||!same(live[0].senderId,by)||i&&chain[i-1].at<=e.at)return
  const r=live[0]
  // Only an earlier withdrawal may precede a self-contained supplement.
  // Never read its text, count it as an anchor or skip a later withdrawal.
  if(i>1&&req.kind==='addition'&&r.recalled===true&&e.removed)continue
  if(!usable(e)||!canUse(r)||r.replyLocal!=null||r.replyTargetId!=null||r.media?.length||r.imageCount||
     r.threadId!=null||r.memoryOwner!=null||e.at<=view.floor||e.archived||e.threadId!=null||e.memoryOwner!=null||
     e.layerWithdrawn||e.layerUncertain||e.dialogueExcluded||e.memberBoundary||e.replyTo!=null||e.quotedMessageId!=null||
     e.tags?.some(t=>String(t).startsWith('仅当轮:'))||!ordinaryEvidence(body(e))||
     store.eventBySource(key,e.sourceId)!==e)return
  if(i)visible.push(e)
 }
 const source=visible.at(-1)
 if(req.kind!=='reading'&&visible.length!==1)return
 // Only a downstream practical question may intervene. A second reading,
 // correction or uncertain source blocks fallback to the first reading.
 for(const e of visible.slice(0,-1)){
  const s=body(e)
  if(!/(?:怎么办|咋办|怎么做|如何处理)[?？]$/u.test(s)||s.includes(req.topic)||
     /改|错|更正|其实|重新|取消|作废|不是|漏|有误|[零一二两三四五六七八九十百千万半\p{N}]/u.test(s))return
 }
 const raw=body(source)
 if(fits(req,raw))return {event:source}
 // A self-contained topical statement can still be resolved by the normal
 // subject selector. Never delegate on a failed source check or ambiguity.
 if(req.kind==='object'&&!raw.startsWith('我')&&raw.includes('我'+req.verb)&&statement(raw)&&
    !audience.test(raw)&&!uncertain.test(raw))return {explicit:true}
}
