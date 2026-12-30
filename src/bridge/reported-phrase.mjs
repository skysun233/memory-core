// Recover a descriptive phrase between an explicit author's speech verb
// and a request for the words or the delivered reply. Never fuzzy-match a
// quotation. Keep time words *inside* a phrase distinct from time of speech.
import {norm,body} from './subject.mjs'
import {asksQuestion} from './request-scope.mjs'
import {calendar,samePeriod,acknowledgment,audience,instruction} from './transcript.mjs'
import {avoidCallback} from './daily.mjs'
import {evidenceType} from './turn.mjs'
import {spokenForm,content,anchors,hasAnchors,typedLiteral} from './value-anchors.mjs'
const banned=/如果|没说|没提|假设|转述|听说|据说|假如|并非|否认|不要|别给|不用|不必|无须|改写|润色|翻译|日译|英译|举例|模拟|帮忙写|上上|倒数|分别|第[二三四五六七八九十]|前一句|上[一条句]|撤回|曾经说过几次/u
const before=/(?:我|咱)(?:第(?:一|1)[次回]|头一[次回]|首次|最[早先](?:一[次回])?|最[后近晚]一[次回]|在?群里|在?群聊中?|方才|刚刚|刚才|之前|前头|前面|当初|先前|上次|曾经|上回|昨天|今天|本人|自己|跟你|向你|对你|给你|当时){0,4}(问你|问过|提到|讲过|说过|问|说|讲|写|提过|聊过|发过)(?:了|过)?(.{2,24}?)(?:(?:的)?(?:那(?:件事|事儿?|回|次|句|条|段|会儿?)|原[文句话]|原[本来]的[话句]|的时候|时的|时你)|你(?:当时|刚才|刚刚|那时|那会儿?|刚|咋|怎么|回|答))/u
const filler=/^(?:在哪|什么|怎么|哪一|一下|东西|事情|哪[种次句条]|的是|没什么|过的|那时|这样|当时|上次|之前|首先|我们|消息|问题|名字|原话|内容|哪个|那条|那个|啥事|那件事|那个问题|最后|一件事|话题|过什么|第一|最早|先前|最后一次|给你|你|这回|几句|一次|当初)$/u
export function describedRequest(raw,req,spec){
 if(!raw||raw.length>104||spec||req?.ordinal||['double','unique','promise'].includes(req?.type)||
   /[“「『"‘”」』’]/u.test(raw)||avoidCallback(raw))return
 const s=spokenForm(raw)
 if(audience.test(s)||instruction.test(s)||banned.test(s))return
 const m=before.exec(s)
 if(!m)return
 const stem=m[2].replace(/^(?:你的|你|一下|关于|有关|过的)/u,'').replace(/的$/u,'')
 if(!stem||stem.length<2||stem.length>18||filler.test(stem)||/时候|说过|问过|原话|原文|哪句|那句|的那|给我|记得|上次|回我的/u.test(stem))return
 const end=s.slice(m.index+m[0].indexOf(m[2])+m[2].length)
 const bot=/你.{0,10}(?:怎么|咋|如何)?(?:回|答|说的|回应)|你的原(?:回答|回复|话)|你(?:当时|刚才|那会儿?)?的建议/u.test(end)
 const words=/原[文句话]|整[句条]|那[句条段].{0,16}(?:怎么|咋|贴|翻|说|讲|找|发|读|念|复述)/u.test(end)
 if(!bot&&!words)return
 if(bot&&/我怎么回|我回你|我要我|我的回答|我自己的/u.test(end))return
 const outer=s.slice(0,m.index)+s.slice(m.index).replace(m[2],'')
 const when=calendar(outer)
 if(when===false)return
 const first=/第(?:一|1)[次回]|头一[次回]|首次|最[早先]/u.test(outer)
 const last=/最[后近晚]一[次回]/u.test(outer)
 if(first&&last)return
 const edge=first?'first':last?'last':null
 const token=content(stem)
 if(token.replaceAll('#','').length<2)return
 const amounts=anchors(stem)
 return {token,stem,edge,amounts,role:bot?'reply':'own',question:m[1].startsWith('问'),when,short:/刚才|刚刚|方才/u.test(outer)}
}
// The same constraints also apply to a later paraphrase search. Without
// this, a matcher could reject "13" but pick it again for sharing the noun.
export function fitsDescription(info,text){
 if(!info)return true
 const t=content(text)
 if(info.question&&!asksQuestion(text))return false
 if(/问我|向我提问|我(?:没|并没有|不曾|从未)(?:说|问)|[「“『"]|(?:转述|代问|据说|听说|假设|举例)/u.test(text))return false
 const index=t.indexOf(info.token)
 if(index>=0&&/(?:没|未|没有|不|不再|并非|取消|放弃|别|不要|拒绝)(?:再|继续|打算|考虑|准备|去)?$/u.test(t.slice(0,index)))return false
 if(info.amounts.length){
  if(!hasAnchors(text,info.amounts))return false
 }
 return true
}
export function literalCue(text,clue){
 const t=norm(text)
 if(!clue||!t.includes(clue))return !clue
 // When the clue begins with a specific quantity, a substring of a
 // larger number cannot be counted as another occurrence of it.
 if(/^[零一二两仨三四五六七八九十\d]+[个张台件组人页条位段层本只支份米套点分时秒天盒包次瓶把]/u.test(clue)){
  return typedLiteral(text,clue)
 }
 return true
}
export function chooseDescribed(info,mine,replies,usable,pair,at){
 const options=mine.filter(e=>e.at<at&&at-e.at<=(info.short?1800000:180*86400000)&&samePeriod(e.at,at,info.when))
 const hits=[]
 for(const e of options){
  const t=body(e)
  if(!content(t).includes(info.token))continue
  if(!fitsDescription(info,t))continue
  if(!usable(e)||evidenceType(t)||avoidCallback(t)||acknowledgment(t)||/听说|据说|假设|如果|举例|代发|不算|不是我的|别人说|别人的/u.test(t))return false
  if(describedRequest(t))continue
  hits.push(e)
 }
 if(!hits.length)return
 if(!info.edge&&hits.length!==1)return false
 const anchor=info.edge==='first'?hits.at(-1):hits[0]
 if(hits.some(x=>x!==anchor&&x.at===anchor.at))return false
 if(info.role==='own')return {role:'own',events:[anchor]}
 const sent=replies.filter(e=>e.replyTo===anchor.id)
 if(sent.length!==1||pair(sent[0])!==anchor)return false
 return {role:'reply',events:[anchor,sent[0]]}
}
