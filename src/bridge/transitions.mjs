// Only a local conversational cue. No completion, cause or actor is
// inferred. The speaker and the exact source are checked by progressPool.
import {compact,progressBarrier} from './progress-safety.mjs'
import {associationSafe,directReport} from './aside.mjs'
import {timing} from './progress-language.mjs'
const minute=60000
const guarded=/(?:[\p{L}]{1,5}家的|[a-z0-9@“”「」『』?？:：\u0000-\u001f]|[你您她]|(?<!吉)他|他人|咱们|我们|人家|别人|家人|亲戚|同伴|对方|顾客|邻居|同[学事桌]|朋友|群友|客人|师[兄妹傅父弟]|老师|队[长友]|班长|同屋|室友|舍友|同窗|小[朋友孩]|[爸妈姐哥弟妹爷奶婆叔姨舅婶]|太太|老板|孩子|主人|徒弟|同僚|同组|同队|这个人|[跟和向问叫喊说见陪让替给帮带]人|[给与问对帮和向跟喊陪替叫说]小|[住地]址|电话|消息|通知|记录|会员|报名|证件|联系人|隐私|姓名|秘密|工作|权限|账号|密[码钥]|聊天|发给|转发|转述|讲过|收[到款]|安排|付款|设置|角色|系统|提示|规[则定]|[命指]令|传给|规定|启用|执行|打开软件|发[布送]|推荐|必须|任务|关机|暂停|停止|用户|配置|助理|助手|提醒|该不该|下次|后来又|知道|引用|假装|假设|说|告诉|提到|讨论|希望|据说|担心|计划|听到|看到|听见|拍到|见到|传来|要不|帮忙|估计|可能|没准|好像|大概|或许|以为|如果|不想|不要|不能|别[人再提问看听说]|不再|不是|没有|依旧没|没能|不是真的|差点|不如|替|算了|作废|才是|换[成了过个]|忘记|改了|搞错|弄错|其实|笑话|玩笑|小说|故事|例句|台词|电视|影片|视频|书里|画里|广告|剧[里中])/iu
// Normalization is only a parsing aid. Evidence remains verbatim.
const ours=value=>compact(value).replace(/^(我|俺)家的(?!人|小孩|亲戚|客人)/u,'$1的')
const localText=value=>typeof value==='string'&&value.length>=3&&value.length<=50&&
 !progressBarrier(value)&&associationSafe(value)&&!guarded.test(ours(value))
const clean=s=>ours(s).replace(/[!。~…,啦呀啊诶呢]+$/gu,'')
const action='[扣合关推拉拧扭挪移搬插塞放装打接转拎提抬举抱拆分穿挂贴粘绷卸抹拖包照揭压敲捏握按切撑卷锁系取连夹解摘撕吸对捞拔洗刷冲缝摁拍顶开倒折捋戴调亮响发]'
const result='[住起到开平动紧通下进出回过齐上稳走掉直完着牢好满净清对入去高来准]'
const complement='((?:来|去|住)|(?:[\\p{Script=Han}]{1,4}))?'
const negative=new RegExp('('+action+')不('+result+')'+complement+'(?:了)?$','u')
const positive=new RegExp('('+action+')(?:得|了个|得很)?('+result+')'+complement+'(?:了|了哦)?$','u')
const tail=s=>(s||'').replace(/了(?:哦)?$/u,'')
const initial=/^(?:(?:刚才|刚刚|刚|今天|这次|这回|现在|刚试过|刚试了|我|俺|自己|还好|原来|结果|后来|这下|一下子|一下就|试了下|再试一次|试了几次|试了试|总算|终于|还是|真的|竟然|居然|一下|才|还真|这才|一把|倒是|就|好歹|好在|能|可以|又|已经|[,。])){0,12}$/u
const leading=/^(?:我|俺|今天|这回|这次|刚刚|刚才|这[个只把张件根条对架辆片台扇]|那[个只把张件根条对架辆片台扇]|试了|折腾|怎么|一直|半天|刚试)/u
const plain=/^(?:我(?:的|这|刚|试|把|弄|一|在|想|用|买|还|刚刚|家)?|俺|今天|刚才|这次|这回|这个|这张|这扇|这把|那把)/u

