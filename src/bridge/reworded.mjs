// Resolve ordinary rewordings of a specific historic utterance. A match
// has to identify a single original speaker turn before considering whether
// it has an answer. Salience never rescues a missing or revoked answer.
import {body,norm} from './subject.mjs'
import {asksQuestion} from './request-scope.mjs'
import {avoidCallback} from './daily.mjs'
import {fitsDescription} from './reported-phrase.mjs'
import {evidenceType} from './turn.mjs'
import {acknowledgment,audience,instruction,samePeriod,calendar} from './transcript.mjs'
import {spokenForm,content,anchors,hasAnchors} from './value-anchors.mjs'
const chunk=new Intl.Segmenter('zh',{granularity:'word'})
const nonTopic=/^(?:现在|目前|关于|有关|这里|当时|当初|刚才|之前|以前|这回|那回|上回|那条|这个|那个|这件|那件|那种|那个|哪种|就是|怎么|如何|为什么|什么|到底|多少|时候|哪儿|哪里|谁的|是不是|可不可以|能不能|可以|那个|那会|我说|我讲|刚刚|帮我|昨天|今天|早上|晚上|中午|下午|我们|那个|好了|这个|最后|东西|晚点|先后|用什么|来着|一次|原话|原句|那句|记得|提过|事情|对话|回复|回答|看看|想想|内容|然后|哪天|问题|找找|为什么|如果|需要|说过|之前|用了|候选|那个事)$/u
const prefix=/^(?:那个|这个|这件|那件|那种|关于|有关|我的|给你|帮我|跟你|和你|一下|你的|我在|一个|说过|问过|当时|原来|对于|以前|之前|前面|上回|当初|上次|那次|还记得|刚刚|刚才|把|给|问|说|想|去|聊|的|我)+/u
const strip=t=>spokenForm(t).replace(prefix,'').replace(/(?:该怎么办|怎么办|怎么弄|怎么做|怎么用|怎么|啥|的事儿?|那个事儿?|的话题|的东西|的问题|的事情|那个|那件|问题|当时|来着|用什么|是啥|说的|这件事|的)+$/u,'')
const canonical=t=>content(t)
 .replace(/怎样|咋样?|如何/gu,'怎么').replace(/啥/gu,'什么')
 .replace(/搁|摆/gu,'放').replace(/挑/gu,'选').replace(/碰面|会面/gu,'见面')
 .replace(/取名|起名字|起个名/gu,'起名').replace(/那会儿|那时/gu,'当时')
 .replace(/先前|之前/gu,'以前')
