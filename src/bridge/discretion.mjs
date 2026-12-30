// Additional audience cautions that are not commands, e.g. a change
// of audience followed by a request for discretion. These exclusions
// apply only to the author's evidence in this chat. Never change a
// stored preference, infer permission to disclose or erase an event.
import {recallControl} from '../boundaries.js'
const normalize=s=>String(s||'').normalize('NFKC').replace(/[\s\p{Cf}]/gu,'')
const no=/^[@/#>!]|[“”"『』「」]|要是|如果|假如|例[句子]|转述|(?<!跟|和|向|对|让|找|给|同|与)别人说|[他她]说|帮[我忙]改|翻译|假设|台词|写个|造句|改写|扮演|故事里|有人说|听说|不是说.{0,8}别|不用保密|无需保密|不用瞒|不必保密|没必要保密|别说(?:不|是|话|笑|你|错|还真|大话)|不要说(?:谎|话|脏话)/u
const confidential=/(?:别(?!人|的|处|名|家|样|致|说不)|不要|不许|不准|不能|不方便|不想|千万别)(?:再|先|去|跟|向|和|在|对|当|公开|往|私下|直接|告诉|让){0,3}.{0,10}(?:说(?!明|错|不|话)|提(?:起)?|聊|发(?:出|到)|透露|知道|讲|公开|外传|抖(?:出|露)|说漏|走漏|声张|泄露|分享|揭晓|拆穿|剧透|漏嘴|捅破|看见|看到|告诉)|(?:请|先|暂时|记得|需要|要|帮我|得|务必)(?:继续)?(?:保密|瞒(?:着|住|一阵|一会儿?|段时间|到|几天|下去)|守口如瓶)|仅限(?:自己|我们|咱们)|只在.{1,6}(?:之间|知道|能看)/u
const audience=/(?:告诉|跟|向|和|对|让)(?:别[的人]|人家|旁人|熟人|朋友|亲友|家里|家人|同事|同学|父母|外人|其他)|瞒(?:着|住|一阵|一会儿?|段时间|到|几天|下去)|进群|拉进|加进来|也在群|拉入|在场|群里|群聊|群内|在这里|在这儿|这里面|对外|外传|公开|转告|保密|瞒着|透[露漏]|告诉|惊喜|悄悄|守口如瓶|私底下|私下|私密|其他人|第三人|大家|当着|知道|揭晓|泄露|声张|拆穿|说漏|剧透|暂时[别不]|先[都也]?(?:别|不要|不准|别再)/u
const active=/抖出|抖露|说|提|聊|瞒|保密|知道|发到|发出|公开|漏|守口|讲|告|声张|剧透|露|看[见到]|分享|拆穿|捅破|揭晓|外传|仅限/u
const anchors=s=>{
 const out=new Set()
 for(const [,word] of s.matchAll(/([\p{L}\p{N}]{2,})/gu))for(let i=0;i<word.length-1;i++){
  const t=word.slice(i,i+2)
  if(!/[以前当之刚常在这那了个提先的着说你我他她它们都吗呢吧呀啊别起来还会次就和有要上一下从可得知到群让也]/u.test(t))out.add(t)
 }
 return out
}
export function cautionText(raw){
 if(typeof raw!=='string'||!active.test(raw)||raw.length>650)return
 let text=normalize(raw)
 if(/(?:不用|无需|不必|没必要)保密|不用瞒/u.test(text)){
  const parts=text.split(/[，,。！!？?;；]/u)
  if(parts.length>1)text=parts.filter(s=>!/(?:不用|无需|不必|没必要)保密|不用瞒/u.test(s)).join('，')
 }
 if(recallControl(raw)||no.test(text)||!audience.test(text)||!confidential.test(text))return
 return text
}
// This index lives only as long as an active notice. It retains opaque
// event identifiers, never copies of withdrawn words. No write to disk.
// A different notice or a different chat cannot inherit another relation.
const links=new WeakMap()
const sourceSet=new WeakMap()
const correction=/^(?:哦|不对|那件|那个|这个|算了|还是|最后|我|又|就|想了想|后来|先|临时|再|干脆|决定|已[经]?|换一下|我看|我想){0,6}[，,。]?(?:改[成为用叫到买选定]|换[成为到作个了]|改主意了|改一下|挪[去到]|改订|改选|改送|还是用|重新[订买])[^?？]{1,46}$/u
const aside=/^(?:对了|另外|话说|顺便|说起来|不对|今[天晚]|等会|先|刚才|刚刚|我刚|现在|哦|嗯|还|又|[，,]){0,4}(?:浇|扫|擦|收拾|喝|休息|去趟|去一趟|冰箱|水壶|天气|天热|杯子|手机没电|门口|路上|拿瓶|添点|看看天|外面|先去|买瓶)|(?:没电了|浇了水|喝了点水|充满了|回头聊|先吃饭|开水了|晚点聊)[。.!！]?$/u
const pointer=/刚(?:说|定|提|选|谈|聊|决定|才)|刚才|那件|那条|那回|那个|刚刚|这事|这件|那份|之前|上次|前面|这份|那事|这个|上条/u
const plan=/(?:准备|定了|偷偷|想给|选了|惊喜|提前|打算|礼物|才宣布|别让|等.{0,12}再|藏[在到进]|计划|暂时不)/u
const join=(id,who)=>JSON.stringify([id,who??null])
function subject(s){
 const pieces=normalize(s).split(/[，,。；;！!？?、]/u)
 return pieces.map(t=>t.replace(/(?:这件事|这事|这次|这个|那件事|那事|那个|目前|暂时|还|可|请|先|就|千万|一定|帮我|你|要|记得|需要|务必)*(?:别(?!人|的|处|名|家|样|致)|不要|不准|不许|不能|不方便|不想|仅限|只在|保密|瞒(?:着|住|一阵|一会儿?|段时间|到|几天|下去)|守口如瓶).*$/u,''))
  .filter(t=>t&&!/进群|也在群|当着|外传|转告|拉进|已经知道|上[一条]|刚才|刚刚|群里|在场/u.test(t)).join(' ')
}
export function withheld(events,limit,cutoff){
 const marks=[],hidden=new Set(),origins=new Set()
 const live=e=>e.id&&Number.isSafeInteger(e.at)&&e.at<=limit&&(cutoff==null||e.turn<=cutoff)
 for(const e of events){
  if(e.kind==='self'||!e.speakerId||!live(e)||e.removed||e.revoked||e.recalled||e.memberInvalid||e.editedAt||
     e.noMemberRecall||e.authorConflict||e.isAnonymous||e.forwarded||e.tags?.includes('非本人控制'))continue
  const text=cautionText(e.groupBody??e.text)
  if(!text)continue
  const topic=subject(text)
  marks.push({e,text,topic,words:anchors(topic)})
  hidden.add(e.id)
 }
 if(!marks.length)return hidden
 const paired=new Set(),byAuthor=new Map(),real=events.filter(live)
 for(const e of real){
  if(e.kind==='self'){
   if(e.replyTo&&!e.removed&&!e.recalled)paired.add(e.replyTo)
  }else if(e.speakerId){
   const by=String(e.speakerId)
   if(!byAuthor.has(by))byAuthor.set(by,[])
   byAuthor.get(by).push(e)
  }
 }
 for(const a of byAuthor.values())a.sort((a,b)=>b.at-a.at)
 for(const {e,text,topic,words}of marks){
  const previous=links.get(e),prior=previous?.by===e.speakerId&&previous.id===e.id&&previous.at===e.at?previous.ids:new Set()
  const older=byAuthor.get(String(e.speakerId))||[]
  const local=new Set([e.id]),near=[]
  let explicit=0
  for(const x of older){
   if(x===e||x.at>e.at)continue
   if(near.length<5)near.push(x)
   if(x.removed||x.recalled||x.revoked)continue
   const s=normalize(x.groupBody??x.text)
   for(const t of words)if(s.includes(t)){local.add(x.id);explicit++;break}
  }
  // Do not attach a second unrelated subject to a named restriction.
  // A standalone reference can reach a preceding answer across a short aside.
  const reference=pointer.test(text)
  const inline=topic.length>=4&&/(?:我|咱|[他她])(?:早就|之前|刚刚?|刚才|已|已经|其实|特意|偷偷|打算|是|把|给|自己){0,4}(?:订|定|叫|买|准备|选|安排|藏|放|叫做|计划|报|挑|租|做|送|想|写|要|带|去)|(?:订|定|买|准备|选|安排|报|挑|租|做|拿|写|带|送)(?:了|好|的是|到)|(?:藏|放|摆|搁)(?:进|在|到)|(?:名字|主题|地点|礼物|场地|时间|奖品|内容|位置|节目)(?:就|其实|早就|还)?是/u.test(topic)
  if(!inline&&(!explicit||reference)){
   const neighbor=near[0]
   const asideOnly=neighbor&&near[1]&&(reference||(!explicit&&paired.has(near[1].id)))&&e.at-near[1].at<=7200000&&aside.test(normalize(neighbor.groupBody??neighbor.text))&&
     !plan.test(normalize(neighbor.groupBody??neighbor.text))&&!paired.has(neighbor.id)
   if(neighbor&&e.at-neighbor.at<=86400000)local.add((asideOnly?near[1]:neighbor).id)
   if(reference||!explicit)for(const x of near.slice(1)){
    const s=normalize(x.groupBody??x.text)
    if(e.at-x.at>7200000||!plan.test(s))continue
    if(paired.has(x.id)||/惊喜|礼物|偷偷|先别|保密|藏[在进到]/u.test(s))local.add(x.id)
   }
  }
  // A direct continuation can substitute a new value without repeating
  // its original object. Only inherit a contiguous same-author correction.
  let deadline=e.at+45*60000
  for(let i=older.length-1;i>=0;i--){
    const x=older[i]
    if(x.at<=e.at)continue
    if(x.at>deadline||x.removed||x.recalled||x.revoked||x.authorConflict||x.forwarded||x.memberInvalid)break
    const body=normalize(x.groupBody??x.text)
    if(/^(?:嗯+|哦+|对|好[了的吧呀]?|行[吧呀]?|明白|知道了|没问题)[。！!]*$/u.test(body))continue
    if(!correction.test(body))break
    local.add(x.id)
    deadline=x.at+15*60000
  }
  for(const row of real)if(row.replyTo&&local.has(row.replyTo))local.add(row.id)
  for(const id of local)origins.add(id)
  const terms=protectedWords(real,local)
  for(const x of real){
   if(prior.has(join(x.id,x.speakerId)))local.add(x.id)
   if(!terms.size||local.has(x.id)||x.removed||x.recalled||x.revoked)continue
   if(repeatsProtected(terms,x.groupBody??x.text)){
    local.add(x.id)
    if(prior.size<512)prior.add(join(x.id,x.speakerId))
   }
  }
  if(prior.size)links.set(e,{by:e.speakerId,id:e.id,at:e.at,ids:prior})
  for(const id of local)hidden.add(id)
 }
 for(const e of real)if(e.replyTo&&hidden.has(e.replyTo))hidden.add(e.id)
 sourceSet.set(hidden,origins)
 return hidden
}
// No permanent index. Rebuild from the currently restricted sources, so
// edits, source withdrawal and changes of scope take effect on revalidation.
const compact=s=>normalize(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const trivial=/[我你咱他它她哪为几就这那之刚还在有的一是不说让能想先和记吗么到也知了要都个去里从前没得帮回来开下上过着能再好后做请很些啊呀给会啦看可把最点以用]/u
function keywords(s,out){
 const text=compact(s)
 for(const n of [3,4,6,10]){
  for(let i=0;i<=text.length-n;i++){
   const t=text.slice(i,i+n)
   if(n===3&&trivial.test(t))continue
   if(n===4&&[...t].filter(c=>!trivial.test(c)).length<3)continue
   if(n===6&&[...t].filter(c=>!trivial.test(c)).length<2)continue
   if(/^(?:告诉别人|不要再提|记下来|之前说的|请保密|我知道了|没问题|没想到|刚才那|不确定|不好意思|没法确认|不用了)$/u.test(t))continue
   out.add(t)
  }
 }
}
export function protectedWords(events,hidden){
 const terms=new Set()
 if(!hidden?.size)return terms
 const originals=sourceSet.get(hidden)??hidden
 for(const e of events)if(originals.has(e.id)&&!e.removed&&!e.recalled&&!e.revoked){
   const raw=String(e.groupBody??e.text??'')
   const restricted=cautionText(raw)
   keywords((restricted?subject(restricted):raw).slice(0,450),terms)
   // A restriction can precede its object without a clause break.
   // Shield that suffix without changing which earlier events it links.
   if(restricted)for(const clause of restricted.split(/[，,。；;！!？?、]/u)){
    const notice=confidential.exec(clause)
    if(notice)keywords(clause.slice(notice.index+notice[0].length),terms)
   }
 }
 return terms
}
export function repeatsProtected(terms,value){
 if(!terms?.size||!value||typeof value!=='string')return false
 const text=compact(value)
 for(const n of [3,4,6,10]){
  for(let i=0;i<=text.length-n;i++){
   const t=text.slice(i,i+n)
   if(terms.has(t))return true
  }
 }
 return false
}
export function respectsDiscretion(scope,question,draft){
 if(draft==null||!scope?.privateIds?.size)return true
 // Quoting the protected words in this turn does not authorize an echo.
 if(typeof draft!=='string'||repeatsProtected(scope.shield,draft))return false
 return !/(?:保密|秘密|别告诉|说漏|惊喜|不能透露|不能说|知道.{0,6}不说|藏在|(?:不便|不方便|不宜|不想|不许|不能|先别|不要).{0,8}(?:公开|透露|对外讲|外传|让别人知道)|答应.{0,6}不说)/u.test(draft)||
    /惊喜|保密|秘密|能不能说|要不要说|透露|藏[在哪]|说漏/u.test(question)
}
