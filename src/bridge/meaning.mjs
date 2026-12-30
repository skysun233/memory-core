// Optional local paraphrase search. The encoder only ranks already
// authorized rows. It cannot create quotes, override a scope, or fill
// missing reply receipts. The thresholds below apply to the bundled
// WASM encoder. Do not transfer them blindly to a different model.
import {localRanks,getSemantic} from '../semantic-bridge.js'
import {body,norm} from './subject.mjs'
import {instruction,calendar,samePeriod,acknowledgment} from './transcript.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {asksQuestion} from './request-scope.mjs'
import {hasAnswer} from './topic-request.mjs'
import {anchors,hasAnchors} from './value-anchors.mjs'
const period=7*86400000
const no=/(?:代替|转述|转达|听说|据说|假如|如果|[她他]们?|朋友.{0,4}[问说]|别人|有人说|问我|让你假装|假设|打个比方|开玩笑|别翻|不用|停止|不要|别发|不想知道|撤回|不记了|算了|别提|重新写|句子里|拼音|举例|翻译|重写|换个说法|语气|改写|含义|作废|上上|分别|两条|两轮|倒数|最早|最后一|第[一二三四五六七八九十]|哪几次|第几次|两次|两遍|第一回|上个月|上周|去年|[“"‘「『》〈])/u
const named=/我.{0,10}(?:说|提|聊|写|问|发|讲|托|分享|嫌|委托)|当时|那会儿?|那条|那句|原话|原句|原文|上次|上回|之前|那次|那回|先前|当初|原来|前面|刚才|刚刚|以前|过的|群里|来着/u
const bot=/你.{0,14}(?:回|答|推荐|建议|说过|说的|说了|教我|给我|提议|让我|出主意|支招)|当时你|你那会|你那次/u
const owner=/原[句文话]|我.{0,18}(?:是怎么|怎么[说问讲写发]|咋[说问讲写发]|发了哪|写了哪)|那(?:句|条).{0,10}(?:原样|完整|发我|读一|说的|写的)/u
const meta=/原[话句文]|怎么回的|当时你|你.{0,10}(?:来着|怎么[答回])|怎么说的|不要再查|别回复/u
const neg=/(?:不要|不许|不在|别[放用拿去做开带买换发寄送丢扔留转走]|没[有去做买带拿还交过换]|不想|不肯|并非|作废|取消|没能|并没|还没|不是|没有|不需要|不再|不必|未能|从没|打消|放弃|推迟|改期)/u
const trifle=/(?:我|你|咱们|我们|刚才|刚刚|当时|前面|以前|之前|上次|上回|那次|昨天|今天|最近|上一|给|跟|对|和|向|帮|那|这|的|了|过|还|记得|说|什么|内容|哪些|那句|那条|原话|原文|原句|消息|问题|话|怎么|提过|答复|回复|回|回答|问|发的|给我|发|念|再|完整|重说|一次|一遍|一下|找|翻|重发|转|看|一下子|能|不能|吗|呢|呀|啦|来着|到底)/gu
export function paraphraseIntent(raw,req,spec,descr){
 if(!raw||raw.length<10||raw.length>112||req?.cue||req?.ordinal||req?.edge||req?.omit||
    ['double','unique','promise'].includes(req?.type)||spec||descr?.edge||instruction.test(raw)||avoidCallback(raw)||no.test(raw))return
 const s=norm(raw)
 if(!named.test(s)||!s.replace(trifle,'')||!/什么|啥|咋|怎么|如何|哪|原[文样话句]|记得|复述|重新发|翻.{0,2}出来|再发/u.test(s))return
 const role=bot.test(s)&&!/我自己|我(?:当时|上次|那回|刚才|当初|之前|后来|那会儿)?(?:是)?怎么(?:回|答)(?:你|的|复)?/u.test(s)?'reply':owner.test(s)?'own':null
 if(!role||/^(?:你|我)?(?:上次|刚刚|刚才|前面|之前|上回|昨天|今天)?(?:说|答|回|讲|发|问).{0,10}(?:什么|啥|哪句|一遍)$/u.test(s))return
 const cleaned=s.replace(/我|你|刚才|刚刚|上次|那时|当时|那次|那个|之前|原话|原文|原句|回[的了答复]|到底|怎么|说[过了的]|问[过了的]|的|了|哪句|什么|来着|之后|发给|完整|消息|内容|帮忙|再发|发我|念一遍|复述|一下|那条|回复|提过|哪条|给我|再说|一次|一遍|吗|呢|呀/gu,'')
 if(cleaned.length<4||new Set(cleaned).size<3)return
 const when=descr?descr.when:calendar(s)
 if(when===false)return
 return {s,raw,role,when,strictQuestion:/我(?:之前|以前|上回|那会儿?|刚才|在群里|跟你|向你)?(?:问过|问你|问了|问的|提问|咨询|请教)/u.test(s),
  short:/刚才|刚刚|方才/u.test(s),amounts:descr?.amounts||anchors(cleaned)}
}
export function rankParaphrase(info,mine,replies,pair,usable,at){
 if(!info||getSemantic()?.backend!=='wasm')return
 const candidates=[]
 for(const e of mine){
  if(e.at>=at||at-e.at>(info.short?1800000:period)||!samePeriod(e.at,at,info.when))continue
  if(!usable(e))continue
  const text=body(e)
  if(!text||text.length>240||text.length<4||meta.test(text)||evidenceType(text)||avoidCallback(text)||acknowledgment(text)||no.test(text))continue
  candidates.push(e)
  if(candidates.length>48)return
 }
 if(!candidates.length)return
 const ranked=localRanks(candidates,info.raw,candidates.length,'paraphrase')
 // A fresh write can still be embedding. A missing competitor, a timeout
 // or a partially loaded pool cannot make an unrelated older row win.
 if(ranked.length!==candidates.length||new Set(ranked.map(x=>x.event)).size!==candidates.length)return
 const [top,next]=ranked
 if(top.score<(next ? .58 : .68)||next&&top.score-next.score<.12)return
 const e=top.event,t=body(e)
 if(!usable(e)||!hasAnchors(t,info.amounts)||!hasAnswer(info.s,t)&&info.role==='own'||info.strictQuestion&&!asksQuestion(t)||
  neg.test(t)!==neg.test(info.s)||candidates.some(r=>r!==e&&r.at===e.at))return
 if(info.role==='own')return {role:'own',events:[e]}
 const sent=replies.filter(x=>x.replyTo===e.id)
 if(sent.length!==1||pair(sent[0])!==e||!hasAnswer(info.s,t+' '+sent[0].text))return
 return {role:'reply',events:[e,sent[0]]}
}