const neg=/(?:没有|并非|不是|不再|从没|取消|没|未|别|不愿|不想|不打算|不买|不许|不需要|不曾|作废)/u
const blocker=/转述|复述别人|据说|听说|问我|假设|比如|要是|如果|举例|开玩笑|替我|打算让你|帮我写|想让你|语法|翻译|改写|不要|别翻|[「“『"‘]/u
const ordinary=/^(?:在|用|从|跟|有|个|点|再|时|发|想|是|我|你|他|她|那|这|给|了|的|怎么|什么|谁|哪|吗|吧|咱|谁|上|下|前|后|好|说|答|回|请|去|做|能|要|很|还|和|着|呢|也|就|最|问|又|过|来|让|会|就|别|好|没|对|把|得|一下)$/u
// Collect words, ordered adjacent pairs and their positions separately.
// No list of scenario names, objects or expected answers is used.
function lex(t){
 const clean=canonical(t).replace(/⟨[^⟩]+⟩./gu,' ').replace(/[^\p{L}\p{N}]/gu,' ')
 const groups=[...chunk.segment(clean)].filter(m=>m.isWordLike&&!nonTopic.test(m.segment)&&!ordinary.test(m.segment))
 const words=new Set(groups.map(m=>m.segment).filter(k=>k.length>=2))
 const characters=new Set(groups.map(m=>m.segment).join(''))
 const pairs=new Set()
 for(const g of groups){
  for(let i=1;i<g.segment.length;i++){
   const pair=g.segment.slice(i-1,i+1)
   if(!nonTopic.test(pair))pairs.add(pair)
  }
 }
 return {clean,words,characters,pairs}
}
function score(hint,t){
 const text=canonical(t)
 const target=lex(text)
 const words=[...hint.words].filter(k=>text.includes(k))
 const pairs=[...hint.pairs].filter(k=>text.includes(k))
 const chars=[...hint.characters].filter(k=>target.characters.has(k))
 const covered=chars.length/Math.max(hint.characters.size,1)
 const exact=new Set([...words,...pairs].join('')).size
 const weight=exact*2+words.length+.5*(chars.length-exact)+covered
 return {weight,covered,exact,chars:chars.length,words:words.length,pairs:pairs.length}
}
export function restatement(raw,req,spec,described){
 if(described)return {...described,active:true}
 if(!raw||spec||raw.length>108||req?.cue||req?.edge||req?.omit||req?.ordinal||['unique','promise','double'].includes(req?.type))return
 const s=spokenForm(raw)
 if(audience.test(s)||instruction.test(s)||blocker.test(raw)||avoidCallback(raw)||
   /^(?:如|假)|倒数|第[二三]|上上|哪两|分别|一起|两次|几次|昨天和|打错|改问|哪个字|之前那版|之前的版本|(?:不|没)(?:是|要|曾|用|再|对)|口味|叫我|喜好|最喜欢|进度|刚发的图/u.test(s))return
 const phrase=/(?:聊到|谈到|说到|问到|提到过|提到|谈过|关于|有关|聊过|跟你聊|向你问|请教|咨询|问过|说过|问|说|讲|聊)(.{2,27}?)(?:这件事|那件事|这事儿?|那事儿?|那回|的时候|那时候|那一?次|那会儿?|[，,]|时你|你当时|你刚|你是怎么|你的|原话|原文|的那句|那句话|那句|的那条)/u.exec(s)
 if(!phrase||!/我|给我|你|自己的/u.test(s))return
 const owner=/原[句文话]|完整|整句话|那句|哪句|我.{0,12}怎么(?:问|说|发|讲)/u.test(s)
 const bot=/你.{0,14}(?:怎么|咋|如何)?(?:回[的了我答复]|答[的了我复]|建议|推荐|说的|提议|给[的我])|你.{0,8}(?:怎么|咋|如何)(?:答|回|说|接)/u.test(s)
 if(!bot&&!owner)return
 if(!/[?？]|怎么|咋|如何|再[说贴念发问读翻]|原[文句话]|记不清|忘了|哪[条句]|什么|啥/u.test(raw))return
 const stem=strip(phrase[1])
 if(stem.length<2||nonTopic.test(stem)||/问你|原[文话]|消息|那条|那句|第[一二三]|[“「『"]/u.test(stem))return
 const outer=s.replace(phrase[1],'')
 const when=calendar(outer)
 if(when===false)return
 return {stem,token:content(stem),amounts:anchors(stem),role:bot?'reply':'own',when,short:/刚才|刚刚|方才/u.test(outer),
  edge:/第一次|首次|头一回|最早/u.test(outer)?'first':/最后一次|最近一次/u.test(outer)?'last':null,question:/问|请教|咨询/u.test(phrase[0].slice(0,3))}
}
export function chooseReworded(info,mine,replies,usable,pair,at){
 if(!info||!info.stem||info.stem.length>32)return
 const topic=strip(info.stem)
 const hint=lex(topic)
 if(!topic||nonTopic.test(topic)||hint.characters.size<2&&!info.amounts?.length)return
 const period=mine.filter(e=>e.at<at&&at-e.at<=(info.short?1800000:180*86400000)&&samePeriod(e.at,at,info.when))
 if(period.length>240)return
 const options=[]
 for(const e of period){
  const text=body(e)
  if(!text||!fitsDescription(info,text)||!hasAnchors(text,info.amounts))continue
  if(info.question&&!asksQuestion(text))continue
  if(/原话|原句|原文|你当时.{0,8}(?:怎么|咋|回)|我(?:问|说).{0,18}那次.{0,8}你/u.test(text))continue
  const s=score(hint,text)
  if(!s.chars)continue
  if(neg.test(info.stem)!==neg.test(text))continue
  options.push({e,s,allowed:usable(e)&&!blocker.test(text)&&!evidenceType(text)&&!avoidCallback(text)&&!acknowledgment(text)})
 }
 const bySupport=options.sort((a,b)=>b.s.weight-a.s.weight)
 if(!bySupport.length)return
 const [top,runner]=bySupport
 // Two independent lexical anchors, a complete identifying phrase, or
 // an exact quantity plus corroborating content can support a paraphrase.
 const solid=row=>{
  const {chars,words,exact,covered}=row.s
  return exact>=4&&covered>=.54||words>=1&&exact>=3&&covered>=.68||
    chars>=4&&exact>=2&&covered>=.75||!!info.amounts?.length&&chars>=2&&covered>=.44||
    covered===1&&chars>=2&&exact>=2&&canonical(body(row.e)).includes(canonical(topic))
 }
 if(!solid(top))return
 let chosen=top
 if(runner){
  const tied=bySupport.filter(x=>solid(x)&&top.s.weight-x.s.weight<1.8)
  if(tied.length>1){
   if(!info.edge||tied.some(x=>!x.allowed)||new Set(tied.map(x=>x.e.at)).size!==tied.length)return
   tied.sort((a,b)=>a.e.at-b.e.at)
   chosen=info.edge==='first'?tied[0]:tied.at(-1)
  }else if(!solid(runner)&&top.s.weight-runner.s.weight<1.5)return
 }
 if(!chosen.allowed||options.some(x=>x!==chosen&&x.e.at===chosen.e.at))return
 const source=chosen.e
 if(info.role==='own')return {events:[source],role:'own'}
 const links=replies.filter(x=>x.replyTo===source.id)
 if(links.length!==1||pair(links[0])!==source)return
 return {events:[source,links[0]],role:'reply'}
}
