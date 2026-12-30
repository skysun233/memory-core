// A member can ask for a detail without knowing the exact wording.
// Narrow by speaker and period first. A word shared across two unrelated
// turns never licenses joining the turns or choosing one just by recency.
import {namedOption} from './choice.mjs'
import {correctedStatement} from './corrections.mjs'
import {revisionSeries} from './revisions.mjs'
import {body,norm,statement} from './subject.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {audience,instruction,acknowledgment,calendar,samePeriod,stripCivilTime} from './transcript.mjs'
const day=86400000
const clean=s=>String(s||'').normalize('NFKC').toLowerCase().trim()
const foreign=/同桌|隔壁|有人|某某|队友|群里[有谁]|转述|听说|据说|代为|代替|假装|扮演|编个|猜猜|算命|代发|假如|朋友|亲戚|家人|领导|同事|客人|网友|男友|女友|邻居/u
const offTopic=/上传|画图|图片|头像|照片|图像|生成|出图|画一|链接|下载|路径|文件夹|怎么做|怎么办|帮我写|怎么弄|要不要|如何|怎么才能|帮我选|应该|推荐一|可以吗|能不能帮|哪个更|什么比较|你觉得|为什么|为啥|干嘛|猜一下|改一下|改写|翻译|下一步|这是什么意思|什么梗|哪儿买|哪里买|怎么选|怎么用|请问|能否帮|现在几点|什么原理|今天有|明天有|要怎么|该怎么|换个说法|怎么回答比较好|重来|换话题|开玩笑|作业|帮我出题|猜题|伪造/u
const specialSubject=/喜欢|宠物|怎么称呼|称呼|外号|昵称|叫我|喊我|爱喝|口味|最爱|口感|爱吃|最讨厌|身份|我是谁|你是谁|任务|待办|进度|下一关|日程|安排|怎么做|住哪|几岁|昨天几点|体重|身高|考试|语言|星期几|紧张|难过|生气|手心出汗|多重|多少斤|多少钱|怎么叫|话题|记忆库|查记录/u
const question=/哪[儿里]?了|哪[!！?？]|哪[一二三四五六七八九]个|哪[些个件款种一两儿里边次张回天条句话项样门头家位]|什么|怎么说|多少|几[件个张样款份台根条斤页]|[啥谁]|来着|想不起来|记不清|还记得|有没有|没看清|没记住|漏记|记混|提过|报过|确认过|还在吗|两个字|一截|找回来|捡回来|原话/u
const memory=/我.{0,7}(?:收到哪|存到哪|放到哪|收进|收在|测的|领了)|现在.{0,5}(?:搁|放|搬|收|拿|存).{0,4}哪|之前|刚才|上次|那时|上回|当时|最后|后来|当初|那会|有一回|有回|早先|之前|起初|一开始|先前|今天|昨天|前天|昨晚|昨夜|前面|我.{0,10}(?:亲口|明确|提|说|讲|聊|问|选|挑|换|改|做|记得|交代|确认|决定|定|报|拿|发|碰见|遇|寄|放|搁|装|领|用|已经|准备|放|淘|买|带|看上)|了[个些什么啥]|过.{0,10}[什么啥哪]|来着|我.{1,16}的.{0,5}[哪什么啥]|我家|你.{0,8}(?:给|发|回|答|投|推荐|教|帮我|提醒|建议|选过)|定下来|已经|最[早先终]|这回|改正|改成|旧版|上一版|改过|新方案|按.{0,5}来做|那[只把次件款个段句条份张]|[儿里]面/u
const answered=/你.{0,22}(?:提议|回我|答复|回复|回答|回了|回的|你回|你答|说的|教|提醒|怎么回|讲了|答的|给|投|推荐|选|建议|帮我|替我|挑|配|主意|办法|点子|回答|出过)|你.{0,4}(?:回|答|说|选)的|你说.{0,6}哪|你.{0,10}怎么[回答]|你另/u
const referRequest=/我.{0,10}(?:问|提|发|说|写|聊)|[的那]问题|这句|那句/u
const agreeing=/明确说|亲口说|亲自说|确实|确定|明确|已经|实际|完成|做好了|搞定|收到了|装好|做完|铺完|拍板/u
const finished=/已经|确实|实际|完工|搞定|到货|签收|收到|落地|完毕|完了|完成|做好|弄完|弄好|[刷装铺涂缝画做拼裁写跑改贴弄搬发交挂修填]完|[装做好刷改搬换铺修开写买拿放挂]好|[装挂换铺]了|[放买拿收拿搬修]到|挂稳|定稿|拍板/u
const uncertain=/也许|如果|假如|想试|还[没有是]|先不|之前说|没[有完做收装]|仅仅|只是|估计|准备|打算|下次|[要想]换|设计图|计划|明天|改天|考虑|[?？]|别[人再]|建议|差点|暂时|以后|未能|拟定|可能|吧[。！!]*$|先试/u
const canceled=/放弃|划掉|取消|作废|作罢|不[再去做要办打选用]|暂缓|先停|改期|推迟|搁置|不考虑|被否|不行|排除|都不|撤销|否决/u
const definite=/确定|已经定|定下来|最后|最终|决定|定了|改成|换成|改为|打算|定稿|拍板|按.{1,12}做|就[按选定]|准备做|选择|先定/u
const toolQuestion=/[「“『"‘]|原句|措辞|原样|再[贴读发说]|再念|念念|哪一句|那句话|原文|全文|照着|复述|重说|给我读|完整|打了什么字|打错字|上条消息|上条回|上条是|怎么接我|怎么写的|用的什么说法|怎么回复|说了些什么|具体是怎么说|前一句|上条给|再看看|整条/u
// Remove interrogatives, time markers and grammar before comparing adjacent characters.
const tokens=new Set(('手里 颜色 指的 只有 还得 先定 刚才 意外 地点 样子 现在 有回 那时 到了 到底 什么 来着 最后 里面 旧版 口头 真的 回顾 第几 还有 当初 所以 正在 事情 东西 身上 这里').split(' '))
const peripheral=/[哦俺你我他她的了呀嘛么啊吗呢啥那这个把被给才真过有没有哪谁什也都请说问用跟将和第与又]/u
const filler=/记不太清|想不起来|哪两个字|最后一次|记岔了|具体|亲口|确认|明确|问题|当时|那个|上次|哪种|哪款|东西|怎么|有没有|提过|提到|之前|说过|最后|为啥|原话|那会儿|那时候|几个|什么|时的|哪儿|那条|当初|第一|那件事|最近|那次|前天|昨天|今天|刚刚|刚才|回复|答复|建议|告诉我|手里|正在|我曾经|上一条|如果|想问|已经|那么|记得|那样|哪个|确定|这回|清楚|完整|自己|需要|有个|两次|回答|没有|相同|原先|实际|给了|那一|这样|里面|于是|给的|第二|哪件|照着|哪次|叫做|还是|明白|提醒我|身上|我说|我问|说的|后来|口头|是否|来着|只算|只说|只答|只给|几句|哪样|有没有|来说|做了|最先|大概|想起|那只|那把|那件|那份|最初|上面|下面|现在|颜色|一回|一下|昨天|当前/gu
function canonical(s){
 return norm(s).replace(/搁|摆/gu,'放').replace(/挑/gu,'选').replace(/(?:篮|罐|夹|扣|瓶)子/gu,t=>t[0])
}
function keyTerms(s){
 const p=canonical(s).replace(filler,' ').replace(/(?:的|那)?(?:一个|一个个|那种|那只|那把|那次|那件)/gu,' ')
 const out=new Set()
 for(const token of p.split(/\s+/u)){
  for(let i=0;i<token.length-1;i++){
   const pair=token.slice(i,i+2)
   if(!peripheral.test(pair)&&!tokens.has(pair)&&!/^[\d一二三四五六七八九十]$/u.test(pair))out.add(pair)
  }
 }
 return out
}
function features(q){
 const head=q.replace(/^.{0,22}不(?:是|找|算|要)(?:刚才|刚刚|最近|最新).{1,6}[。!！]\s*(?=更早|再之前)/u,'').split(/没.{0,8}就只|如果|[?？。]|只说|只答|没有就|还没.{0,4}就|没提过|(?<=.{2})只算|(?:次数|数量|条数)不够|只给|不用|未确认/u)[0]
 const terms=keyTerms(head)
 return {head,terms}
}
const contains=(text,terms)=>[...terms].filter(t=>text.includes(t))
function askType(s){
 if(/^你问我|你.{0,15}(?:问我|征求).{0,25}我.{0,8}回|你.{0,18}问完.{0,4}我(?:说|回)/u.test(s))return 'reaction'
 if(answered.test(s)&&!/我.{0,5}跟你说|我.{0,4}告诉你|我.{0,3}给你|我对你说/u.test(s))return 'reply'
 return 'own'
}
const position=s=>/最早|最先|最开始|一开始|头一版|最初|第一次|原本|第一版|旧稿/u.test(s)?'first':
 /倒数第?[二2]|上上(?:[次轮条句版])/u.test(s)?'penultimate':
 /前一版|上一版|之前那一?版/u.test(s)?'previous':
 /更早|再之前/u.test(s)?'earlier':
 /最近|最后|刚才|刚刚|现在|目前|现行|最终|改正后|后来|最新|当下/u.test(s)?'recent':'unique'
export function detailIntent(raw,req,spec){
 if(!raw||raw.length>136||req?.cue||spec||['unique','promise','double'].includes(req?.type))return
 const q=clean(raw),s=norm(q).replace(/^(?:.{0,5})?我想问一?下/u,'')
 if(avoidCallback(q)||audience.test(s)||foreign.test(s)||offTopic.test(s)||specialSubject.test(s)||instruction.test(s))return
 const period=calendar(s)
 const timed=!!period&&period!==false&&/我.{0,12}(?:种|做|收|碰|煮|烧|刻|捏|挂|补|搬|写|投|拍|买|花|放|坐|去|拿|吃|穿|借|找|捡|带|装|包|画|修|织|缝|贴|雕|拌|熬)|(?:上个?月|这个月|本月).{0,5}投[去过给的]/u.test(s)
 if(!question.test(s)||!memory.test(s)&&!timed)return
 if(!timed&&!/我|你|现在.{0,5}(?:放|搁|搬|收|拿|存).{0,4}哪|旧版|最终版|那一?版|定下来|现行|现在按|那[把个只].{1,14}(?:是什么|装了啥)/u.test(s))return
 const role=askType(s)
 const relative=/紧接着的?下一条|的[前后]一条|之后下一条/u.test(s)
 const {head,terms}=features(q)
 if(period)for(const word of terms)if(!stripCivilTime(head).includes(word)&&head.includes(word))terms.delete(word)
 if(/[「“『"‘]/u.test(q))return
 if(toolQuestion.test(s)&&!relative&&role!=='reaction'&&!/你.{0,10}(?:两字|哪个字)|上条里|哪两个字/u.test(s))return
 if(req&&!relative&&role!=='reaction'){
  // An explicit position needs no lexical similarity. Keep the narrow path.
  if(req.ordinal||/(?:上|前|后|最后|倒数)(?:一|1|第二|二)?(?:条|句|轮|次)(?:消息|答复|回复|说|发|写|我|你|是)|你(?:刚|方才|刚才|刚刚).{0,9}(?:回我|说了|给我的|说的|发的)|最后两|上上次|怎么[说讲回答]|说了什么|说的是啥|说什么了|内容是什么|那段回复/u.test(s))return
  if(!terms.size&&!req.period)return
 }
 if(!terms.size&&!relative&&!timed&&!/我(?:寄|放|装|领|拿)|我.{0,10}(?:碰见|遇到)|刚才说了|几分钟前|我.{0,10}刚刚/u.test(s))return
 if(role==='reply'&&!referRequest.test(s)&&!/你(?:刚|那时|曾|当时|之前|上次|回|给|提醒|另外|帮|挑)|上次|刚才|最后|昨天|前天|前面|那会|更早|最近|我问|了什么|你.{0,6}的/u.test(s))return
 const relativeTo=relative?features(head.split(/(?:的?前一条|之后|紧接着|的?下一条)/u)[0]).terms:null
 const mode=position(s)
 const version=/现行|版本|方案|计划|改[成为过了]|哪种边|[一二三头上新旧定终]版|改设计|改过|最先|决定|确定|最终|定了|定下|后来改|恢复/u.test(s)
 const completion=agreeing.test(s)&&/装好|用了|铺完|刷成|收[到货]|做完|已[经完]|完工|涂完|实际|已经|拍板|签收|完成/u.test(head)
 const limit=/刚才|刚刚/u.test(s)&&!['earlier','penultimate','first'].includes(mode)?1800000:180*day
 return {q,s,head,role,terms,period,relativeTo,mode,limit,version,completion,timed,isShort:/短答|两字|两个字/u.test(s)}
}
export function refineDetail(s){
 const q=clean(s)
 if(q.length>46||/[?？「」“”"‘’\r\n]/u.test(q)||avoidCallback(q)||instruction.test(q)||audience.test(q)||foreign.test(q)||offTopic.test(q))return
 if(!/^(?:我想问|我指|我在问|我说|我问|我是说|我是问|我找|想起来|就|只问|那个|是|说的是|指的|问的|那查|那我|日期|我还想|按我|前面|当时|[昨前今]天|[早晚上下]午|带|用来|关键词|关于)/u.test(q))return
 if(!/第[一二三]|那[一件份只款条次个轮句版回段]|[昨前今]天|[早上下午晚]|我说的是|关键词|答复|日期|放[在了]|拿来|线索/u.test(q)&&!/^是.+的[。！]?$/u.test(q))return
 const period=calendar(norm(q))
 if(period===false)return
 const terms=keyTerms(q)
 const qualifier=/(?:[颜深浅温冷热圆方大小长短]色)?([深浅冷热圆方红黄蓝绿黑白长短大小])(?:的|色|形|那)/u.exec(q)?.[1]
 const mode=/第二[件次轮个条]/u.test(q)?'second':/改过但|还没定稿|中间那版|未定稿|中间稿/u.test(q)?'middle':null
 return {q,terms,period,qualifier,mode,completion:/已经|实际|做完|完成|[做铺装刷]好/u.test(q),replace:/记[错岔]|改成|那查|我(?:还|又|另外|也)(?:要|想)(?:查|找|问|看看)|更正|弄错/u.test(q)}
}
function anchored(list,terms,{strict=true,phrase=null}={}){
 if(!terms.size)return []
 const scored=list.map(x=>({...x,hits:contains(x.norm,terms)})).filter(x=>x.hits.length)
 if(!scored.length)return []
 const best=Math.max(...scored.map(x=>x.hits.length))
 const all=new Set(scored.flatMap(x=>x.hits))
 // One topic can be described by multiple people or turns. A partial
 // substring in two different entities is not a valid full match.
 if(strict&&all.size>best)return []
 // A complete modifier and noun in the same phrase can distinguish objects.
 // Two overlapping pairs or an activity elsewhere in the sentence cannot.
 if(strict&&phrase&&best>=2){
  const winners=scored.filter(x=>x.hits.length===best)
  if(winners.length===1){
   const full=winners[0],words=canonical(phrase)
   const primary=full.hits.filter(k=>!/[的把和给是想要来从在用过拿做放还先后里上边内外下到]/u.test(k))
   if(primary.some(k=>primary.some(m=>k!==m&&words.includes(k+m)&&!scored.some(y=>y!==full&&y.hits.includes(m)))))return winners
  }
 }
 // If multiple turns share the object at the start of the question, a
 // further verb or trailing preposition is not enough to break the tie.
 const first=[...terms].find(t=>all.has(t))
 const related=scored.filter(x=>x.hits.includes(first))
 if(related.length>1&&strict){
  const core=scored.filter(x=>x.hits.length===best)
  if(core.length===1&&best>=3){
   const extra=core[0].hits.filter(t=>!related.some(x=>x!==core[0]&&x.hits.includes(t)))
   if(extra.length>=2&&extra.some((a,i)=>i&&a[0]===extra[i-1][1]))return core
  }
  return related
 }
 if(best>=2)return scored.filter(x=>x.hits.length===best)
 return scored
}
// Shared with the civil-date resolver after it verifies the surrounding clause.
export function placeRelation(q,t,whole=false){
 const label=/我坐的|我坐在|我的座位/u.exec(t)
 return /我坐哪[里儿]/u.test(q)&&!!label&&(!whole||label[0]===t)
}
export const namedResult=/(?:题目|标题|名[叫字])/u
const submission=new RegExp('^(?:我)?投(?:去|出|过|递)?的(?:那|这)[篇稿].{0,6}'+namedResult.source,'u')
export const actionDetail=s=>/([编煮做烧烤煎焖包熬捏挂补缝写刻画投种贴拍摘雕洗])(?:了|的|又|还|那|第|[一二三四]|只|什么|个|啥|哪种|哪款|件|是){1,8}([\p{Script=Han}])/u.exec(s)
function eligibleWords(t){
 return !foreign.test(t)&&!avoidCallback(t)&&!evidenceType(t)&&!/(?:听说|别人说|他|她|如果|假设|也许|但愿|替.{1,5}问|开个玩笑|逗你玩|玩梗|代发|转告|假如|编个|我朋友)/u.test(t)
}
const scopeTime=(e,base,info,mod)=>{
 const diff=base-e.at
 if(diff<0||diff>info.limit)return false
 if(!samePeriod(e.at,base,info.period))return false
 for(const x of mod)if(x.period&&!samePeriod(e.at,x.at,x.period))return false
 return true
}
export function chooseDetail(info,allMine,allReplies,pair,usable,at,mod=[]){
 if(!info||info.period===false)return
 const mine=allMine.filter(e=>e.at<at),replies=allReplies.filter(e=>e.at<=at)
 if(!mine.length)return
 const edits=mod.map(v=>({...v}))
 const replace=edits.findLastIndex(x=>x.period&&x.replace)
 if(replace>=0){info={...info,period:null};for(let i=0;i<replace;i++)edits[i].period=null}
 let back=info.period?.back
 for(const x of edits)if(x.period){
  if(x.period.implicit&&back!=null)x.period={...x.period,back}
  else back=x.period.back
 }
 const type=info.role
 const rows=type==='reaction'?replies:mine
 const links=new Map()
 for(const reply of replies){
  if(reply.replyTo==null)continue
  if(!links.has(reply.replyTo))links.set(reply.replyTo,[])
  links.get(reply.replyTo).push(reply)
 }
 const corpus=rows.map((e,i)=>{
  const text=body(e),linked=links.get(e.id)||[]
  return {e,i,text,norm:canonical(text),linked}
 })
 const inPeriod=corpus.filter(x=>scopeTime(x.e,at,info,edits))
 if(!inPeriod.length)return
 // A shared suffix is not enough to answer a question about an explicitly
 // named object. Keep subsequent unnamed edits for the revision resolver.
 const labeled=/^(?:我的|我那[个件份只款条]|这个|那件)([\p{Script=Han}]{3,10}?)(?:现在|目前|当前|最后|最新|到底)(?:是|定|改|选|决定|用|什么|哪个|哪种|放|搁)/u.exec(info.s)?.[1]
 if(labeled&&!/前面|之前|上次|昨天|当时|以前|最近|我说|提到|最早|想问|第[一二]/u.test(labeled)){
  const name=canonical(labeled).replace(/的/gu,'')
  if(name.length>=3&&!inPeriod.some(x=>x.norm.replace(/的/gu,'').includes(name)))return
 }
 const choice=!edits.length?namedOption(info,inPeriod,pair,usable):undefined
 if(choice===false)return
 if(choice)return choice
 const correction=correctedStatement(info,inPeriod,edits,usable)
 if(correction===false)return
 if(correction)return correction
 const series=revisionSeries(info,inPeriod,edits,usable)
 if(series===false)return
 if(series)return series
 // A bare action may have a pronominal object. A named object must
 // have its own lexical evidence, even if only one event is in scope.
 const bareAction=/我(?:刚才|刚刚|之前)?(寄|拿|领|装|放|取|收|买)(?:出去|到手|回来)?的(?:那[包件个只袋盒份张本]|是)(?:里|里面|装的|装着|装了|有|是|的)*(?:哪[个件种样]|什么|啥)/u.exec(info.head)?.[1]
 const wanted=info.relativeTo||info.terms
 let found=anchored(inPeriod,wanted,{phrase:info.head})
 const mode=edits.findLast(v=>v.mode)?.mode||info.mode
 if(type==='own'&&/我(?:自己|本人|亲口)(?:说|提|明确|用|定)|只(?:说|算|看)我(?:自己)?(?:用|选|定)的/u.test(info.s)){
  const claims=inPeriod.filter(y=>statement(y.text)&&!/[?？]|谁来|是不是|想问|还有谁/u.test(y.text))
  found=anchored(claims,wanted,{phrase:info.head})
 }
 if(type==='own'&&mode==='penultimate'&&/算这次|当这次/u.test(info.s)){
  const words=[...wanted].map(word=>({word,matches:inPeriod.filter(y=>y.norm.includes(word)&&statement(y.text))}))
   .filter(y=>y.matches.length>=3)
  if(words.length===1)found=words[0].matches
 }
 if(type==='own'&&found.length>1&&/我.{0,6}(?:选|挑|买|拿|借|寄)(?:的|了)(?:是|哪)/u.test(info.s)){
  const label=canonical(info.s).match(/我.{0,6}([选买拿借寄])(?:的|了)(?:是|哪)/u)?.[1]
  const precise=found.filter(x=>x.norm.includes(label)&&!/(?:不想|没|谁|给你|如果|准备|打算|之前选|[?？])/u.test(x.text))
  if(precise.length===1&&found.every(x=>x===precise[0]||/旁边|附近|边上|隔壁|对面|左侧|右侧|上面|下面|旁的|旁有/u.test(x.text)))found=precise
 }
 // A specifically dated activity can be stated with no shared word
 // pairs (e.g. "煮了什么粥" vs. "煮的是南瓜粥"). Require the verb and
 // the object together, not just "morning" or another date token.
 if(!found.length&&info.timed&&type==='own'&&inPeriod.length===1&&!info.completion&&!info.version){
  const active=stripCivilTime(info.head)
  const x=inPeriod[0]
  const m=actionDetail(active)
  if(m&&x.text.includes(m[1])&&x.text.includes(m[2])&&!/[了是和给第过的呢哪上下来去呀]/u.test(m[2]))found=inPeriod
  else if(placeRelation(active,x.text))found=inPeriod
  else if(submission.test(active)&&
     /(?:我|本人)投(?:给|稿|去|递)/u.test(x.text)&&statement(x.text)&&!uncertain.test(x.text))found=inPeriod
 }
 if(!found.length&&bareAction&&type==='own'&&!info.completion&&inPeriod.length===1&&at-inPeriod[0].e.at<=1800000&&wanted.size<=2&&
  !/没说|没提|不存在|没有|没法|有说过|说过没/u.test(info.q)){
  const value=inPeriod[0].text
  if(value.includes(bareAction)&&statement(value)&&!uncertain.test(value)&&!canceled.test(value))found=inPeriod
 }
 if(!found.length)return
 if(type==='own'&&found.length>1){
  const claims=found.filter(x=>statement(x.text)&&!/^(?:请问|谁|你)|怎么做|要不要/u.test(x.text))
  if(claims.length&&claims.length<found.length)found=claims
 }
 if(type==='reply'&&found.length>1&&!referRequest.test(info.s)&&
    !/没回|没答|那句|那条|第[一二]|最后|倒数|上上/u.test(info.s)){
  const distinct=new Set(found.map(x=>norm(x.text)))
  const linked=found.filter(x=>x.linked.length)
  if(distinct.size===found.length&&linked.length===1)found=linked
 }
 if(type==='own'&&/改.{0,6}之前|(?:旧|前一)(?:花纹|方案|稿子|版)|还没改/u.test(info.s)&&mode==='first'){
  const revision=inPeriod.filter(x=>/更[正改]|改[了用成为]|改版|变更|换成/u.test(x.text)).at(-1)
  if(!revision||!usable(revision.e))return
  found=found.filter(x=>x.e.at<revision.e.at)
 }
 if(type==='own'&&found.length===1&&/有[一次回版个]|有过|那一次/u.test(info.s)&&!info.completion&&mode==='unique'){
  const candidate=found[0]
  const later=inPeriod.filter(x=>x.e.at>candidate.e.at&&x.i>=candidate.i-2)
  if(!edits.some(t=>t.period||t.qualifier||t.completion)&&later.some(x=>
     /第[二三四五]稿|后来(?:又|想|决定)|^(?:我)?(?:打算|准备|计划).{0,6}(?:改|换)|以后要换|(?:换|改|变更)(?:成|过)?的(?:款式|型号|设计|尺寸|样式|颜色)|下一版|改用/u.test(x.text)))return
 }
 // If the request mentions a specific compound noun, avoid stitching
 // together fragments from a similar but different object.
 const named=/(?:我(?:之前|刚刚|上次|前面|刚才|以前|有)?(?:说过|提到过|说|提到|提过)|我把)(?:我的|那[瓶包盒坛罐只个件份款条])?([\p{Script=Han}]{3,10}?)(?:[放搁摆藏](?:在|哪|进|的|到|回)|收在|存到|放到|收进|具体放|坏在)/u.exec(norm(info.head))?.[1]
 if(named&&!/^[放摆搁藏收]|怎么|哪里|哪儿|什么|先把|能不能|时候|当时|后来|最后|改成|换成/u.test(named)){
  const full=canonical(named).replace(/的/gu,'')
  if(full.length>=3)found=found.filter(x=>x.norm.replace(/的/gu,'').includes(full))
 }
 const subject=/(?:我有说过|我说过|我说|我提到)([\p{Script=Han}]{3,10}?)(?:具体放|收在|袋子上|上贴|放哪|放在|在哪|放的)/u.exec(info.head)?.[1]
 if(subject&&subject.length>2&&/没有|没提|找不到|只答|没说/u.test(info.q)){
  const root=norm(subject).replace(/的/gu,'')
  found=found.filter(x=>norm(x.text).replace(/的/gu,'').includes(root))
 }
 for(const x of edits){
  if(x.completion){
   found=found.filter(y=>finished.test(y.text)&&!uncertain.test(y.text)&&!canceled.test(y.text))
  }
  if(x.qualifier)found=found.filter(y=>y.text.includes(x.qualifier))
  if(!x.qualifier&&!x.completion&&!x.mode){
   const use=/套在([\p{Script=Han}]{1,4}?)子?上的/u.exec(x.q)?.[1]
   const filtered=use?found.filter(y=>y.norm.includes(use+'套')):anchored(found,x.terms)
   if(filtered.length)found=filtered
   else if(!x.period)return
  }
 }
 if(!found.length)return
 if(info.completion)found=found.filter(y=>finished.test(y.text)&&!uncertain.test(y.text)&&!canceled.test(y.text))
 if(/明确排除|不考虑|拒绝|不要的/u.test(info.s))found=found.filter(y=>canceled.test(y.text))
 if(!found.length)return
 if(info.version&&mode==='recent'&&found.some(y=>definite.test(y.text))){
  const updated=found.filter(y=>definite.test(y.text)&&!/只是|想想|建议|还可以|不改|未定|考虑|如果|[?？]/u.test(y.text))
  if(!updated.length)return
  found=updated
 }
 if(info.mode==='earlier')found=found.filter(x=>at-x.e.at>1800000)
 const offset=mode==='first'?found.length-1:mode==='second'?found.length-2:
  mode==='previous'||mode==='penultimate'?(/算这次|当这次/u.test(info.s)?2:1):0
 if(!found.length||offset<0||offset>=found.length)return
 if(found.length>1&&['unique','earlier'].includes(mode))return
 const x=found[offset]
 if(found.some(v=>v!==x&&v.e.at===x.e.at)||!eligibleWords(x.text))return
 if(type==='reaction'){
  if(!pair(x.e))return
  const reaction=mine.filter(v=>v.at>x.e.at).at(-1)
  if(!usable(reaction)||reaction.at-x.e.at>600000||!eligibleWords(body(reaction)))return
  if(info.isShort&&norm(body(reaction)).length!==2)return
  return {role:'own',events:[reaction],proof:[x.e.id]}
 }
 if(!usable(x.e))return
 if(info.relativeTo){
  const next=mine[x.i+(/前一条/u.test(info.s)?1:-1)]
  if(!usable(next)||next.at===x.e.at||!eligibleWords(body(next)))return
  return {role:'own',events:[next],proof:[x.e.id]}
 }
 if(type==='reply'){
  if(x.linked.length!==1||pair(x.linked[0])!==x.e)return
  const reply=x.linked[0]
  if(info.isShort&&norm(reply.text).length!==2||acknowledgment(reply.text)&&/教|办法|建议|推荐|点子|造型|主意/u.test(info.s))return
  const answerOnly=/只(?:问|要|给|说|想看|看|找|听)(?:的)?(?:是)?你|不要(?:我|提问|问题)|不用复述我/u.test(info.s)
  return {role:'reply',events:answerOnly?[reply]:[x.e,reply],proof:answerOnly?[x.e.id]:[]}
 }
 if(!statement(x.text)||/^(?:你|他|她)|(?:你说|听人说|朋友说|你写的|帮忙问)/u.test(x.text))return
 if(mode==='recent'&&mine.some(e=>e.at>x.e.at&&
    (canceled.test(body(e))||/改[成为]|换成|纠正|不对|更正|说错|改主意|作废|决定|改口|暂不|没定/u.test(body(e)))))return
 return {role:'own',events:[x.e]}
}

