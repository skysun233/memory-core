// Only explicitly requested single-event lookups. The source set is supplied
// by memberRecall after its normal actor, visibility and time checks.
import {extractQualifiers,resolveQualifiers} from './evidence-qualifiers.mjs'
import {calendar,samePeriod} from './transcript.mjs'
import {asksQuestion} from './request-scope.mjs'
import {body} from './subject.mjs'
const goal=/原[文话句样]|那(?:一|整)?[条句]|怎么(?:说|发|写|问)的|完整.{0,3}[话句]|一字不改|[答回]复|[回答]我的|[回答]了我|建议我|教我|教的|推荐过|说的是什么/u
const known=/我(?:提|说|讲|聊|问|报|给|把|将|做|定|取|调|写|刚|在|打|标|安排|拿|选|准|画|剪|设|排|发|想|已经|核对|挑|上|刚才|之前|上次|曾经|当时|确认|那时|记得)|刚才|之前|当时|上次|还记得|我那|我[印挑买留借寄编]的|最后|最终|定稿|核对|重新量|来着|那[条次句回]|[试剪设排选定放收换装挂做烤搬提带配]了/u
const excluded=/主要|重点|任务|验收|计划|记忆设置|偏好设置|好感度|亲密度|心情指数|心情如何|羁绊值|上条消息|上一条|前一条|上句话|上轮|刚刚那|更正|最[早先初]|最初|改口|也许|假如|原先|最近那|是不是你|代查|帮我问|帮我写|想象|假设|如果|复读|照着写|单举|举个例|翻译|帮我改|怎么做才|怎么才|帮我想|要不要|你觉得|该怎么|应该|还是想|不是问|算不算|还可以|好不好|顺口|好看吗|自然吗|合理吗|翻一下字典|哪有|我们|咱们|他们|她们|你们|别人|其他人|你是|谁负责|接手|什么人|谁说|谁提|谁问|谁讲|说我|我的朋友|人家|不许|不必|别再|不要查|隐私|群友|先不要|发照片|哪张照片|这张照片|看照片|图片|文件|群号|昵称|口令|账号|密码|转发给|帮我发|原图|承诺|答应|哪一轮|第.{1,5}[次轮条句回]|(?:上上|倒数|前一|后一|紧跟|紧挨|接着|两[轮条句回]|那两|再上一|更早一|跨天)|轮次|第一次|最后一次|(?:在|从).{1,23}之后.{0,25}之前/u
const count=/什么[图类材花]|多[粗长厚宽高大深短远]|几[层条扇]|做什么|用什么|清理什么|多少|多[长短厚高粗深宽远久]|星期几|周几|几[点号月份个只支袋张本架盏件米箱行列页枚场份盏套组卷瓶块节班趟分钟小时天人款位根片回辆杯]|几$|什么时候|哪[天个一儿里]|哪种|什么[样色形地]|哪里|哪儿|什么[容地]|什么.{0,3}(?:色|布料|比例)|哪(?:边|侧)|什么地方|是什么|干什么|什么用/u
const content=/什么|多[长宽粗厚深短远]|容量|字号|尺寸|页边距|直径|长宽|比例|配比|数量|数字|是多少|多大|多长|多高|几[个支条]|几号|哪[里天种个]|星期几|用途|多少|哪儿|什么[尺颜图形位]|什么.{0,2}色|多久/u
const previously=/重新量|重新测|重测|给.{2,14}(?:配|加|选|挑|买)的|我(?:交代|留着|安排|排在|排到|准备|说|自己|做|用|给|报|将|定|挑|问|带|把|剪|拿|刚刚|刚才|发|亲手|亲口)|之前|上次|刚才|刚刚|说过|还记得|我提|我问|我答|我说|(?:我|我刚|我刚才).{0,20}(?:了|过|的)|(?:换|剪|选|调|装|定|留|挂|烤|放|收|给|搬)了|最终|确认|核对|定稿|提到|原[句话文]|那[次条句]|来着/u
export function qualifyingRequest(raw,{req,spec,dialogue,described,topic}={}){
 if(typeof raw!=='string'||raw.length>180)return
 const q=raw.normalize('NFKC').replace(/\s+/gu,'')
 if(q.length<7||excluded.test(q)||/^[!#/>【\[]/u.test(q)||/[?].{2,}[?]/u.test(q))return
 if(!/(?:什么|啥|哪|多少|多高|多长|多久|几[^\s]|怎么|为什么|告诉我|原样|一字不|原[文话句]|[?]|[么呢吗呀]$)/u.test(q))return
 if(!known.test(q)&&!previously.test(q)&&!/重新量|重新测|重测/u.test(q))return
 if(/(?:刚刚?|刚才|方才|刚刚才)(?:说|提|问|约|决定|谈|讲|选)?/.test(q)&&!/我(?:刚|上|先前|当时|在|做|定|选|说|提|问|写|讲|把)|你(?:说|刚才|当时|回|答|建议|教我)|原[话文句]|那[条句]|来着.{0,4}我/u.test(q))return
 if(/(?:之前|昨天|今天|刚才|上次|当时|先前)?(?:说|问|提|讲|写|发|我).{0,12}[「『“"‘].{1,80}[」』”"’](?:时|的|那|[,。]){0,3}(?:完整|那[次句条]|我|你|原[文话句]|怎么|到底|当时)/u.test(q)&&
  !/\d|(?:型号|数量|尺寸|单位|精确|小数)/u.test(q.replace(/[「『“"‘].*?[」』”"’]/gu,'')))return
 if(req?.ordinal||req?.edge||req?.omit||req?.type==='double'||req?.type==='promise'||dialogue?.seq>1||topic?.first||described?.edge)return
 // An embedded quotation in an explicit transcript request is an
 // anchor as a whole. Its digits and words are not separate conditions.
 const outside=q.replace(/[「『“"‘][^」』”"’]{1,160}[」』”"’]/gu,'·')
 if(outside!==q&&!/(?:还有|还说|还要|还写|以及|写成|写作|同时|并且|空一|不含|不带|也提|也有|还提|同时含|还得)/u.test(outside)&&!/\d|几[斤个件毫米号千克]|规格|数[量字值]|单位|尺寸|型号|第[一二三四五六七八九十]|直径|多[长宽粗高深厚]|挑出|选出/u.test(outside)&&
    (/怎么[问说写发讲]|我记得|那次|我那次|自己写|上次我|原样|那会儿|怎么[答回]|连起来|那句话|写着|整条|整句|整段|原[文句话]|那段|你回了我|你答了我|对一下|我当时|想看|我就记得/u.test(outside)))return
 const quoted=goal.test(q)&&/原[话文样句]|那[句条回次]|那整句|怎么[问写发说]的|完整|照原|一字不/u.test(q)
 const assistant=/(?:你|助手).{0,20}(?:答|回|建议|推荐|教我|支招|说的|给我.{0,5}意见)|给我的[答回]/u.test(q)&&!/只[引用贴看复述]{1,2}我|我的回答/u.test(q)
 const mode=assistant?'reply':quoted?'quote':'fact'
 if(mode==='fact'&&(!count.test(q)||!previously.test(q)||!content.test(q)&&!known.test(q)))return
 if(mode==='fact'&&!/我|重[新测]|最后|最终|定稿|确认|实际|选定|核对|来着|(?:给|那|这).{1,14}(?:配|加|选|挑|用)的/u.test(q))return
 if(spec&&['schedule','drink','taste','address','interview'].includes(spec.kind)||spec?.implicit)return
 if(mode!=='fact'&&/(?:我|你)(?:昨天|今天|前天|今早|昨晚|早上|下午|晚上)(?:在群里)?(?:问|说|提|回复|讲|聊|发)/u.test(q))return
 const info=extractQualifiers(q,{mode})
 if(!info)return
 // Repeating the request once does not constrain a count in its
 // content. Quoted anchors and follow-ups that do not include a physical
 // measurement are resolved by the transcript index, including negation.
 if(mode!=='fact'){
  const semanticNumbers=info.values.filter(v=>!/(?:次|遍|轮|回|句|条|班)$/u.test(v.unit)||/第|每天|一共|每人|总共|加起来/u.test(v.clause))
  const quotation=info.literals.length&&!semanticNumbers.length&&!info.heads.length&&
    (req||dialogue||topic)&&!/[0-9]|型号|数[值字量]|规格|尺寸|单位|小数|几号箱/u.test(q.replace(/[「『“"‘].*?[」』”"’]/gu,''))
  const procedural=!semanticNumbers.length&&!info.heads.length&&!info.literals.length&&info.values.length
  if(quotation||procedural)return
  if(!info.heads.length&&!info.literals.length&&semanticNumbers.length&&semanticNumbers.every(v=>/^(?:个|张|只|条)$/u.test(v.unit))&&
     /请你挑|问过|漏了|再问|你给的原话|你原话|漏掉|再贴|再找|再查|重说|重问|重复|那一轮/u.test(q))return
 }
 const material=info.terms.filter(x=>x.length>=2&&!/那[句条]|回复|原话|当时|原文|原样|现在|哪个|请问|刚才|上一|上次|帮我|提到|回忆/u.test(x))
 const named=info.literals.length>0
 if(!material.length&&!named&&!info.values.length)return
 if(!material.length&&named&&req?.cue&&!info.values.length&&mode!=='fact')return
 if(mode==='fact'&&(info.slot.type==='detail'&&!info.slot.verb&&!info.heads.length||
    /主要|明天|后天|昨天|以前|原来|哪个项目|更正|更改|取消/u.test(q)&&!content.test(q)))return
 // Leave unconstrained paraphrases to the normal semantic and incident lookup.
 if(mode!=='fact'&&!info.values.length&&!info.literals.length&&!info.heads.length&&
  !/(?:别|不许|不要|不能|没有|禁止|拒绝|不想).{1,24}那[句条]|(?:必须|务必|严格).{0,30}(?:原话|原文)/u.test(q))return
 const dateText=q.replace(/哪一?(?:天|日|月|号|点)|星期几|周几|几[月日号点]|第[一二三四五六七八九十\d]+[季集部]|\d+(?:\.\d+)+|\d{1,2}:\d{2}|\d+号(?=[箱架牌柜桌座线门盒桶袋车])/gu,'')
 const when=calendar(dateText)
 if(when===false)return
 return {info,when,recent:/刚才|方才|刚刚|我刚[提说报讲发]/u.test(q)}
}
export function oneQualified(request,{records,replies,usable,pair,at}){
 const {info,when,recent}=request
 const scoped=records.filter(e=>samePeriod(e.at,at,when)&&(!recent||at-e.at<=1800000))
 if(!scoped.length||scoped.length>240)return
 // An unavailable input cannot be used to infer uniqueness.
 if(scoped.some(e=>!usable(e)))return
 const i=resolveQualifiers(info,scoped.map(body))
 if(i==null)return
 const event=scoped[i]
 if(info.question&&!asksQuestion(body(event)))return
 if(scoped.some(e=>e!==event&&e.at===event.at))return
 if(info.mode==='fact'&&scoped.some(e=>e.at>event.at&&/(?:改成|改口|换成|不算|说错|作废|取消|纠正|更正|重新|不是|撤回|算了|改掉|定下来|别用|其实是)/u.test(body(e))))return
 if(info.mode!=='reply')return {role:info.mode==='fact'?'fact':'own',events:[event]}
 const answers=replies.filter(e=>e.replyTo===event.id)
 if(answers.length!==1||pair(answers[0])!==event)return
 return {role:'reply',events:[event,answers[0]]}
}

// Existing dedicated routes can understand a location expressed obliquely
// and can track changed plans. A fallback cannot turn an unknown value
// into a settled answer or exchange physically different objects.
export function inconsistentFact(info,selection,records){
 if(!info||info.mode!=='fact'||!selection?.used?.length||
    selection.used.length!==1||selection.used[0].kind==='self'||selection.schedule||selection.proof?.length)return false
 const original=body(selection.used[0]).normalize('NFKC').replace(/\s+/gu,'')
 if(/没(?:想好|确定|定|有定|有确认|核实|量过|看清)|还没|待定|不确定|空着|占位|没弄清|不知道|作废|未(?:确定|核实|决定)|取消|放弃/u.test(original)&&
    !/(?:之前|曾经|那时|原来|最早|以前)/u.test(info.stem))return true
 if(info.literals.some(t=>!original.includes(t)))return true
 if(info.slot.type==='amount'&&info.slot.unit&&!original.includes(info.slot.unit))return true
 const key=info.terms.at(-1)
 if(key&&key.length>=2&&!original.includes(key)){
  const tail=key.slice(-2),prefix=key.slice(0,-1),other=key.slice(1)
  if(key.length>=3&&(original.includes(other)||original.includes(prefix))&&
    !/(?:[放收挂捆绑转]到|以前|昨天|之前|从前|曾经)/u.test(info.stem))return true
  const terms=info.terms.flatMap(t=>Array.from(t).slice(1).map((_,i)=>t.slice(i,i+2)))
  if(records.length>=2&&!terms.some(w=>original.includes(w))&&!original.includes(tail)&&
     !/[你他她]|哪[边侧]|说的.{0,4}(?:原因|毛病)|上次|前天|之前|第一次|以前|今天|昨天|曾经/u.test(info.stem))return true
 }
 if(/^(?:time|length|ratio|span|volume|amount|number)$/u.test(info.slot.type)&&
    !/[零〇一二两三四五六七八九十百千万半\d]/u.test(original))return true
 return false
}
