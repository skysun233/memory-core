// A local evidence check, after authorization and temporal scoping. Input is
// one original author turn at a time. No history, receipt or answer lookup.
const clean=s=>typeof s==='string'?s.normalize('NFKC').trim():''
const compact=s=>s.replace(/\s+/gu,'')
const unique=a=>[...new Set(a)]
const quoted=/[「『“"《‘]([^」』”"》’\n]{1,80})[」』”"》’]/gu
const clauses=s=>s.split(/[,;!?。、\n]+/u).map(s=>s.trim()).filter(Boolean)
const numeral='零〇一二两三四五六七八九十百千万'
const classifier='个张台件组人页条位段层本只支份套盒包次瓶把碗卷班块箱袋场号辆杯对双颗首串封副幅间版款束轮趟粒家扇排行枚片根季集部架桶门盏匹盘棵朵名列步种批'
const lengths='千米|公里|厘米|公分|毫米|英寸|米|尺|寸|km|cm|mm|m'
const times='小时|分钟|秒钟|分|秒|天|周|个月|年'
const units=lengths+'|'+times+'|千克|公斤|毫升|克|斤|升|元|角|倍|度|磅|点|%|[KMGT]i?B|['+classifier+']'
const number='(?:\\d+(?:\\.\\d+)?|['+numeral+']+|半)'
const atom=new RegExp(
  // Match whole identifiers and clock/version strings before plain amounts.
  '[a-zA-Z][a-zA-Z0-9]*(?:[-._:][a-zA-Z0-9]+)*[+#]*'+
  '|\\d+(?::\\d+)+|\\d+(?:\\.\\d+){2,}'+
  '|(零下|零上|[+-])?('+number+')\\s*(?:整)?('+units+')|\\d+(?:\\.\\d+)?','gu')
const perUnit=new RegExp('每(['+classifier+'])(?:[\\p{Script=Han}]{0,3})$','u')
const linker=new RegExp('^[上下里]?(?:的|[那这]一?['+classifier+'])?$','u')
const unspecified=new RegExp('(?:几|多少)(?:'+units+')','gu')
const literalUnit=new RegExp('(?:多少|几)('+units+')','u')
const scalarStart=new RegExp('^(?:共计?|一共|总共|足有|正好|按|用|大约|是|有|只剩|约|各|都|左右|两侧|留了?)*'+number+'(?:'+units+')','u')
const scales={
  '公里':['毫米',1000000],'千米':['毫米',1000000],km:['毫米',1000000],
  '米':['毫米',1000],m:['毫米',1000],
  '厘米':['毫米',10],'公分':['毫米',10],cm:['毫米',10],mm:['毫米',1],
  '小时':['秒',3600],'分钟':['秒',60],'秒钟':['秒',1],
  '公斤':['克',1000],'千克':['克',1000],'升':['毫升',1000]
}

function digits(raw){
  if(raw==='半')return '0.5'
  if(/^\d/u.test(raw))return raw
  const num=raw.replace(/两/gu,'二').replace(/〇/gu,'零')
  const digit=c=>'零一二三四五六七八九'.indexOf(c)
  if(!/[十百千万]/u.test(num))return [...num].map(digit).join('')
  let total=0,section=0,current=0
  for(const c of num){
    if(digit(c)>=0)current=digit(c)
    else if(c==='万'){total+=(section+current||1)*10000;section=current=0}
    else {section+=(current||1)*({十:10,百:100,千:1000}[c]);current=0}
  }
  return String(total+section+current)
}
// Scale decimal strings without rounding. Leading zeroes on untyped codes,
// punctuation, and signed values are kept distinct.
function quantity(sign,n,u){
  const [unit,factor]=scales[u]||[u,1]
  const [integer,fraction='']=digits(n).split('.')
  const scaled=String(BigInt(integer+fraction)*BigInt(factor)).padStart(fraction.length+1,'0')
  const split=scaled.length-fraction.length
  const amount=(scaled.slice(0,split)+'.'+scaled.slice(split)).replace(/0+$/u,'').replace(/\.$/u,'')
  return (/零下|-/u.test(sign)?'-':'')+amount+':'+unit
}
function values(s){
  // Layout spaces between parts of an identifier may differ in the
  // locator and statement. Keep punctuation such as +, -, : and . intact.
  s=s.replace(/(?<=[a-zA-Z0-9])\s+(?=[a-zA-Z])/gu,'')
  const found=[]
  for(const m of s.matchAll(atom)){
    const [raw,sign,n,u]=m
    const before=s.slice(0,m.index).split(/[,;!?。、]/u).at(-1)
    const after=s.slice(m.index+raw.length).split(/[,;!?。、]/u)[0]
    const prefix=compact(before)
    const per=perUnit.exec(prefix)?.[1]
    const role=per?'per:'+per:/单价|每件价/u.test(prefix)?'unit':/总价|总计|一共|总共|共计/u.test(prefix)?'total':''
    found.push({key:u?quantity(sign,n,u):raw,unit:u||'',role,clause:before+raw+after})
  }
  return found
}

const directions=[
  [/减慢|调慢|放慢|降[低到至了]|减[少到至了]|往下调/u,/加快|调快|提速|增[加到至了]|加到|升[高到至了]|往上调/u],
  [/比.{1,10}[晚慢]|推迟|延后|往后推/u,/比.{1,10}[早快]|提前|往前提/u],
  [/保留|不(?:要)?动|留下|别撤/u,/撤[下掉了]?|删除|移除|去掉/u]
]
const orientation=(s,pair)=>pair[0].test(s)===pair[1].test(s)?0:pair[0].test(s)?-1:1
function alignValues(info,actual){
  const expected=info.values
  let prev=-1
  for(const v of expected){
    const i=actual.findIndex((a,j)=>j>prev&&a.key===v.key&&
      (a.role===v.role||v.role==='total'&&!a.role&&classifier.includes(v.unit)&&!!v.unit))
    if(i<0)return actual.some(a=>a.unit===v.unit)?'conflict':'unknown'
    // Reject a number attached to a different object or operation. A
    // matching label in a neighbouring clause is not corroboration.
    const clause=actual[i].clause
    const labels=info.terms.filter(w=>contains(v.clause,w))
    if(labels.some(w=>!contains(clause,w)&&actual.some(a=>contains(a.clause,w))))return 'conflict'
    if(directions.some(d=>orientation(v.clause,d)*orientation(clause,d)<0))return 'conflict'
    prev=i
  }
  return 'support'
}

function answerSlot(s){
  const unit=literalUnit.exec(s)?.[1]
  if(/(?:星期|礼拜|周)几/u.test(s))return {type:'weekday'}
  if(/什么时候|哪一?天|哪一?日|几[月号点]/u.test(s))return {type:'date'}
  if(unit)return {type:'amount',unit}
  for(const [type,re] of [
    ['time',/多久|多长时间/u],['length',/多[宽粗高远厚深]|直径|距离|长度|高度|宽度/u],
    ['span',/多长/u],['volume',/容量|容积/u],['ratio',/比例|配比/u],
    ['number',/多少|几[个件]/u],['color',/什么.{0,3}色|哪种颜色/u],
    ['shape',/什么形状|什么形的/u],['location',/哪[儿里边]|哪个位置|什么地方|什么容器/u],
    ['purpose',/拿来做什么|用(?:来|于)做?什么|做啥用/u],['angle',/哪个角度|哪个方向/u]
  ])if(re.test(s))return {type}
  const place=/哪一?个?([\p{Script=Han}]{1,4}?)(?:进|出|了|来着|[?。]|$)/u.exec(s)
  if(place)return {type:'position',key:place[1]}
  return {type:'detail'}
}

const tail=/[,。!?](?=(?:那(?:句|条)|我(?:之前|原先|当时)?(?:那句|那条|具体|是?怎么)|你(?:在群里|当时|那|上次|之前|给|教|回|是|建议|原话|有|推荐|怎么|对我)|当时那|群里那|能(?:把你|翻|找|再|给我)|请(?:按|贴|照)|帮我(?:找|贴)|整句|原[文话句]|用的原话|说的整句|只[引要]|别[摘拿]))/u
function eventText(raw,mode){
  if(mode==='fact')return raw
  return raw.split(tail)[0]
    .replace(/(?:的)?那(?:一|整)?[句条](?:话|消息)?.*$/u,'')
    .replace(/(?:的)?(?:原话|原句|原文)(?:是|能|怎么|还|回|给).*$/u,'')
    .replace(/(?:那[次回]|的?时候|那会儿?|时)[,。]?你.{0,20}(?:答|回|建议|说|教).*$/u,'')
    .replace(/(?:那[次回]|的?时候|那会儿?|时|来着|那阵)[,。?!]*$/u,'')
}
const meta=/我(?:自己|本人)?(?:在群里|之前|当时|刚才|曾经|明确|刚)?(?:提到|提过|交代|提起|聊过|说过|讲过|问过|说|问你?|讲|报过?|写|答你|发过)|请(?:帮我)?(?:找找|贴|翻)|帮我|当时|之前|刚才|刚刚|上次|那次|这次|那回|这回|先前|在群里|原封不动|原样|提问|一字不改|的?时候|来着|请问|一下|以前|之后|以后|最后|最终|现在|确实|实际|已经|亲口|明确|转述|转达|提议|核对|重新|量过|确认|定下来|选定|定稿|一共|总共|一整|那个|这个|打算|准备|安排|到底|具体|是不是|会不会|行不行|可不可以|能不能|能否|够不够|为什么|怎么|如何|什么|哪个|哪儿|哪里|什么时候|多少|多久|多[长短粗宽高远厚深]|哪[一几种天]|每周|哪|啥|第[零一二两三四五六七八九十\d]+[次回遍轮]/gu
const frame=new RegExp('(?:那|这)一?['+classifier+']|每['+classifier+']|'+
  '用来|拿来|留着|配给|有关|关于|聊到|说到|[我你他的把给替了和与是从按各叫要吗呢吧对着跟问]|[^\\p{Script=Han}]','gu')
const ending=/(?:放在|搁在|放进|收进|收在|定在|排在|安排到|剪到|量到|装进|改到|换到|选在|用来|拿来|[选挑配定分设留收放装剪烤走排做用改带])$/u
const attributes=/(?:容量|容积|直径|距离|长度|高度|宽度|厚度|数量|张数|字号|底色|颜色|形状|比例|配比|页?边距|尺寸|角度|方向|图案|时间|日子|位置)$/u
function topics(s,mode,slot){
  let text=s.replace(quoted,' ').replace(atom,' ')
  if(mode!=='fact')text=text.replace(unspecified,' ').replace(/[\p{Script=Han}]{1,4}写成(?=\s)/gu,' ')
    .replace(/的(?:要求|提议|建议|意见|消息)$/u,' ')
  if(mode==='fact'){
    const marker=/(?:什么时候|星期几|礼拜几|周几|哪里|哪儿|哪|什么|多少|多[长短宽高粗久远厚深]|几(?=[月号点])|啥)/u.exec(text)
    const count=literalUnit.exec(text)
    const start=count&&(!marker||count.index<marker.index)?{index:count.index,0:count[0].slice(0,-count[1].length)}:marker
    if(start){
      const suffix=text.slice(start.index+start[0].length)
      text=text.slice(0,start.index)
      if(slot.unit&&suffix.startsWith(slot.unit))text+=' '+suffix.slice(slot.unit.length)
    }
    text=text.replace(/(?:放在|搁在|收在|装在)[^,。!?]{1,6}的$/u,' ')
  }
  const parts=text.replace(meta,' ').replace(frame,' ').split(/\s+/u)
  const result=[]
  for(let part of parts){
    part=part.replace(/^(?:关于|聊天|替|问|聊|去|在|还说|语气|说|刚|想|可以|能|挑|选|写成|换|加|装|借|带|用|再)/u,'')
    if(mode==='fact')part=part.replace(/^(?:重新量过以后|最后在|最终在|在)/u,'').replace(ending,'').replace(/(?:每周|[上里])$/u,'').replace(attributes,'')
    else part=part.replace(/(?:时|之前|那会儿?|那时候)$/u,'').replace(/(?:装|借|留|订|按|配)$/u,'')
    if(mode!=='fact')part=part.replace(/(?:排期|排法|板厚|总量|题目|布局)$/u,'').replace(/^(?:留|放)(?=.{2,}$)/u,'')
    if(part.length>=2)result.push(part)
  }
  return unique(result)
}

// An attributed noun such as “哑光的外壳” must not be assembled from
// “哑光配件和亮面外壳”. Keep only links expressed in the question itself.
function adjacent(s,left,right){
  const t=variants(s),a=variants(left),b=variants(right)
  if(!a||!b)return false
  for(let i=t.indexOf(a);i>=0;i=t.indexOf(a,i+1)){
    const end=i+a.length,j=t.indexOf(b,end)
    if(j>=end&&linker.test(t.slice(end,j)))return true
  }
  return false
}

export function extractQualifiers(raw,options={}){
  const q=clean(raw)
  if(!q||q.length>180)return null
  const mode=options.mode||(/你.{0,16}(?:答|回|建议|推荐|教我|支招)/u.test(q)?'reply':
    /原[文话句样]|那[句条]|怎么(?:说|发|写|问)的/u.test(q)?'quote':'fact')
  if(!['fact','quote','reply'].includes(mode))return null
  const stem=clean(options.stem??eventText(q,mode))
  if(!stem||stem.length>180)return null
  const literals=[...stem.matchAll(quoted)].map(m=>compact(m[1]))
  const content=stem.replace(/哪一(?=[层门排班组套箱格盒瓶件张])/gu,'哪').replace(/第[零一二两三四五六七八九十\d]+[次回遍轮]|头一[次回]|一[下遍]|那一[条句]|一字不改/gu,' ')
  const slot=mode==='fact'?answerSlot(compact(stem)):{type:'wording'}
  const predicate=/(?:的|了)?(?:是|要)?(?:什么|啥)/u.exec(stem)
  if(slot.type==='detail'&&predicate)slot.verb=stem.slice(0,predicate.index).at(-1)
  const terms=topics(content,mode,slot)
  const links=terms.slice(1).map((w,i)=>[terms[i],w]).filter(([a,b])=>adjacent(content,a,b))
  const heads=[...content.matchAll(/(?:把|将)([\p{Script=Han}]{2,15}?)(?:移|放|搬|挂|藏|寄|送|收|装|贴|搁|摆|挪)(?:到|进|在|上|回|入|向|给)/gu)]
    .map(m=>m[1]).filter(t=>!/[那这]一?./u.test(t))
  return {mode,stem,slot,terms,heads,links,literals,values:values(content),
    question:options.question??/我(?:之前|当时|刚才|在群里)?(?:问|提问|请教)|替.{1,10}问/u.test(q),
    resolved:mode==='fact'&&/最终|最后|重新|核对|选定|定稿|确认|定下来|拍板/u.test(q)}
}

const durationUnit=new RegExp('^(?:'+times+')$','u')
const lengthUnit=new RegExp('^(?:'+lengths+')$','u')
const inspectNumber=new RegExp(number+'(?:'+units+')','u')
const location=/(?:放|搁|摆|藏|存|收|装|留|移|塞|挂|送|运|搬|挪|安置|待|停|坐落|位)(?:好|回|到|进|在|入|去|于|着|了){1,3}(?!哪|什么)[\p{L}\p{N}]{1,}/u
const when=/(?:周|星期|礼拜)[一二三四五六日天]|昨[晚天]|明[天晚早]|后天|今天|(?:\d|[零一二两三四五六七八九十])[月日号点]|\d+:\d+/u
const tentative=/备选|暂定|占位|预览|草稿|草案|试[填排做着画用]|考虑中|估[计算的]|还得|先试|也许|可能|大概|要是|如果|[?？]/u
const decided=/定[下来稿了在为成]|决定|确认|拍板|实际|改好|改完|就按|核[对过实]|正确|最终|最后|正式|重[测量]|新[的日时]/u
const invalid=/还没|没(?:想好|定|有定|选|决定|数|看|弄清|确认|核实|设)|尚未|未[定选知]|不确定|不知道|待定|另议|空着|犹豫|取消|作废|撤销|撤回|清空|不算|别用|记错|说错|放弃/u
const asks=/[?？]|[吗呢嘛][。!！]*$|能不能|可不可以|行不行|会不会|够不够|怎么|如何|多少|是不是|有没有|能否/u
const negative=/(?:禁止|拒绝|并非|不再|没有|未曾|不曾|不许|别|没|不要|不能|不想|未能|不[去做买带放拿借收交换用送搬写开说订印留发走])/u
const polarity=s=>negative.test(s.replace(/(?:行不行|够不够|能不能|可不可以|会不会|是不是|有没有|要不要|能否|别的|别人)/gu,''))
function includesAnswer(info,s){
  const {type,unit,key}=info.slot
  if(asks.test(s)||invalid.test(s)||/(?:不|没|别)(?:要|能|再|许|有)?(?:放|存|装|用|搁|拿|挂|摆|标|收|设|留|定|选|改)/u.test(s))return false
  switch(type){
    case 'amount':return values(s).some(x=>x.unit===unit)
    case 'number':return inspectNumber.test(s)
    case 'time':return values(s).some(x=>durationUnit.test(x.unit))
    case 'length':return values(s).some(x=>lengthUnit.test(x.unit))
    case 'volume':return values(s).some(x=>/^(?:升|毫升)$/u.test(x.unit))
    case 'span':return values(s).some(x=>durationUnit.test(x.unit)||lengthUnit.test(x.unit))
    case 'date':return when.test(s)
    case 'weekday':return /(?:周|星期|礼拜)[一二三四五六日天]/u.test(s)
    case 'ratio':return /\d+:\d+/u.test(s)||values(s).length>=2
    case 'position':return s.includes(key)&&!s.includes('哪'+key)&&/(?:[前后上下左右内外东西南北中正]|第.{1,3}|从.{1,5}|[放装收进走].{0,6})/u.test(s)
    case 'location':return location.test(s)
    case 'purpose':return /(?:拿来|用来|专门|用于|负责)(?!做什么|干嘛)[\p{L}]{2}/u.test(s)
    case 'angle':return /从.{1,7}(?:方|面|侧|角|边|拍)|[仰俯正侧]视|[上下左右]方/u.test(s)
    case 'shape':return /(?:形状|形|型|呈)(?:是|为|状|的|了|$)|(?:是|为|像).{1,8}(?:形|型|状)/u.test(s)
    case 'color':return /[赤橙黄绿青蓝紫红白黑灰粉棕褐金银][色的了贴]|(?:选|定|用|是|为|成|换).{0,4}[赤橙黄绿青蓝紫红白黑灰粉棕褐金银]/u.test(s)
    default:{
      // An open object slot needs a matching predicate with a complement.
      const v=info.slot.verb
      return !!v&&/\p{Script=Han}/u.test(v)&&new RegExp(v+'(?:的|了|是|成|为){0,2}(?!什么|啥|吗|呢|吧)[\\p{L}\\p{N}]{2,}','u').test(s)
    }
  }
}

const variants=s=>compact(s).replace(/实际|已经|确实/gu,'').replace(/两侧/gu,'左右').replace(/([红黄蓝绿黑白灰紫橙青粉])色/gu,'$1')
  .replace(/(?:遇到|看见|碰见|看到|见到|见着|遇见)/gu,'见').replace(/(?:搁|摆放)/gu,'放')
  .replace(/(?:推迟|往后推|推后)/gu,'延后').replace(/(?:提前|往前提)/gu,'提早')
const contains=(s,w)=>!!variants(w)&&variants(s).includes(variants(w))
// Preserve intact modifiers. Only allow a small set of grammatical insertions
// and detached predicates whose direction is checked separately.
function mentioned(text,term){
  if(contains(text,term))return true
  const plain=text.replace(/(?:昨天|今天|明天|之前|当时)的|(?:别|不要)(?=搬|带|放|用|拿|动|扔|寄|换|开)/gu,'')
  if(contains(plain,term))return true
  if(term==='保留')return /不要动|别动/u.test(text)
  if(term.length===2&&text.includes('被')){
    const [verb,noun]=term
    return text.includes(noun)&&new RegExp(noun+'[^,。!?]{0,6}被'+verb,'u').test(text)
  }
  return false
}
function fact(info,text,parts){
  const {terms,literals}=info
  if(!terms.length&&!literals.length)return 'unknown'
  const target=terms.at(-1)||literals.at(-1)
  if(!terms.every(w=>contains(text,w)))return 'unrelated'
  if(invalid.test(text)||info.resolved&&(!decided.test(text)||tentative.test(text)))return 'unknown'
  const dimension=/半径|直径|厚度|长度|宽度|高度|深度|容量|容积|字号|边距/u
  const asked=dimension.exec(info.stem)?.[0]
  if(asked&&dimension.test(text)&&!text.includes(asked))return 'conflict'
  if(info.slot.type==='ratio'&&/比例|配比|[:比]/u.test(text)&&includesAnswer(info,text))return 'support'
  const windows=[]
  for(const [i,part] of parts.entries()){
    if(!contains(part,target))continue
    // Preserve compound restrictions. A separately stated value may follow
    // the subject, but another named clause cannot supply its answer.
    const prev=parts[i-1]||'',next=parts[i+1]||''
    const external=info.resolved&&next&&decided.test(next)&&!inspectNumber.test(next)
    const caption=/(?:的话|[里上下中]|那[里儿])$/u.test(prev)?prev:''
    const continuation=scalarStart.test(next)||/^(?:我)?(?:准备|打算|计划)?从/u.test(next)||
      info.slot.verb&&next.startsWith(info.slot.verb)||info.resolved&&decided.test(next)&&!inspectNumber.test(next)
    const window=[caption,part,continuation?next:''].filter(Boolean).join(',')
    if([...terms,...literals].every(w=>contains(window,w)||external&&contains(next,w)))windows.push(window)
  }
  if(!windows.length)return 'unknown'
  const valid=windows.filter(s=>includesAnswer(info,s))
  return valid.length===1?'support':'unknown'
}

const common=/[我你咱们他她它这那在的把给跟是来不有了着去还会能要很也又都刚个让对时之中上下来没过从吗问说用有做]/gu
function evidenceWords(s){
  const base=variants(s).replace(quoted,' ').replace(atom,' ').replace(meta,' ').replace(common,' ')
  const runs=base.match(/[\p{Script=Han}]+/gu)||[]
  return {chars:unique(runs.join('').split('')),pairs:unique(runs.flatMap(w=>[...w].slice(1).map((c,i)=>w[i]+c)))}
}
function agreement(q,t){
  const a=evidenceWords(q),b=evidenceWords(t)
  const matched=a.chars.filter(c=>b.chars.includes(c))
  const paired=a.pairs.filter(w=>b.pairs.includes(w))
  return {chars:matched.length,covered:matched.length/Math.max(1,a.chars.length),pairs:paired.length}
}
function wording(info,text,parts,semantic){
  const {stem,terms,values:expected,literals}=info
  const hits=terms.filter(w=>mentioned(text,w))
  const {chars,pairs,covered}=agreement(stem,text)
  if(!chars&&!literals.length&&!expected.length)return 'unrelated'
  for(const d of directions)if(orientation(stem,d)*orientation(text,d)<0)return 'conflict'
  // Scope negation to the clause carrying the requested content. A negative
  // aside about a different action cannot reverse a positive statement.
  const strongest=parts.map(s=>({s,...agreement(stem,s)})).sort((a,b)=>b.chars-a.chars||b.pairs-a.pairs)[0]
  if(strongest?.chars&&polarity(stem)!==polarity(strongest.s))return 'conflict'
  if(expected.length||literals.length){
    if(hits.length!==terms.length)return 'unknown'
    if(literals.length&&!terms.length)return evidenceWords(stem).chars.length<=1||covered>=.66?'support':'unknown'
    if(!hits.length&&chars<2)return 'unknown'
    return covered>=.48||hits.length>=2?'support':'unknown'
  }
  if(terms.length&&hits.length===terms.length&&chars>=2&&covered>=.66)return 'support'
  // A high local rank is a hint only. Do not accept a near-identical
  // compound with an omitted modifier or a match consisting of one word.
  if(terms.some(w=>w.length>=3&&!hits.includes(w)&&
    (contains(text,w.slice(1))||contains(text,w.slice(0,-1)))))return 'unknown'
  if(semantic>=.64&&chars>=3&&(pairs>=1||chars>=4||covered>=.5)&&covered>=.36)return 'support'
  return 'unknown'
}

const result=(status,reason)=>({status,reason})
export function qualifyEvidence(info,sourceText,{semantic}={}){
  const text=clean(sourceText)
  if(!info||!text||text.length>480)return result('unknown','input')
  if(info.question&&!asks.test(text))return result('unrelated','question')
  if(info.heads.some(w=>!contains(text,w)))return result('unrelated','object')
  if(info.links.some(([a,b])=>!adjacent(text,a,b)))return result('unrelated','modifier')
  if(/假设|假如|举例|打比方|据说|听说|问我|帮我写|原话|原句|原文/u.test(text))return result('unknown','scope')
  if(info.literals.some(w=>!compact(text).includes(w)))return result('unrelated','literal')
  if(info.values.length){
    const status=alignValues(info,values(text))
    if(status!=='support')return result(status,'value')
  }
  const parts=clauses(text)
  if(!parts.length)return result('unknown','empty')
  if(info.mode==='fact')return result(fact(info,text,parts),'fact')
  return result(wording(info,text,parts,Number.isFinite(semantic)?semantic:0),'wording')
}

export function resolveQualifiers(info,strings,{scores}={}){
  if(!info||!Array.isArray(strings)||!strings.length||strings.length>240)return null
  for(const source of strings){
    const s=clean(source)
    if(!s||s.length>480)return null
  }
  const complete=Array.isArray(scores)&&scores.length===strings.length&&Array.from(scores).every(Number.isFinite)
  let index=null
  for(const [i,s] of strings.entries()){
    const high=complete&&scores.every((score,j)=>i===j||scores[i]-score>=.12)
    const r=qualifyEvidence(info,s,{semantic:high?scores[i]:undefined})
    if(r.status!=='support')continue
    if(index!==null)return null
    index=i
  }
  // A literal compound can also be interrupted by a short predicate
  // in a second question about exactly the same numbered item. Do not
  // treat mere word adjacency as an ordinal or a source identifier.
  if(index!==null&&info.mode!=='fact'&&info.question&&info.values.length&&
     info.terms.some(w=>w.length>=4)&&strings.some((v,j)=>{
    if(index===j||!asks.test(v)||alignValues(info,values(v))!=='support'||
       info.literals.some(w=>!compact(v).includes(w)))return false
    return info.terms.every(term=>{
     if(contains(v,term))return true
     for(let i=2;i<=term.length-2;i++){
      const a=term.slice(0,i),b=term.slice(i),p=v.indexOf(a),q=v.indexOf(b,p+i)
      if(p>=0&&q>=p+i&&q-p-i<=8&&!/[。;!?]/u.test(v.slice(p+i,q)))return true
     }
     return false
    })
  }))return null
  return index
}
