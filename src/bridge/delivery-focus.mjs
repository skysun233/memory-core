// A retrospective question identifies a prior request, not a value.
// Keep the action and the requested category on the same side of the pair.
import {audience,instruction} from './transcript.mjs'
import {evidenceWords,threadLinks} from './event-frame.mjs'

const segmenter=new Intl.Segmenter('zh',{granularity:'word'})
const choice=/^([\p{L}]+?)(?:什么样的|什么|啥|哪一?[种款类个])([\p{L}]+?)$/u
const retrospective=/^你(?:当时|之前|先前)?(?:说|讲|建议|推荐)过?我(?:的)?([\p{L}]+)来着[呀啊呢]?[?。]?$/u
const addition=/^(\p{L}+?),?你(?:当时|之前|先前)?(另外|额外|还|又|另行)?(?:提醒|叮嘱|建议|嘱咐|让)过?我(再|多|另外|额外)?(\p{L}+?)的(?:那一?\p{L}(\p{L}*?))?(?:是?什么|是?啥|呢|是哪一?\p{L})[呀啊呢]?[?。]?$/u
const indirect=/你说我(?:说|提|讲|问|选了|买了)|据说|听说|代问|转告|例句|之前我|现在|下次|重新|帮我|自己|已经|喜欢|打算|决定|记得|来着.+来着/u

export function deliveryFocus(q){
 if(audience.test(q)||instruction.test(q)||indirect.test(q))return
 const m=retrospective.exec(q)
 if(m){
  const parts=choice.exec(m[1])
  if(parts&&evidenceWords(parts[1]).length&&evidenceWords(parts[2]).length)
   return {kind:'choice',stem:parts[1],category:parts[2]}
 }
 const add=addition.exec(q)
 if(add&&(add[2]||add[3])&&evidenceWords(add[1]).length&&!evidenceWords(add[5]||'').length)
  return {kind:'extra',topic:add[1],action:add[4]}
}

function sameTopic(topic,text){
 if(text.includes(topic))return true
 // A trailing temporal adjunct can be absent from the original question.
 // Require the rest of the topic verbatim, never just its best bigram.
 const base=topic.replace(/(?:之?前|的时候|时)$/u,'')
 if(!base||base===topic||/前|之后|后|当时|的时候/u.test(text))return false
 if(/行前|结束|返程|回程|回来|归来|之后|事后|完[了毕]|[出到]发后|返航|散场|归途/u.test(text))return false
 if(text.includes(base))return true
 const end=[...segmenter.segment(base)].at(-1)
 const subject=base.slice(0,end.index)
 return text.includes(subject)&&threadLinks(subject,text).run
}

function matches(focus,t){
 if(focus.kind==='extra')return t.split(/[,。;!?]/u).some(clause=>
  clause.includes(focus.action)&&/(?:还|再|另外|额外|别的).*(?:什么|啥|哪[种样件些个款类])/u.test(clause)&&
  sameTopic(focus.topic,clause))
 const parts=choice.exec(t.replace(/(?:比较|更)?(?:好|合适些?)?[呀啊呢]?[?。]?$/u,''))
 if(!parts||parts[2]!==focus.category||!parts[1].endsWith(focus.stem))return false
 const prefix=parts[1].slice(0,-focus.stem.length)
 return /^(?:我|俺)?的?(?:[那这]一?\p{L})?$/u.test(prefix)
}

function supports(focus,a){
 if(!a||/[?]|不确定|不知道|没想好|说不准|不记得|再想想|随便|没有建议|不用|不必|别再|不建议|无法|没法/u.test(a))return false
 const first=a.split(/[,。;!]/u)[0].replace(/^(?:我建议|不妨|你可以|可以|最好)?(?:另外|额外|再|多)?/u,'')
 if(/^(?:不|没|别|请勿|无需|假如|如果)/u.test(first))return false
 if(focus.kind==='extra'){
  const action=first.startsWith(focus.action)?focus.action:/^(?:增加|补充|加上|添加|[加添补])/u.exec(first)?.[0]
  if(action!==focus.action&&(!/^(?:带|带上|携带|准备|拿|备|备上|捎|捎上|带去)$/u.test(focus.action)||
   !/^(?:一|两|三|几)?(?:个|件|支|条|块|根|把|张|枚|本|盒|包|瓶|套|双|片|袋|顶|卷|幅|台|盏|副|对|份|只|杯|颗|罐)/u.test(first.slice(action?.length))))return false
  return !!action&&evidenceWords(first.slice(action.length)).length>0
 }
 // A subtype may share only part of the category. In that case also
 // require the answer to repeat the action immediately before the slot.
 return first.includes(focus.category)||first.startsWith(focus.stem.at(-1))&&
  [...focus.category].some(ch=>!/[子儿的]/u.test(ch)&&first.slice(1).includes(ch))
}

// Count matches before examining the delivery. A missing, withdrawn or
// unhelpful reply must never make a competing request look unique.
export function focusedReply(focus,pool){
 const hits=pool.filter(row=>matches(focus,row.t))
 if(hits.length!==1)return {abstain:true}
 const {i,t,a}=hits[0]
 // Check newer requests even when a revised question is worded differently
 // and its own reply is unavailable. A prior suggestion cannot replace it.
 for(const other of pool)if(other.i>i){
  const changed=other.t
  if(/作废|改成|改用|不算|说错|取消|弄错|别照|改主意|重新来|推翻|别用|不要了|更正/u.test(changed))return {abstain:true}
  if(focus.kind==='choice'&&changed.includes(focus.category)&&
     changed.includes(focus.stem.slice(0,-1))&&/[?？]|哪|什么|改/u.test(changed))return {abstain:true}
 }
 if(audience.test(t)||instruction.test(t)||indirect.test(t)||!supports(focus,a))return {abstain:true}
 return {indices:[i]}
}