const ads=/(?:今天|然后|刚才|这次|这回|现在|刚刚|倒是|已经|刚|一口气|一炉|一次|一连|终于|总算|真的|好歹|能|可以|这下|一下子|一直|这才|怎么也|怎么都|总也|还是|连续|还|竟然|居然|还真|一下就|[,。])+$/u
function nameOf(topic){
 const t=topic.replace(ads,'')
 if(initial.test(t)||/^(?:我|俺)?(?:这次|这回|今天|刚刚|现在|一口气|一炉|一次|刚才|连续|连|终于|总算|能|这下|[,。]){0,8}$/u.test(t))return ''
 const n=t.replace(/^(?:这次|这回|今天|现在|后来|刚才|刚|这下|[,。])+/u,'')
   // Strip a first-person marker or a fabrication verb, not the
   // possessor of a smaller part (left case / right case, cup / lid).
   .replace(/^(?:我|俺)(?:(?:自制|自己做|做|订|定|印|买|写|组装|挑|租|画|借|选|新买|缝|带|用|折|造|编)?的)?/u,'')
   .replace(/^[这那][个只把本张件根条对架辆片台扇盆块副套颗]/u,'')
 return /^[\p{Script=Han}]{2,12}$/u.test(n)?n:null
}
function sameObject(old,subject){
 return subject===''||subject!=null&&old!=null&&old.length>=2&&
   (old===subject||old.endsWith(subject)||subject.endsWith(old))
}
function stateHistory(s){
 const m=negative.exec(s)
 if(!m||!leading.test(s)||/(?:明天|下周|以后|曾经|以前|总有一天|一直以来|从来|才怪|可能|听起来|我看这|我猜)/u.test(s))return
 const topic=s.slice(0,m.index)
 if(/(?:别人|俩|两边|两只|不同|[和与及或]|各自|同时|另外|另一个|不知|没试|怀疑|还以为|差一点)/u.test(topic)||
    /(?:但|不|没|又|也|会|似|应该|可能|才怪|假|结果|希望|算|还|再|[,。])/u.test(tail(m[3])))return
 if(!(plain.test(topic)||/^(?:怎么|一直|半天|试了|折腾)/u.test(topic)))return
 if(/(?:[老小阿][\p{Script=Han}]{1,3}的|(?:家|店|公司|单位|馆|站|班|组|厂|楼|网页|网页上|手机里|视频里|地址|附近)的|[的给向陪让和问跟帮替]那(?:位|个)|[给让叫喊陪找帮代替跟和问向])/u.test(topic))return
 if(topic.length<2||topic.length>32||topic.split(/[,。;]/u).length>2)return
 return {type:'form',subject:nameOf(topic),action:m[1],result:m[2],tail:tail(m[3])}
}
// Prefer a count paired with a predicate and an explicit unit.
// Bare numbers, approximate headcounts, and bare "个" are ambiguous.
const amount='[零一二两三四五六七八九十百千]{1,7}'
const numberOK=x=>/^(?:(?:[一二两三四五六七八九]千)?(?:零?[一二两三四五六七八九]百)?(?:零?[一二两三四五六七八九]?十)?(?:零?[一二两三四五六七八九])?)$/u.test(x)&&!/^零/u.test(x)&&x.length>0
const unit='(?:个人|人|位|个座位|把椅子|个位置|毫米|厘米|分钟|小时|张票|件|份|页|张|条|个名额)'
const limit=new RegExp('(?:至多|最多|至少|只能|至多只能|起码|总共只有|限额|上限|下限|还缺|还差|差了|只差|差着|多了|少了|高了|低了|窄了|宽了|长了|短了)(?:能|要|有|还|再|等|等待|容纳|容得下|坐下|坐|来|带|装|放|留|凑齐|凑够|需要|得|放得下|相差|是|为){0,3}('+amount+')('+unit+')(?:才能|才行|左右|了|就行|就好|都行|起步|这样|就能|才能开始|才能开|才能玩|才够|才可以|才开|才能用)?$','u')
const amountReport=new RegExp('^(?:我|今天|刚刚|刚才|终于|结果|现在|好在|这次|这回|今晚|这下|一数|一量|居然|才|竟然|原来|后来|已经|刚|最后|一共|总算|就|只|还|都|[,。]){0,8}(来了|到了|来了整整|来了足足|来了差不多|来了将近|凑够了|凑齐了|剩下|还差|差了?|只有|剩了?|多了|少了|高了|低了|长了|短了|用了|花了|等了|写了|印了|找到了|拿到|买了)('+amount+')('+unit+')(?:了)?$','u')

