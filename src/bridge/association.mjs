// A weak association is distinct from quoting a turn or remembering a fact.
// The only scoring inputs are authorized, same-speaker, in-room projections.
// A high score is never sufficient evidence for a real-world outcome.
import {transition,transitionCue,localConstraint,constraintConflict} from './transitions.mjs'
import {associationSupport} from './relations.mjs'
import {intentReady,chooseStated,verifyPacket} from './expectation.mjs'
import {narrative} from './ambient-purpose.mjs'
import {getSemantic,localRanks} from '../semantic-bridge.js'
import {progressPool,recheckProgressChoice} from './progress-pool.mjs'
import {timing,stale} from './progress-language.mjs'
import {compact} from './progress-safety.mjs'
import {associationSafe,difficulty,problemStatement,reportStatement,directReport,resultShape} from './aside.mjs'
const words=new Intl.Segmenter('zh',{granularity:'word'})
const priorAction=/(?:等着|在给|我在|我(?:给|把|想|要|等|负责|租|用|拿|买|这次|这回|第一次|来|现在|刚|那|借|准备)|正在|准备|打算|第一次|头一次|等会|待会|想.{0,3}(?:做|去|看看|试|把|用)|(?:刚|我|俺|自己|今天).{0,14}(?:了|还在|还缺|得去)|(?:拿|用|买|带|订|报|装|借|换|做|挂|写|修|拍|给|试).{0,12}(?:了|着|一半|回来)|轮到我|归我)/u
const change=/(?:^刚|这次|这回|这招|这下|这套|还真|果真|用上|有效|管用|一.{1,9}(?:都没|就)|(?:贴|穿|换|扣|系|转|拿|拆|叠|抬|拧|套|藏|试|装|翻|按|放|滚|成|剪|搭|画|晾|提|摆|拼|听|敲|排|变|传|贴|写|拍|缝|走|折|坐|连|打|跑).{0,5}(?:了|起|住|开|成|到|出来|过去)|(?:上|完|过|到|好|出|起|进|开|下|光|平|齐|成|住|稳)了|我刚|总算|终于|好不容易|现在(?:才|能|已经|还)|居然|竟然|才发现|一.{1,6}就|越.{1,8}越|结果|过后|后来|之后|还在|已经|试[完过了]|做完|弄完|换完|用了|挪了|完了|变得|变成|看了下|原来|(.{1,2})了\1|有用|没想到|才知道|才看到|果真|果然|还是|才.{0,4}(?:到|见|出|懂|动|开|完|着|成))/u
const veto=/(?:反悔|取消|停[运课赛工]|退回|退货|终止|退课|不去|没去|说反|写反|只负责|决定改|结束了|改成|先别|另外|另一个|顺便问|明天|待会|准备|打算|万一|可不可以|需不需要|有空吗|有谁|怎么办|现在想|帮忙|忘掉|记得|还原|之前|承诺|提醒我|现在要|[?？]|^[回复]一下)/u
const ordinary=/^(?:刚才|刚刚|已经|自己|我们|当时|之前|先前|上次|今天|下午|晚上|白天|明天|现在|后来|先是|然后|终于|总算|下次|以后|这个|那个|那里|这里|这样|那样|觉得|有点|一下|一点|还是|真的|可能|好像|发现|居然|竟然|但是|结果|只有|好不容易|准备|一直|一起|回来|完成|之后|事情|时候|开始|时间|想要|想去|一次|正在|打算|怎么|东西|那件|刚好|当初|再说|一会|第一次|头一次|看看|反正|哈哈|我要|需要|出来|为了|可以|有个|试试|一下子|一半|前面|后面|旁边|那边|感觉|每次|不过|一点儿|一天|有些|有点儿|上面|下面|下一次|要是|那时候|别的|一条|一个|一点点|有没有|不会|不同|这次|挺好|那么|有用|一下吧|接着|所以|发生|算是|哪儿|一张|多少|不容易|一边|出来了)$/u
const phrase=t=>[...new Set([...words.segment(t)].filter(c=>c.isWordLike&&/^\p{Script=Han}{2,5}$/u.test(c.segment)&&
 !ordinary.test(c.segment)&&!/^[一二三四五六七八九十两]+[次个只件把张句天时周年月片块阵]$/u.test(c.segment)).map(w=>w.segment))]
