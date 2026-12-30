// Chinese division of labour, surface syntax only. No identity, storage,
// permission or topic inference. The clause is the smallest cited unit.
const bare = /^[\p{Script=Han}A-Za-z0-9]{1,16}$/u
const unsafeNoun = /[我你他她它谁咱您]|大家|别人|自己|这[个些件项次回]|那[个些件项次回]|(?:只|再|也|都|就|先|请|帮|替|跟|和|或|并|及|一起|改成|说|听|告诉|如果|要是|的话|可能|能否|是否|还是|至少|实际|不|别|没|未|已经|还要|准备让|照旧|确实|想让|计划|同意|替换成|让|交给|归[你我]|可以|好像|吗|呢|吧|了|过来|过去|似的)|^(?:把|给|让|要|想|曾|去|会|由|来|的|好|完|过|归)|[给到着过的]$|负责|接手|取消|接下|打算|准备去/u
const item = x => bare.test(x) && !unsafeNoun.test(x)
// A predicate boundary helps identify V + object, especially in a short
// request. A new noun is free. Unknown predicates in marked responsibilities
// stay atomic. Never suffix-match one arbitrary Han string against another.
const verbs = '整理|收拾|准备|检查|布置|清点|分发|打印|采购|购买|搬运|清洗|安装|修理|维修|组装|拆卸|清理|收集|打包|核对|保管|照看|看管|运送|归还|领取|回收|制作|设计|联系|拍摄|记录|登记|安排|收尾|配送|布线|照顾|摆放|搬|运|带|拿|扛|抬|提|送|取|放|摆|挂|搭|架|接|借|领|收|装|拆|修|换|分|发|包|买|洗|切|写|贴|印|抄|排|画|拍|录|订|做|管|推|拉|捡|锁|擦|铺'
const head = new RegExp('^(' + verbs + ')(.+)$','u')
const tail = new RegExp('^(.+?)(' + verbs + ')(过去|过来|回来|回去|出去|进来|进去|上去|下来|走|回|去|来)?$','u')
const completed = new RegExp('^(.+?)(' + verbs + ')(?:完|好|妥|齐|完毕|到)了$','u')
const pastVO = new RegExp('^我(?:已经|刚刚|刚|已)?(' + verbs + ')(?:完了?|好了?|妥了?|齐了?|了)(.+?)了?$','u')
const byMe = new RegExp('^(.+?)(?:由)?我(?:来|负责)?(' + verbs + ')(过去|过来|回来|回去|去|来)?$','u')
const byYou = new RegExp('^(.+?)(?:由)?你(?:来|负责)?(' + verbs + ')(过去|过来|回来|回去|去|来)?$','u')
const stopVerb = new RegExp('^(.+?)我(?:不再|不)(' + verbs + ')了$','u')
const nounTask = (object,verb='') => item(object) ? {object,verb} : undefined
function task(raw, atomic=false) {
  if (!raw) return
  if (raw.startsWith('把')) {
    const m = tail.exec(raw.slice(1))
    if (m) return nounTask(m[1], m[2] + (m[3] || ''))
    return
  }
  const m = head.exec(raw)
  return m ? nounTask(m[2],m[1]) : atomic ? nounTask(raw) : undefined
}

// An object named after a verb can itself begin with that verb. In a
// responsibility label with a weak boundary, keep the complete label.
function scopeTask(raw) {
  const t=task(raw,true)
  if (t && t.verb && !raw.startsWith('把') && (t.verb.length===1 || t.object.length===1))
    return nounTask(raw)
  return t
}