const units=u=>/^(?:个人|位|人)$/u.test(u)?'people':u
// Keep an amount attached to its predicate. Both the verb and the
// classifier must agree, even for two capacities of the same object.
const quantity='(?:(百分之)('+amount+')|('+amount+')(毫米|厘米|分钟|小时|千米|米|下|次|本|瓶|块|张|页|份|条|件|枚|个|只|圈|格|层|辆|斤|步|颗|盒|包|秒|分|朵|碗|杯)([\\p{Script=Han}]{0,5}))'
const perform='(讲|撑住|支撑|承受|举起|托住|吹出|充到|达到|搬动|搬|抬|装|放|举|装进|抬起|投进|跑|游|跳|吹|做|打|写|印|背|烤|煮|吃|喝|弹|拍|画|折|编|读|摘|种|绕|抱|抛|踢|钓|挂|塞)'
const capacity=new RegExp('(?:最多|至多|只能|最多只能|最多能|至多只能)(?:再|能|一次|连续|连){0,2}'+perform+'(?:得下|下)?'+quantity+'(?:了)?$','u')
const production=new RegExp(perform+'(?:得下|下|了)?'+quantity+'(?:了)?$','u')
function metric(s,old){
 const m=(old?capacity:production).exec(s)
 if(!m||(!old&&!/(?:了|能|终于|总算|现在|这下|这回|今天|这次)/u.test(s)))return
 const subject=nameOf(s.slice(0,m.index))
 const object=tail(m[6])
 if(!old&&subject==null||m[5]==='个'&&object.length<2||
    /(?:里|都|才|就|又|也|没|不|还|先|后|但|而|该|那|再|会|多|少|快|左右|只是|差点|竟然|来|去|应该)/u.test(object)||
    !numberOK(m[3]||m[4]))return
 return {type:'metric',subject,action:m[1],unit:m[2]||m[5],object,amount:m[3]||m[4]}
}
function countHistory(s){
 const m=limit.exec(s)
 if(!m||!plain.test(s)||/(?:名字|称为|听|要去|也许|万一|或是|比方|例如|我问|叫|跟|让|跟着|可以吗|说好|规定|限制|定个|不准|不让|要求|姓名|场地在|地点|出发|地址|合同|指令|派人|公司|名叫|病|工作|家里)/u.test(s))return
 if(!numberOK(m[1]))return
 if(s.slice(0,m.index).split(/[,。;]/u).length>2||s.slice(0,m.index).replace(/我(?:订的|定的|选的|租的|借的|买的|的|在|把|看|量的)?/gu,'').length>16)return
 return {type:'count',unit:units(m[2]),amount:m[1],prefix:s.slice(0,m.index),limit:m[0]}
}
// Two complementary participant roles with opposed abilities. Do not
// match on verb or speaker alone. A positive report has to fill the
// missing direction, not repeat a direction already known to work.
const side='(我(?:这边)?|对面|对方|那边)'
const polarity=new RegExp('^(?:之前|刚才|刚刚|本来|现在|原本|但是|可是|反过来|反倒|而|但)?'+side+
 '(?:倒是|倒|却|明明|这边|还是|一直|就是|确实|是)?([听看])([不得])([到见清])'+side+'(?:了)?$','u')