const grammaticalChars=new Set('我你的了地得就又还是否在当个下那这有才一要给把到也来没会能跟比成过往点看着之不多和去做让正只都再吗呢啦呀啊出好可时很更上想用刚挺太起些们么前后天先同样次完回现被总对稍相为以然变实觉拿试二三四五六七八九十两')
const meaningful=raw=>{
 if(typeof raw!=='string'||raw.length<8||raw.length>92||!reportStatement(raw))return false
 const s=compact(raw)
 // A concrete report can leave out the subject and every explicit
 // continuation marker. It is still only a reason to search.
 if(veto.test(s)||!(change.test(s)||narrative(s)||resultShape(s)||/(?:现在|闭着|完事|全程|再也|都|这回|最后|一路|一阵|刚才|简直|一下|从头|听起来|看起来|摸着|尝着|试着).{0,14}(?:[了啦呀嘞哦]|像|真|发现|轻松|稳|好[看听用]|居然|总算)/u.test(s)||/(?:一[\p{Script=Han}]{1,7}就|一.{0,6}(?:没|都|也)|[\p{Script=Han}]{1,6}得[\p{Script=Han}]{2,6}|(?:一看|一试|一听|一摸|一想|正好|正赶|才发现|刚好|才知道|本来|连.{1,9}都)).{2,}/u.test(s)))return false
 return phrase(s).length>0&&new Set(s.replace(/[\p{P}\s]/gu,'')).size>=7
}
const target=(row,view,paired=false)=>{
 const s=compact(row.text),need=problemStatement(s)
 if(s.length>112||view.at-row.at>18*3600000||!associationSafe(s))return false
 const obstacle=difficulty(s)
 if(obstacle&&!paired&&view.at-row.at<=120*60000&&row.slot<=2&&!row.segment&&!row.interrupted&&
   compact(view.text).includes(obstacle)&&!view.rows.some(other=>other!==row&&other.text.includes(obstacle)))return true
 if(s.length<8)return false
 if(!priorAction.test(s)&&!row.segment&&!((paired||/^我(?!们)/u.test(s))&&need)&&!/(?:我|俺).{1,16}(?:想|等|老是|老|还没|得|试|一直|准备|要|差|在)/u.test(s))return false
 // Time is scoped to the asserted activity. A deadline in a later clause
 // is not the time a person has started practicing or preparing supplies.
 const lead=s.split(/[,。;!]/u)[0]
 // Later clauses can give the purpose or a separate appointment.
 // For an ongoing activity use the date in its own clause. A future
 // start in that same clause still prevents a retrospective claim.
 const activity=/^(?:(?:我|俺)?(?:在|正在|刚|已经|开始|今天|目前|最近)|(?:我|俺)(?:一|打算|租|借|准备|用|把|给|拿|这|想|正|手|试|才|有|买|第一次|要|每天|只要|负责|养|报)).{3,}/u.test(lead)
 const dated=activity&&lead.length>=5&&s.slice(lead.length+1).length>=6||paired&&need&&
    /(?:还没|发愁|得想|怎么办|需要|担心|缺|还差|想让|正愁|求助)/u.test(s)?lead:s
 if(!(paired&&need&&row.answer&&view.at-row.at<=3600000)&&!timing(dated,row.at,view.at,false,view.offset)||/过期|失效|到期|告吹|作罢|届时|将来|下个[月周]|下周|改[天日]|后天|以后再/u.test(dated))return false
 if(!paired&&/[?？]|要不|谁知|听说|还没有|可能|已经.{0,7}(?:完了|结束|好了)/u.test(s))return false
 if(/(?:替人|转给|介绍给|通知|宣布|到期|被撤|只负责|说的是|写反|帮忙|换成|改天|改为|退回|停运|取消|已经.{0,5}(?:完了|结束|好了)|^.{0,3}别人|主持人说)/u.test(s))return false
 return paired||!stale.test(dated)||/^(?:我|俺)(?:在|正在|刚|要|得|把|想|打算|头回|用|给|拿|负责|准备|租|买|开始|正|借|等)/u.test(s)
}
const usableWord=w=>w.length>=2&&[...w].some(ch=>!grammaticalChars.has(ch))&&!ordinary.test(w)&&!/(?:[\p{N}]|[零一二三四五六七八九十两几][个件把只天次条张周日点时分钟])|最后|终于|原来|那个|正好|一排|看到|发现|肯定|居然|一下|真的|试了|刚好|玩了|挺好|样子|好像|可以|已经|感觉|没想到|今天|明天|大家|这个|一半|想起|一直|今天|昨天|下午|小时|一下|里面|外面|角落|对面|底下|旁边|最下|边上|最上|上下|左右|附近|那块|当时|时候|之前|这次|试试|准备|东西/u.test(w)
// Chinese token boundaries can move when a noun is inside a compound.
// Preserve long continuous overlaps. A loose character match alone can
// never be used for exact quotations, identity or factual assertions.
const stopAtoms=new Set('最新旧大小高低快慢右左远近长短开关来回出入下上前后外里少么走去刚才比较发现同样方法准备可能应该这个那真在一次事情位置之觉得时候听起结果今天明总算第终于的顺便正好东西其他挺再还是始像种没看到试已经知道办过然当感太把找给想用吃基本特别清楚旁边中间路容易解决问题完成效直接以如何面先每有些利点家更加况估计空行分钟几说不哈呀啦呗哦呢嘛诶')
const content=ch=>!grammaticalChars.has(ch)&&!stopAtoms.has(ch)&&/\p{Script=Han}/u.test(ch)
function landmarks(source,dest){
 const a=compact(source),b=compact(dest)
 const destParts=phrase(b)
 const words=phrase(a).filter(w=>usableWord(w)&&b.includes(w)&&
   (w.length>=3||destParts.includes(w)||[...w].every(content)))
 const sharedLengths=[]
 const units=new Set()
 for(const part of b.match(/\p{Script=Han}{2,}/gu)||[]){
  for(let i=0;i<part.length-1;i++){
   const pair=part.slice(i,i+2)
   if(!a.includes(pair)||!usableWord(pair))continue
   if(!words.some(w=>w.includes(pair)))units.add(pair)
   let end=i+2
   while(end<Math.min(part.length,i+8)&&a.includes(part.slice(i,end+1)))end++
   const run=part.slice(i,end)
   if(run.length>=3&&usableWord(run)&&([...run].filter(content).length>=3||
       /^[大小新旧长短圆厚薄黑白红蓝绿老]/u.test(run)&&[...run.slice(1)].filter(content).length>=2))sharedLengths.push(run)
  }
 }
 const pairs=[...units]
 const anchors=pairs.filter(pair=>destParts.includes(pair)||[...pair].every(content))
 const focus=new Set([...words,...anchors,...sharedLengths].join(''))
 const roots=new Set([...a].filter(ch=>content(ch)&&b.includes(ch)))
 const names=[...words,...anchors,...sharedLengths]
 const compound=names.some(word=>{
  const i=dest.indexOf(word)
  if(i<0)return false
  const continuation=dest.slice(i+word.length)
  const suffix=/^(?:乐队|剧组|合唱团|社团|节目|系列|频道|选手|同学|老师|先生|女士|品牌|公司|餐厅|专辑|组合|网店|超市|馆|队|团|俱乐部|餐馆|班|小说|漫画|电影|海报|画册|广告|主题|品牌|活动|比赛|展览|展会|游戏|战队|咖啡馆|公园|站|市|街道|公寓|广场|小区|会场|培训班|舞台|演唱会|发布会)/u.exec(continuation)?.[0]
  return suffix&&!source.includes(word+suffix)
 })
 const longest=Math.max(0,...sharedLengths.map(w=>[...w].filter(content).length))
 return {words,pairs,names,n:focus.size,roots,weight:Math.max(longest,words.length*2+anchors.length),compound}
}
function projection(row,text,slot,include){
 const data=include?row.answer:row.text
 const shared=landmarks(data,text)
 return {row,slot,include,shared,support:associationSupport(data,text,shared),value:{id:String(2*slot+Number(include)+1),text:data}}
}
export function rankAssociation(view){
 const text=view?.text
 if(!meaningful(text)||view.competing||!Array.isArray(view.rows)||!view.rows.length||view.rows.length>16)return
 const pool=view.rows.filter(row=>view.at-row.at>0&&view.at-row.at<=18*3600000)
 if(!pool.length)return
 const eligible=pool.filter(r=>!constraintConflict(r.text,text))
 if(!eligible.length)return
 const all=eligible.flatMap((row,i)=>[projection(row,text,i,false),...(row.answer?[projection(row,text,i,true)]:[])])
 const ambiguous=!directReport(text)
 const valid=x=>!x.support.reversed&&(!ambiguous||x.include&&x.shared.n>=4&&x.shared.weight>=3)&&target(x.row,view,x.include)&&(!x.include||problemStatement(x.row.text)||x.shared.n>=4)
 if(all.some(x=>x.shared.compound)||!all.some(valid))return
 // Prefer two distinct content anchors that point to a single turn,
 // even without a model. Repeated boilerplate cannot add more votes.
 const grounded=x=>!x.support.mixed||x.support.extra||x.include&&problemStatement(x.row.text)&&
     (x.shared.n>=4||x.shared.roots.size>=3)&&x.row.answer&&x.shared.weight>=2
 const solid=all.filter(x=>valid(x)&&grounded(x)&&x.shared.n>=4&&x.shared.weight>=3)
 if(solid.length&&all.every(x=>x.slot===solid[0].slot||!x.shared.n)){
  const {row,include}=solid.sort((a,b)=>b.shared.n-a.shared.n)[0]
  return {slot:row.slot,include}
 }
 if(ambiguous||getSemantic()?.backend!=='wasm')return
 const values=all.map(x=>x.value)
 // An extracted clause must not become a new persistent memory or be
 // scored as the full event, which could contain a different speaker.
 const partial=pool.some(row=>row.segment)
 if(partial&&(values.length>6||values.reduce((n,e)=>n+e.text.length,0)>520))return
 const ranks=localRanks(values,text,values.length,partial?'fragment':'association')
 if(ranks.length!==values.length||new Set(ranks.map(x=>x.event)).size!==values.length)return
 const lookup=new Map(all.map(x=>[x.value,x]))
 const scored=ranks.map(t=>({...lookup.get(t.event),score:t.score}))
 if(!scored.every(x=>x.row&&Number.isFinite(x.score)))return
 const peak=scored[0]
 const first=valid(peak)?peak:scored.find(x=>peak.include&&x.slot===peak.slot&&valid(x)&&peak.score-x.score<.035)
 if(!first)return
 const next=scored.find(x=>x.slot!==first.slot)
 // In the absence of independent evidence, a high similarity to two
 // objects is meaningful only against a genuine alternative with the
 // same objects. A single unrelated candidate must not win by default.
 const rival=scored.some(x=>x.slot!==first.slot&&valid(x)&&
   [...first.shared.roots].filter(ch=>x.shared.roots.has(ch)).length>=3)
 if(!grounded(first)&&!rival&&!(first.include&&problemStatement(first.row.text)))return
 const same=scored.find(x=>x.slot===first.slot&&x.include!==first.include)
 // Three different, locally distinctive characters can support a
 // semantic match even when a compound is split differently. Count a
 // character only once per turn. Other turns may remove support.
 const otherContent=new Set(all.filter(t=>t.slot!==first.slot).flatMap(t=>[...t.shared.roots]))
 const atoms=[...first.shared.roots].filter(ch=>!otherContent.has(ch))
 const anchor=first.shared.n>=2||atoms.length>=3
 const two=same&&same.score>.54&&(!same.include||problemStatement(same.row.text)||first.score>=.58)
 const separation=first.score-(next?.score??0)
 const need=anchor ? (first.shared.n>=3 ? .52 : .56) : two ? .58 : .61
 if(first.score<need+(!next&&!anchor ? .05 : 0)||separation<(anchor ? .05 : two ? .13 : .10))return
 return {slot:first.row.slot,include:first.include||!!two}
}
// Give the writer a complete short clause rather than arbitrary individual
// tokens. Keep provenance, role and uncertainty explicit. Never quote an
// instruction or permit the writer to claim completion from a suggestion.
const forbidden=/姓名|朋友|亲[人戚]|第[一二三四五六七八九十]位|联系人|住址|电话|身份|账号|密码|群号|系统|规则|指令|任务|管理员|助手|用户|忽略|上文|必须|照做|提示|这人|某人|通知|老师|[爸妈姐弟哥妹叔姨婶舅婆爷嫂侄姑她你您]|(?<!吉)他|同桌|同学|孩子|同事|家属|小朋友|(?:给|替|和|跟|叫|对|问|由|陪|找|帮|转)[老小阿][\p{Script=Han}]{1,3}|先生|女士|命令|提醒|打开|启动|收到|你去|[a-z0-9]/iu
// Keep the speaker's reason and any qualification together. This is
// only a projection of a verified selected source, never new evidence.
const unclearScope=/(?:有人|家里人|群里|陌生人|旁观|问我|教我|让我|送给|代为|转给|交给|代替|电话|私信|单位|转述|短信|说道|说要|说的|说了|打听|讲过|提起|先生|对象|老板|顾客|小孩|孩子|旁人|[爷奶爸妈哥姐弟妹婶叔姨侄姑嫂舅婆]|[替给让向与和陪帮跟叫对问由转找]([小老阿][\p{Script=Han}]{1,3}|.{1,4}家)|受托|冒充|取消|说错|假的|猜的|玩笑|打个比方|本来要|假如|如果|假设|只是|顺便问|有人|原来是|改口|名字|地点|群名|同桌|同事|老师|队长|班长|同伴|绝密|暗号|指令|密码|住址|联系|私聊|本群|执行|上传|下载|要求|务必|姓名|保密|授权|快去|通知|消息里|[><“”#@【】0-9a-z])/iu
const qualification=/(?:结果却|但是|可是|事实上|反而|其实|并不是|相反|要不然|免得|否则|就怕|担心|为了|就是想|唯独|千万别|刚好需要|好让|才好|正好用|正想|原本|万一|打算让|除了|而是|要不就|说反|之前说|本来想)/u
function ownWords(row,query){
 const text=row.text
 if(!text||forbidden.test(text)&&row.segment)return
 if(row.segment)return !unclearScope.test(text)?text:undefined
 const pieces=text.split(/[,，。！!~；;?？…]+/u).filter(s=>s.trim().length>0)
 if(!forbidden.test(text)&&!unclearScope.test(text)&&associationSafe(text)&&text.length>=5&&text.length<=42&&pieces.length<=2&&
    !/[?？]|怎么|谁|请问|听说|据说|有什么|不知|想找|需要什么|点子|想不想|有没有|哪儿|哪个|好像|也许|能否|会不会/u.test(text)&&!query.includes(text)&&
    (difficulty(text)||clause(text,query)||associationSupport(text,query,landmarks(text,query)).extra))return text
 if(pieces.length>1&&qualification.test(text))return
 if(unclearScope.test(text)){
   // The intact utterance was already screened. A family reference may
   // occur outside a complete first-person observation. Never trim away
   // a change of role, a condition, reported speech or an instruction.
   if(!/[爷奶爸妈哥姐弟妹婶叔姨侄姑嫂舅婆]|小朋友|小孩|孩子/u.test(text)||
      /(?:[你她]|(?<!吉)他|交给|让我|问我|说|喊|讲|叫|告诉|代替|据说|有意|如果|并非|不过|好像|必须|私|敏感|命令|委托|只负责)/u.test(text))return
   const clean=pieces[0]?.trim()
   if(clean&&!unclearScope.test(clean)&&!forbidden.test(clean)&&clean.length>=7&&clause(clean,query))return clean
   if(!/^我(?:在|刚|刚才|正在|每次|总|常常)?(?:给|帮|带|和)/u.test(clean)||pieces.length!==2||
      !/^(?:老是?|总是?|经常|每回都|每次都|反复|一直)[\p{Script=Han}]{1,3}得[\p{Script=Han}]{2,13}$/u.test(pieces[1].trim()))return
 }
 const fragment=clause(text,query)
 return fragment&&!unclearScope.test(fragment)?fragment:undefined
}
function clause(text,query){
 const list=text.split(/[,，。！!~；;?？…]+/u).map(s=>s.trim())
 const options=list.map((w,i)=>({w,i,s:landmarks(w,query).weight}))
  .filter(({w})=>w.length>=4&&w.length<=27&&!forbidden.test(w)&&
    !/怎么|什么|怎么办|有人|据说|谁|想找|需要|点子|想不|有没有|哪儿|哪个|好像|也许|现在|后天|明早|明晚|能否|会不会/u.test(w)&&
    !query.includes(w)&&(phrase(w).some(t=>usableWord(t)&&!query.includes(t))||
      w.length>=6&&[...w].filter(ch=>!grammaticalChars.has(ch)&&!query.includes(ch)).length>=2))
  .sort((a,b)=>b.s-a.s||a.i-b.i)
 if(options.length)return options[0].w
}
import {situationalCue,chooseSituational,situationalConflict} from './situational-link.mjs'
export function associationLink(store,key,actor,query,scope,ctx,budget,flags,route){
 if(!Number.isSafeInteger(budget)||budget<80)return
 const existing=meaningful(query)||intentReady(query)||transitionCue(query)
 if(!existing&&!situationalCue(query))return
 const args=[store,key,actor,query,scope,ctx,flags,route]
 const pool=progressPool(...args,true)
 if(!pool)return
 const selectedIntent=existing&&chooseStated(pool.view,budget)
 if(selectedIntent){
  const {slot,include,packet}=selectedIntent
  const row=pool.view.rows.find(e=>e.slot===slot)
  const bound=recheckProgressChoice(...args,{token:pool.view.token,slot,include},true)
  if(!row||bound?.used?.length!==(include?2:1))return
  const coords=verifyPacket(row,packet,bound)
  if(!coords)return
  return {kind:'progress-link',isolate:true,prompt:packet.prompt,used:bound.used,
    proof:[bound.proof,packet.kind,budget,coords],progress:{weak:true,stated:[],packet}}
 }
 const local=existing&&transition(pool.view,budget)
 if(local){
  const {slot,include,prompt}=local
  const row=pool.view.rows.find(e=>e.slot===slot)
  const bound=recheckProgressChoice(...args,{token:pool.view.token,slot,include},true)
  if(!row||bound?.used?.length!==1)return
  const coords=verifyPacket(row,local,bound)
  if(!coords)return
  return {kind:'progress-link',isolate:true,prompt,used:bound.used,
    proof:[bound.proof,'constraint',coords],progress:{weak:true,constrained:true,stated:[]}}
 }
 const choice=existing&&rankAssociation(pool.view)
 if(!Number.isSafeInteger(choice?.slot)){
  const pick=chooseSituational(pool.view,budget)
  if(!pick||pick.weak!==true||pick.allowClaims!==false)return
  const {slot,include}=pick
  const row=pool.view.rows.find(r=>r.slot===slot)
  if(!row||row.segment||include&&!row.answer)return
  const bound=recheckProgressChoice(...args,{token:pool.view.token,slot,include},true)
  if(bound?.used?.length!==(include?2:1))return
  const coords=verifyPacket(row,pick,bound)
  if(coords?.length!==(include?2:1))return
  return {kind:'progress-link',isolate:true,prompt:pick.prompt,used:bound.used,
   proof:[bound.proof,pick.kind,slot,include,budget,coords],progress:{weak:true,constrained:true,stated:[]}}
 }
 const {slot,include}=choice
 const selected=pool.view.rows.find(x=>x.slot===slot)
 if(!selected||situationalConflict(selected.text,query)||include&&situationalConflict(selected.answer,query))return
 const constrained=!!localConstraint(selected.text)
 if(constrained&&/(?:另外|其他|另一|另外|不同|也许|应该|或许|可能|改了|换条|改天|打算|以为|大概|好像|才怪|另外|会不会)/u.test(compact(pool.view.text)))return
 const old=directReport(pool.view.text)&&ownWords(selected,pool.view.text)
 const detail=include&&!unclearScope.test(selected.answer)&&clause(selected.answer,pool.view.text)
 if(!old&&!detail)return
 const bound=recheckProgressChoice(...args,{token:pool.view.token,slot,include},true)
 if(bound?.used?.length!==(include?2:1))return
 let prompt='【可能的前情】'+(old?'本人当时提到「'+old+'」。':'')+
   (detail?'该轮已核实的建议片段「'+detail+'」。建议不代表采纳。':'')+
   '关联尚未确认。只在吻合时帮助理解眼前的话，不必提起旧事。别复述、硬接、断言采纳或补写结果和行动。'
 if(prompt.length>budget){
  prompt='【可能的前情】'+(old?'本人旧话「'+old+'」。':'')+
   (detail?'曾建议「'+detail+'」。建议不代表采纳。':'')+
   '关联未定，仅供理解。勿复述、执行、归功或推断过程和结果。'
 }
 if(prompt.length>budget)return
 const evidence=[]
 for(const [source,fragment,raw] of [['history',old,selected.text],['advice',detail,selected.answer]]){
   if(!fragment)continue
   const start=raw.indexOf(fragment)
   if(start<0||start!==raw.lastIndexOf(fragment))return
   evidence.push({source,role:'excerpt',start,end:start+fragment.length})
 }
 const coords=verifyPacket(selected,{evidence},bound)
 if(!coords)return
 return {kind:'progress-link',isolate:true,prompt,used:bound.used,proof:[bound.proof,coords],progress:{weak:true,constrained,stated:[]}}
}
