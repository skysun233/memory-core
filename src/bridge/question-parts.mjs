// Separate the speaker, subject and admissibility of each question.
// The caller supplies verified utterances only. No database access.
import {ordinaryEvidence,threadLinks,evidenceWords} from './event-frame.mjs'
import {acceptMissingAnswer} from './answer-support.mjs'
const clean=v=>v.normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]/gu,'')
const outside=/工单|设置|发给|转发|他人|别人|别的群|其他群|代我|同名|替我发|同事|同学|朋友|群友|转告|[他她](?:的|们|想|问|选)|给谁|谁[拿接发回说提做问]|送达|收到没|我是谁|记忆|照片|图片|好感|分工|负责|交接|接手|任务|承诺|答应|假装|假设|假如|要是|举例|仿写|重写|润色|翻译|猜猜|猜一下|你觉得|帮我想|帮我编|帮我写|写一[段句篇封]|你应该|不要查|别找|不用查|别翻|别说|不要提|别提|撤回|忘掉|别记|如何做|该怎么|求建议|想听建议|有没有人/u
const positions=/上一[句条轮回次]|上上一?|前一[轮句条回]|倒数|前[两三四][轮句条次]|第[一二三四五六\d][轮个次条回]|后一[轮条句]|那两[轮句次条]|刚问|刚回|更早一|刚发|又回了|紧接|问完第|一共几次|再上一|连着|逐字|原封不动|一字不|照原样|原[句文话]|一整[句条]|第几次|第一回|头一回|上个[月周]|昨天|今天|前天|周末|周[一二三四五六日天]|上周|月初|星期|这周|[年月日]前|明早|明天/u
const reply=/(?:你|您|助手)(?:当时|那时|之前|上次|刚才|后来|原先|还|本来|最后|先前|最初|起先|一开始|前面|后面|前几天|那天|最早|曾经|给我|给|对我|跟我|帮我|替我|是|在群里|又|都){0,4}.{0,22}?(?:提(?:了|的|过|议|到)|劝|答|选|推[荐了的]|回(?:了|复|答|我|的|过)|建议|指的|支(?:的招|招)|出的|让我|教|叫我|排的|拿的主意|意见|推荐|说(?:了|的|过|是|要|我|该)|想(?:的|过|了|让|到)|拟的|画的|用的|定的|挑的|取的|选的|怎么[答回说]|给我的)|回答我|跟我说过/u
const own=/(?:我|俺).{0,25}(?:提|选|挑|说|告诉|讲|写|留|买|放|改|用|安排|定|喜欢|叫|准备|约|拿|打算|报|记录|最爱|起的|画|想到|带|决定|印的|习惯|是啥|是什么|哪|几[点个件盒支张]|多少|哪|来着|什么|啥)/u
const ask=/[?]|什么|啥|哪|几[个天袋条点句份本包块次张瓶号件]|多少|多长|多久|如何|怎么|咋|来着|能告诉|想知道|记不清|回想|想不起|告诉我|还有呢|再说说|找一?下|列出来|分别/u
const past=/当时|上次|之前|那[回天时次]|先前|原来|当初|刚才|记得|忘了|回想|曾经|[选想说]过|说的|给的|答的|推荐|出的主意|建议的|选的|我选了|定了|留的|我给|我跟|我在|你给|定的|提过|我让|我报|我最|后来|来着|前面|我那|那[个件次盒套张份条对回位本只页种段]|那一[个次张条]|怎么说|约的|我说|你说|我挑|你挑|我用|你用|叫啥|你让我|你提到/u
const split=/[?;。!]+|,(?=还有|另外|对了|顺便|再问|然后|以及|也想|那|再说|第二件|我呢|你呢|我当时|你当时|我之前|你之前|你给|我给|你说|我说|再想|也帮)|(?<=来着|什么|呢|多少|哪种|哪儿|几[个点]|啥|颜色|哪款)(?=另外|还有|以及|然后|顺便)/u
const noise=/^.{0,9}(?:别的|随手|假如|假设|听说|大概|想象|如果|也许|可能是|别人|同名|说着玩|举例|朋友|不记得|不是我|有人说|同学说|不确定|猜猜|我猜|会不会|好像|听人说|有印象吗|有没有|应该是|不是说)/u
const doubt=/(?:你|您).{0,26}(?:觉得|还记得|建议什么|怎么看|给点建议|能不能|是不是|有没有)|[?？]|哪种好|哪[一种个]|行不行|要不要|用什么|放哪里|还是.{0,10}合适|想问|我想知道|怎么选|怎么做|什么样|有什么推荐|能帮我|多大合适/u
const change=/改口|换成|改成|改为|换到|改叫|新决定|取消|说错|作废|更正|算了|不是.{1,8}是|记错|不算|打错|算错|换了|别用了|重新选/u
function speaker(q){
 const core=q.replace(/(?:麻烦|请)?你(?:还|是否还|是不是还|可还)?(?:记不记得|记得|能不能|可不可以|想得起|帮我查|帮我找|知道|帮我看|能想起来)/gu,'')
  .replace(/(?:我|俺)(?:当初|那天|后来|上次|刚才|当时|之前|先前|在群里|还|最后){0,3}(?:跟|和|对|告诉|向|给)你(?=说|讲|提|报|写|聊|发|定|选|说过)/gu,'我')
 if(reply.test(core)&&!/(?:我|俺)(?:当时|之前|上次|那天|后来)?(?:告诉|对|跟|向|让)你|你(?:还|是否|可)?记得我|我的[回答]/u.test(core))return 'reply'
 if(own.test(core))return 'own'
}
export function pairedRequest(raw){
 if(typeof raw!=='string'||raw.length<16||raw.length>180||!ordinaryEvidence(raw))return
 const s=clean(raw)
 if(outside.test(s)||positions.test(s)||/[「『“"”’」』]|^[#/@!]|前后|各自|两次|两轮|最新|最初|那一轮|每次|后来.{0,6}变了/u.test(s))return
 const segments=s.split(split).map(x=>x.replace(/^(?:再问个?|还有|另外|对了|顺便|第二[问个]|以及|然后|[,]){0,3}/u,'')).filter(Boolean)
 if(segments.length!==2)return
 const parts=segments.map(t=>({text:t,role:speaker(t)}))
 if(parts.some(p=>!p.role||p.text.length<5||!ask.test(p.text)&&!/[吗呢呀]$/u.test(p.text)))return
 if(parts[0].role===parts[1].role&&!/[?;。!]|还有|另外|以及|再问|第二[问件]|也帮|顺便/u.test(s.slice(0,-1)))return
 if(!past.test(s)||parts.some(p=>!evidenceWords(p.text).length))return
 return {parts}
}
function findPart(part,rows){
 const ranked=[]
 for(const [j,item]of rows.entries()){
  if(!item||!item.text)continue
  const t=clean(item.text)
  const lead=threadLinks(part.text,t)
  if(!lead.common.length||lead.letters<2||noise.test(t))continue
  let score=lead.score
  if(part.role==='reply'){
   if(item.answer){
    const b=threadLinks(part.text,clean(item.answer))
    if(b.common.length)score+=Math.min(6,b.score/2)
   }
   if(doubt.test(t))score+=1
  }else if(doubt.test(t))continue
  ranked.push({j,score})
 }
 ranked.sort((a,b)=>b.score-a.score)
 const best=ranked[0]
 if(!best||ranked.length>1&&best.score-ranked[1].score<4)return
 const hit=rows[best.j]
 if(part.role==='reply'&&!hit.answer)return
 if(rows.some((row,i)=>row&&i>best.j&&change.test(row.text)))return
 return best.j
}
export function partsResult(req,rows){
 if(!req||req.parts?.length!==2||!rows?.length||rows.length>60)return
 const slots=req.parts.map(part=>findPart(part,rows))
 if(slots[0]!=null&&slots[0]===slots[1]&&req.parts[0].role===req.parts[1].role)return
 return slots.map((slot,i)=>({slot,role:req.parts[i].role}))
}
export const partHint=(parts)=>parts.map((p,i)=>(i?'第二问':'第一问')+'核对'+(p.role==='reply'?'助手当时已送达的回复':'本人自己的说法')+
  (p.slot==null?'，没有可核实的对应材料':'，见记录'+(i+1))).join('。')+'。请分开回答，有证据的部分照常答。每份材料只支持对应的一问。不用另一问、他人说法或提问本身填补缺失，不猜具体内容。'
const missing=/不[太]?(?:确定|清楚|知道|记得|好说|敢说|能确认|能核实)|没(?:有|法|能|看到|找到|查到|对上|印象|把握|查着|看见|搜到|记清|核实|记录|线索|证据|找着)|无法|不详|想不起|记不清|记不住|说不准|不能确定|找不到|查不到|核实不了|想不起来|忘了|无法核对|缺(?:乏|少)|线索|关键词|能再|能不能再|补充|提醒我|有印象吗/u
export function acceptPieces(selection,draft){
 if(!selection?.parts||draft==null)return true
 if(typeof draft!=='string'||!draft.trim())return false
 if(selection.parts.every(x=>x.slot!=null))return true
 if(selection.parts.every(x=>x.slot==null))return acceptMissingAnswer(selection.question,draft)
 return missing.test(clean(draft))&&!/(?:猜|估计|好像|八成|可能|大概|印象里)(?:是|叫|就|选)|我记得.{0,9}(?:两件|都)|肯定是|一定是|我保证|绝对是|就是那/u.test(draft)
}