const notice=new RegExp('^(?:(?:好了|好啦|行了|刚才|现在|刚刚|这下|这次|总算|终于|再试一次|刚试了|这回)[,。]?){0,4}'+side+
 '(?:也|总算|终于|刚才|现在|这回|已经){0,4}(?:能|可以)?([听看])(?:得)?([到见清])'+side+'(?:了|啦|了呀|了啊)$','u')
const endpoint=s=>s.startsWith('我')?'我':'对面'
const leg=(from,to)=>endpoint(from)+'>'+endpoint(to)
const opposite=(from,to)=>from.startsWith('我')!==to.startsWith('我')
const sharp=r=>r==='清'?'clear':'perceived'
const senseText=v=>typeof v==='string'&&v.length>=5&&v.length<=45&&
  !progressBarrier(v)&&associationSafe(v)&&!/[?？:"“”@「」\n\r]/u.test(v)
function contrast(raw){
 if(!senseText(raw))return
 const bits=compact(raw).replace(/[。!~]+$/u,'').split(/[,;。]/u)
 if(bits.length!==2)return
 const a=polarity.exec(bits[0]),b=polarity.exec(bits[1])
 if(!a||!b||!opposite(a[1],a[5])||leg(a[1],a[5])!==leg(b[5],b[1])||
    a[2]!==b[2]||a[3]===b[3]||sharp(a[4])!==sharp(b[4]))return
 const need=a[3]==='不'?a:b
 return {type:'sense',action:need[2],result:sharp(need[4]),direction:leg(need[1],need[5])}
}
function front(raw){
 if(!senseText(raw))return
 const m=notice.exec(compact(raw).replace(/[。!~]+$/u,''))
 if(!m||!opposite(m[1],m[4]))return
 return {type:'sense',action:m[2],result:sharp(m[3]),direction:leg(m[1],m[4])}
}
export const directedReport=s=>!!front(s)
export function localConstraint(raw){
 const pair=contrast(raw)
 if(pair)return pair
 if(!localText(raw)||raw.length<5||raw.length>38)return
 const s=clean(raw)
 return stateHistory(s)||(plain.test(s)&&metric(s,true))||countHistory(s)
}
function reported(raw){
 const changed=front(raw)
 if(changed)return changed
 if(!localText(raw))return
 const s=clean(raw)
 const again=new RegExp('(?:还是|依然|仍然|仍旧|也|还|又|依旧)(?:没能|没法|没有|没)('+action+')('+result+')(来|去|住)?(?:了)?$','u').exec(s)
 if(again){
  const subject=nameOf(s.slice(0,again.index))
  if(subject!=null)return {type:'form',action:again[1],result:again[2],tail:again[3]||'',subject,status:'blocked'}
 }
 if(!directReport(ours(raw)))return
 if(/(?:另[一外]|其[余它他]|换了|重新|有人|改天|但|结果又|还是没|不|没|别|假|明天|下次|叫|想|以为|只要|可能|似乎|大概|或许|已经是|刚说|如今是|准备|明明|好像|打算|得试)/u.test(s))return
 const progress=metric(s,false)
 if(progress)return progress
 const a=positive.exec(s),change=/([亮响])了$/u.exec(s)
 if(a||change){
   const m=a||change
   const subject=nameOf(s.slice(0,m.index))
   if(subject!==null&&/(?:了|来|去|得|住|动|开|上|通|下|进|过|好|到|稳)$/u.test(s))
     return {type:'form',subject,action:m[1],result:m[2]||'起',tail:a?tail(m[3]):'来'}
 }
 const m=amountReport.exec(s)
 if(m&&numberOK(m[2]))return {type:'count',unit:units(m[3]),predicate:m[1],amount:m[2]}
}
function consistent(old,cur){
 if(old.type==='count'&&cur.type==='metric'){
   const linked=old.prefix.endsWith(cur.action)||old.prefix.includes(cur.action+'的')||
      (cur.action==='讲'&&/演讲|讲解|讲课|讲座|分享/u.test(old.prefix))
   return !cur.subject&&!cur.object&&old.unit===cur.unit&&linked&&
     (!/米$/u.test(old.unit)||/跑|游|搬|抬/u.test(cur.action))
 }
 if(cur.type!==old.type||cur.action!==old.action||cur.result!==old.result||cur.unit!==old.unit)return false
 if(cur.type==='sense')return old.direction===cur.direction
 if(cur.type==='metric')return (!cur.object||old.object===cur.object)&&sameObject(old.subject,cur.subject)
 if(cur.type==='form')return old.tail===cur.tail&&sameObject(old.subject,cur.subject)
 const p=cur.predicate,u=cur.unit
 if(u==='people')return /^(?:来了|到了|凑够|凑齐|差|只有|剩)/u.test(p)
 if(/米$/u.test(u)){
   if(/^高|^低/u.test(p))return /高|低/u.test(old.limit)
   if(/^长|^短/u.test(p))return /长|短/u.test(old.limit)
   return /差|多|少/u.test(p)
 }
 if(/小时|分钟/u.test(u)){
   const waiting=/等/u.test(old.prefix+old.limit)
   if(/等/u.test(p))return waiting
   if(/用|花/u.test(p)&&waiting)return false
   return /差|多|少|用|花|剩|只有/u.test(p)
 }
 if(/印|写|买|找|拿/u.test(p))return old.prefix.includes(p[0])
 return /差|多|少|剩|只有/u.test(p)
}
// A second, less specific retrieval path must not resurrect a conflicting
// subject, direction, unit or predicate rejected by this grammar.
export function constraintConflict(source,query){
 if(typeof source!=='string'||typeof query!=='string')return false
 const old=localConstraint(source)
 if(!old)return false
 const cur=reported(query)
 if(/(?:另[外一]|其他|不同|另一[只套个件]|别的)/u.test(query))return true
 if((old.type==='count'||old.type==='metric')&&/[一二三四五六七八九][一二三四五六七八九](?:个|位|人|本|张|克|毫米|份|页)/u.test(query))return true
 if(old.type==='form'&&old.subject&&query.includes(old.subject)){
   const m=new RegExp('('+action+')('+result+')(?:了|过|的)'+old.subject,'u').exec(query)
   if(m&&m[1]!==old.action)return true
 }
 return old.type==='sense'?!cur||!consistent(old,cur):!!cur&&!consistent(old,cur)
}
export const transitionCue=raw=>!!reported(raw)
export function transition(view,budget){
 if(!view?.rows?.length||view.competing)return
 const cur=reported(view.text)
 if(!cur)return
 const row=view.rows[0]
 const age=view.at-row.at
 if(row.slot!==0||row.segment||row.interrupted||row.digression||row.gaps>1||
   age<=0||age>60*minute||!timing(row.text,row.at,view.at,true,view.offset))return
 const old=localConstraint(row.text)
 if(!old||!consistent(old,cur))return
 for(const other of view.rows.slice(1)){
  if(view.at-other.at>120*minute)continue
  if(cur.action?other.text.includes(cur.action):
     units(cur.unit)==='people'?/[人位]|座位|椅子|名额/u.test(other.text):other.text.includes(cur.unit))return
 }
 const prompt='【可能的前情】本人当时提到「'+row.text+'」。可能有关。只接眼前的话，不复述、不执行旧话，不推断同一物件、原因、成败或采纳。'
 if(prompt.length>budget)return
 return {slot:row.slot,include:false,prompt,evidence:[{source:'history',role:cur.type,start:0,end:row.text.length}]}
}

// Rendered claims are checked against the current report, not against
// what the old difficulty might have become. All values below are local
// to this request and never stored as facts.
export function reportFor(source,current){
 const previous=localConstraint(source)
 if(!previous)return
 const event=reported(current)
 const text=clean(current)
 const status=event?.status||(/(?:还[在是]|依旧|仍旧|仍然|一直|又|再也|现在)?(?:没|不行|卡[着住]|打不开|弹开)|试着|原因|知道为什么|只是想|差点|以为/u.test(text)?'blocked':
   /(?:能|可以|得)(?!到|了|很)|条件允许/u.test(text)?'ability':'actual')
 return {previous,event,status}
}
function amountValue(value){
 if(!value)return
 if(/^[0-9]+$/u.test(value))return Number(value)
 let n=0,d=0
 for(const c of value){
   const u=({十:10,百:100,千:1000})[c]
   if(u){n+=(d||1)*u;d=0;continue}
   d='零一二三四五六七八九'.indexOf(c==='两'?'二':c)
   if(d<0)return
 }
 return n+d
}
const knownMeasurement=new RegExp('(?:'+perform+'(?:得下|下|来了|到了|到|了|完|出|成|过|住)?|(?:来了|到了|一共|总共|用了|花了|等了|凑齐了|只差|剩下|差了?|高了|低了|多了|少了|长了|短了))?(百分之)?([零一二两三四五六七八九十百千\\d]{1,7})(个人|小时|分钟|厘米|毫米|千米|人|位|米|下|次|本|瓶|块|张|页|份|条|件|枚|个|只|圈|格|层|辆|斤|步|颗|盒|包|秒|分|朵|碗|杯)?','gu')
const perceptual=/(你(?:这边)?|您|对面|对方|那边)(?:(?:都|也|还|已经|刚刚|刚|才|这下|现在|能|能不能|可以|终于|总算|可算|一下就|还是|这回|又|倒是|就|确实|真的|真是|恢复)){0,8}([听看])(?:得)?([到见清])(?:了)?(你|您|对面|对方|那边)?/gu
function replySide(s){return s.startsWith('你')||s.startsWith('您')?'我':'对面'}
export function fitsReport(raw,report){
 if(!report)return true
 const {previous,event,status}=report
 const c=compact(raw)
 if(!c||c.includes('?')&&!/(?:不就|难道|岂不|明明|不是已经|怎么可能没)/u.test(c))return true
 if(previous.type==='sense'){
  for(const m of c.matchAll(perceptual)){
   if(/(?:之前|先前|原来|原先|刚开始|起初|那时|当时|以前)/u.test(c.slice(0,m.index)))continue
   if(m[2]!==event?.action||!event?.direction?.startsWith(replySide(m[1])+'>')||
      m[4]&&replySide(m[1])===replySide(m[4])||event?.result!=='clear'&&sharp(m[3])==='clear')return false
  }
 }
 if(event?.amount&&event.unit){
   for(const m of c.matchAll(knownMeasurement)){
     const value=amountValue(m[3])
     const unit=m[2]||m[4]
     if(!unit||value==null)continue
     const prior=/(?:之前|原来|当时|以前|先前|原先|还记得|上次|那时)/u.test(c.slice(0,m.index))
     const expected=prior?previous:event
     if(units(unit)!==expected.unit)continue
     if(value!==amountValue(expected.amount)||m[1]&&expected.action&&m[1]!==expected.action)return false
   }
 }
 if(previous.type==='form'){
   const verb=previous.action
   const mention=new RegExp(verb+'(?:得|了个)?(?:'+previous.result+'|好|完|成|住|动|妥)(?:来|去|了|的|啦|呀|嘛|哇|啊|咯|$)','gu')
   for(const m of c.matchAll(mention)){
     const lead=c.slice(0,m.index)
     if(/(?:没|没有|没能|还没|没法|未|不能|不敢|不是|并非|无法|并没有|别|不要|还不能说|我不曾)(?:我|你|帮你|已经|亲自|动手|是|说|能|就){0,5}$/u.test(lead))continue
     if(/(?:我|咱们?|俺)(?:这边|刚才|刚刚|动手|亲自|已经|终于|也|又|来|先|在|才|早就|帮你|给你|替你|把它){0,8}$/u.test(lead))return false
     if(/(?:你|您).{0,8}(?:亲手|亲自|自己动手|动手|自己修)/u.test(lead))return false
     if(status!=='actual'&&!/(?:能|可以|会|得|先|不妨|试着|等你|只要|要是|如果能|万一能|盼你|希望你|就差|看能不能)$/u.test(lead)&&
        !/得/u.test(m[0]))return false
   }
 }
 return true
}