const soften = /(?:吧|好了)$/u
const intro = /^(?:那就|那(?=[我你])|这次|这回|好啊那|好呀那|行那|行啊那)/u
const filler = /^(?:嗯+|哦+|好[的啊呀]?|行[啊呀]?|可以|收到|知道了|明白了|没问题|好嘞|谢谢(?:啦|啊)?|辛苦(?:啦|了)?|(?:我)?(?:刚好|正好|正巧|刚巧|反正)?(?:顺路|路过)(?:而已)?|哈哈+|那就好)$/u
const timeOrReport = /如果|假如|倘若|只要|要是|除非|万一|的话|否则|等到|之前|上[次回]|[昨明今前后]天|[昨明今]晚|刚才说|上周|下周|下次|以前|到时候|待会|明儿|据说|听说|说过|说的是|告诉|原以为|以为|开玩笑|好像|可能|应该|不一定|差点|本来|原本|他说|她说|我说|以前是|大概|本想|曾经|或许|打个比方|只是举例|[“”「」『』"'：:、\n\r]/u
const question = /[?？]|是不是|能不能|要不要|是否|谁|为什么|怎么|什么|几时|何时|(?:吗|嘛|呢|么)[。！!]*$/u
const simpleChange = /(?:取消|作废|不用了|不做了|改主意了|算了|换人了|不归我了|不接了|不去了|别算我|说错了|撤回|弄错了)/u
const term = (kind, t) => t && {kind,...t}
const exact = (kind, raw, atomic=false) => term(kind,task(raw,atomic))
function parseOne(s) {
  if (filler.test(s)) return {kind:'aside'}
  s = s.replace(intro,'').replace(/^我(?:还是|重新)(?=来|负责|接手)/u,'我')
  if (/^(?:交给我|我来|我来吧|我接下了|我来负责|我负责|交给我吧|我接了)$/u.test(s))
    return {kind:soften.test(s) ? 'bareOffer' : 'bare'}
  if (/^(?:我不接了?|我不来|我不行|我来不了|我做不了|我不负责了)$/u.test(s)) return {kind:'bareNo'}
  if (/^(?:我)?(?:没(?:有)?|并没有|并没)取消.+$/u.test(s))
    return exact('unchanged',s.replace(/^(?:我)?(?:没(?:有)?|并没有|并没)取消/u,''),true)
  let m
  if ((m=/^(?:我)?(?:取消|暂停)(.+?)了?$/u.exec(s))) return exact('change',m[1],true)
  if ((m=/^(.+?)(?:取消|作废|暂停)了?$/u.exec(s))) return exact('change',m[1],true)
  if ((m=/^(?:不用你|你不用|你不必)(?:再)?(?:负责|来)?(.+?)了?$/u.exec(s)))
    return exact('release',m[1],true)
  if ((m=/^我(?:不再|不)(?:负责|接手)(.+?)了?$/u.exec(s)))
    return term('decline',scopeTask(m[1]))
  if ((m=/^我(?:不再|不)来(.+?)了?$/u.exec(s))) return exact('decline',m[1],true)
  if ((m=/^我(?:不再|不)(.+?)了$/u.exec(s))) return exact('decline',m[1])
  if ((m=stopVerb.exec(s))) return term('decline',nounTask(m[1],m[2]))
  if ((m=/^(.+?)(?:不归我了|我不负责了|我不接了)$/u.exec(s))) return term('decline',scopeTask(m[1]))
  if ((m=/^我(?:已经|已|刚刚|刚)?把(.+)$/u.exec(s))) {
    const done=completed.exec(m[1])
    if (done) return term('report',nounTask(done[1],done[2]))
    if (m[1].endsWith('了')) {
      const dir=tail.exec(m[1].slice(0,-1))
      if (dir && dir[3]) return term('report',nounTask(dir[1],dir[2]+dir[3]))
    }
  }
  if ((m=pastVO.exec(s))) return term('report',nounTask(m[2],m[1]))
  if ((m=/^我(?:已经|已)?(?:完成了|做完了)(.+)$/u.exec(s))) return exact('report',m[1],true)
  if ((m=/^(.+?)我(?:已经|已)?(?:做完了|完成了)$/u.exec(s))) return exact('report',m[1],true)

  // Assigning another person's work is a request, including a proposed
  // handoff. Only the target's own turn may supply the undertaking.
  if ((m=/^(?:我建议|要不|不如)(?:让|由)?你(?:来|负责)?(.+?)(?:吧)?$/u.exec(s)))
    return exact('suggest',m[1],true)
  if ((m=/^(.+?)(?:改由你负责|交给你负责|由你负责|归你|你来)(?:吧)?$/u.exec(s)))
    return term('ask',scopeTask(m[1]))
  if (/^(?:麻烦|请)?你/u.test(s)) {
    const rest=s.replace(/^(?:麻烦|请)?你(?:来负责|负责|接手|来)?/u,'').replace(/吧$/u,'')
    return /你(?:来负责|负责|接手)/u.test(s) ? term('ask',scopeTask(rest)) : exact('ask',rest)
  }
  if ((m=byYou.exec(s.replace(/吧$/u,'')))) return term('ask',nounTask(m[1],m[2]+(m[3]||'')))

  const tentative = soften.test(s) || /^(?:要不|不如|我可以|我愿意|我想|我打算)/u.test(s)
  const mode = tentative ? 'offer' : 'commit'
  s=s.replace(soften,'').replace(/^(?:要不|不如)/u,'').replace(/^我(?:可以|愿意|想|打算)/u,'我')
  if ((m=/^(.+?)(?:归我|交给我)$/u.exec(s))) {
    const t=nounTask(m[1].replace(/^那(?![个台件本张份组只条批类边端头时天家])/u,''))
    return t && {kind:mode,...t,needsLink:true}
  }
  if ((m=/^(.+?)(?:由我负责|我负责|我包了|我接了|我接手)$/u.exec(s)))
    return term(mode,scopeTask(m[1]))
  if ((m=/^(.+?)我来$/u.exec(s))) return exact(mode,m[1],true)
  if ((m=/^我(?:来负责|负责|接手|接下|承包)(.+)$/u.exec(s)))
    return term(mode,scopeTask(m[1]))
  if ((m=byMe.exec(s))) return term(mode,nounTask(m[1],m[2]+(m[3]||'')))
  if ((m=/^我(?:来帮忙|来|去|就来)(.+)$/u.exec(s))) return exact(mode,m[1])
  if ((m=/^我(.+)$/u.exec(s))) {
    const t=task(m[1])
    if (!t) return
    const marked=m[1].startsWith('把') && /(?:去|来|走|回)$/u.test(t.verb)
    return {kind:mode,...t,implicit:!marked && !tentative}
  }
}

function parts(text,slot) {
  const out=[]
  for (const m of text.matchAll(/[^，,。；;！!]+/gu)) {
    const s=m[0].trim()
    if (!s) continue
    const start=m.index+m[0].indexOf(s)
    out.push({s,span:{slot,start,end:start+s.length}})
  }
  return out
}

// A conditional, a quote, an unhandled repair or a syntactically mixed
// message cannot donate a freely standing affirmative clause. Surface the
// affected area to the reducer, not a guessed affirmative or its negation.
export function readDivisionTurn(text,slot) {
  const pieces=parts(text,slot)
  if (!pieces.length || pieces.length>8) return {barrier:true}
  if (timeOrReport.test(text)) return {barrier:true}
  if (question.test(text)) return pieces.length===1 && !simpleChange.test(text)
    ? {units:[],plain:false} : {barrier:true}
  const units=[]
  for (const {s,span} of pieces) {
    const u=parseOne(s)
    if (!u) return {barrier:true}
    if (!['aside','unchanged'].includes(u.kind)) units.push({...u,span})
  }
  return {units, plain:pieces.length===1 && units.length===1}
}
