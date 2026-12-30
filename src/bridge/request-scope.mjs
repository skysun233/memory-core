// Identify the scope of a lookup before selecting a position. Literal names
// are extracted from this question; no project names or user values are built in.
const compact=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]/gu,'')
const generic=/^(?:我|你|他|她|咱们|我们|那个|这个|现在|当前|今天|之前|最新|最后|哪一?个|之前那个|手上|上次|最近|所有|我的|手头的?|以前的?|现在的?|做的|那个新|我们那个|关于|我在|一下|剩下|以前|上个|第二个|第一个|今天的|还在做的|我做的|是什么|这次|那次|其他|别的)$/u
const prefix=/^(?:请问|请你|你还记得|记不记得|还记得|帮我|我想问一下|我想问|我问你|我问|我在|我把|我的|咱们的|咱们|我们|当时|之前|昨天|刚才|我|关于|有关|提到|提过|在|做|针对|问|说|最后一次|第一次|最近一次|首次|上次|那个|这个|前面|现在|目前|这次)/u
const excluded=/(?:不是|不在|不属于|无关|没说|没提|不要|不算|别提|不问|不用问|不指|不考虑|除了|而非|不包括|并非|别用)(?:那个|这次|这个|我说的)?$/u
export function projectScope(q){
 const s=compact(q)
 const found=[]
 for(const hit of s.matchAll(/项目|工程|模块|仓库/gu)){
  const kind=hit[0]
  let before=s.slice(0,hit.index)
  const after=s.slice(hit.index+kind.length)
  const tail=/^([a-z0-9\p{Script=Han}+#]{2,14}?)(?:的|现在|目前|还差|还缺|还剩|用什么|用啥)/u.exec(after)?.[1]
  const negative=/(?:不问|不是|不在|不用|别用|不要|无关|除了|不包括).{0,8}$/u.test(before)
  for(let n=0;n<10&&prefix.test(before);n++)before=before.replace(prefix,'')
  before=before.replace(/(?:这个|那个|的|这份|这一|那个新)$/u,'')
  if(!before||generic.test(before))before=tail||''
  if(!before||before.length<2||before.length>18||generic.test(before)||/[吗的了几个啥哪谁我你他她指题]/u.test(before))continue
  if(negative)return {conflict:true}
  found.push({name:before,kind})
 }
 if(!found.length)return
 if(found.length!==1)return {conflict:true}
 const {name,kind}=found[0]
 const labels=[name+kind,kind+name]
 function accepts(text){
  const t=compact(text)
  for(const label of labels){
   const i=t.indexOf(label)
   if(i<0)continue
   const left=t.slice(0,i),right=t.slice(i+label.length)
   if(excluded.test(left))return false
   if(/^(?:无关|无联系|没有关系|无任何关系)/u.test(right))return false
   // A suffix of a longer project name is not a project boundary. Relate
   // the raw delimiter to this same occurrence, not a later repetition.
   const words=String(text).normalize('NFKC').toLowerCase()
   const pos=words.indexOf(label)
   const intact=pos>=0&&compact(words.slice(0,pos))===left
   const separate=intact&&pos>0&&/[^\u4e00-\u9fffa-z0-9_+#]/u.test(words[pos-1])
   if(label===name+kind&&left&&!separate&&!/(?:我|我们|的|用|写|做|在|说|问|给|就|从|改|是|要|把|叫|到|和|关于|针对|负责|启动|参与|维护|开发|更新|提交|检验|制作|完成|检查|讨论|着手|今天|昨天|目前|现在|刚才|至于|准备|计划|还有|其中)$/u.test(left))return false
   if(label===kind+name&&right&&!(intact&&/[^\p{L}\p{N}_+#]/u.test(words[pos+label.length]||''))&&
    !/^(?:的|要|在|用|写|做|于|由|改|已|刚|现|还|是|就|需|未|会|有|目前|今天|明天|昨天|后来|先|最后|进度|计划|决定|完成|可以)/u.test(right))return false
   return true
  }
  return false
 }
 return {name,kind,accepts}
}
export function asksQuestion(t){
 if(/(?:问我|问了我|向我(?:发问|提问)|让我问|托我问|代问|转述|据说|听说|有人问|[「『“"]).{0,60}/u.test(t)&&
    !/^(?:请问|我(?:当时|之前|刚刚)?问你)/u.test(t))return false
 if(/^(?:现在|这下|其实)?我(?:已[经]?|早就|刚|才|终于)?(?:知道|明白|清楚|了解|想起|弄懂|告诉|听说|算出|还记得|记得|确认过|说过)/u.test(t)&&!/[?？]/u.test(t))return false
 return /[?？]|(?:怎么|如何|多少|为什么|什么|哪[个件条一位儿里种款张]|几[个件次天份页]|能否|能不能|可不可以|什么时候|到底谁|有没有|咋|啥|行不行|够不够|好不好)|[吗呢嘛][。!！\s]*$/u.test(t)
}
export function disowned(text,object){
 const t=compact(text),name=compact(object),i=t.indexOf(name)
 return i<0||excluded.test(t.slice(0,i))||/^(?:无关|不对|说错了|不是这个)/u.test(t.slice(i+name.length))
}
const order=/第一次|首次|第一回|头一次|头一回|最早一次|最后一次|最近一次|最晚一次|最后一回/u
export function orderedRequest(q,request){
 if(!request||!['own','reply'].includes(request.type))return request
 const s=compact(q.replace(/[“「『"‘][^”」』"’\n]+[”」』"’]/gu,''))
 const negative=/(?:不是|不要|不问|不用|除了|不算|别给|排除)(?:那|我的)?(第一次|第一回|最后一次|最近一次|最后一回)/u.exec(s)
 if(negative){
  if(!request.cue||[...s.matchAll(/第一次|第一回|最后一次|最近一次|最后一回/gu)].length!==1)return {type:'unclear'}
  return {...request,edge:null,omit:/^第/u.test(negative[1])?'first':'last',latest:false,unique:true}
 }
 const marked=order.exec(s)
 if(!marked)return request
 const asked=/(?:我|上次|那次|之前|最近|[次回]).{0,4}(?:问你|问过|问的|问了|提问|问)/u.test(s)
 if(request.cue)return {...request,questionOnly:asked}
 if(request.type!=='reply')return request
 const clause=/^(?:我|我当时|那次我)?(?:跟你|向你|对你)?(?:问你|问过|问了|问|提到|说过|说|讲)(.{3,46}?)(?:的时候|那一次|那次|那回|时|那一轮)(?:你|当时你)/u.exec(s.slice(marked.index+marked[0].length))
 if(!clause||/^(?:了|的|什么|哪|怎么|关于什么|过什么)/u.test(clause[1]))return request
 return {...request,cue:clause[1],edge:/^(?:最后|最近|最晚)/u.test(marked[0])?'last':'first',
  questionOnly:asked,targetQuestion:asked,unique:false}
}

// A turn reference can carry verbs, particles and descriptions of the
// *format* of a message. Those words alone do not name its subject. Leave
// every content-bearing noun, value, date, quoted fragment or condition to
// the usual topic, evidence and time resolvers.
const position=/(?:刚刚?|刚才|方才|上面|前面|上一?[条句段轮个次回]|前一[条句段轮个次回]|最新|最后|最近一|回话之前|回答之前)/u
const operation=/(?:那句话|这句话|那条消息|那段话|这条消息|发|说|打|讲|聊|写|原话|原文|原句|回答|回复|回了|回我|回的|回给|回话|接了|回过)/u
const frame=/(?:上一次|最近一次|上一回合|上回合|前一回合|最近一回|最后一次|刚刚才|轮到|接了|接话|回话|里面|原封不动|照原文|照原样|照着|还原|开口|之前|之后|发完|说完|讲完|打完|发给|回给|回过|回了|刚发|贴|还|次|回合|按|就行|能不能|可不可以|麻烦你|请问|请你|帮忙|帮我|给我|我想|想要|看看|听听|看下|还记得|记不记得|记得|可否|能否|刚才|刚刚|方才|上面|前面|前一|最近一|最新|最后|上一|上个|那一|这一|内容|措辞|说法|全文|消息|原话|原文|原句|原样|一字不差|完整|怎么|什么|怎样|哪儿|哪里|哪句|哪条|如何|到底|具体|再发|重发|贴出|找出|翻出|复述|念念|读读|重复|一下|一遍|来的|来着|当时|给你|给我|发来|发过|打字|回答|回复|答复|回应|前条|上条|上句|上段|上轮|讲话|说话|句话|聊到|说到|自己|本人|刚|我|你|是|到|把|帮|对|跟|给|请|能|想|看|听|念|读|写|说|讲|聊|发|打|回|答|那|这|一|个|条|句|段|轮|啥|咋|哪|的|了|过|再|吗|呢|呀|啊|呗|嘛|吧)/gu
export function positionOnly(raw,req){
 if(!req||!['own','reply'].includes(req.type)||req.period||req.cue||req.extraCue||req.ordinal||
    req.edge||req.omit||req.targetQuestion||req.questionOnly||raw.length>72||
    /[「」『』“”"'‘’]|[0-9]|[^\p{Script=Han}\p{P}\s]/u.test(raw))return false
 const text=compact(raw)
 return position.test(text)&&operation.test(text)&&text.replace(frame,'')===''
}

