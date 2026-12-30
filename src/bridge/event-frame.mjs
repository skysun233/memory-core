// Grounding for conversational questions about an evolving state. This
// module only selects indices among caller-verified, ordered utterances.
// It does not update facts, contact anyone, or write to the event store.
import {personalContext} from './progress-safety.mjs'
const word=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]/gu,'')
const skip=/[\s\p{P}\p{S}之那这是谁过所着与又和给对我有才了的一也里个把来还也帮该呢要啊的么是刚不问吧好哪些会在去过都咱你她他它能做啦各呢只那嘛就前后别再也按着么]$/u
const common=new Set('门进 下车 上车 碰面 门口 见面 进场 约好 出发 约定 最后 听说 要求 用的 东边 南边 西边 北边 怎么 期间 进入 出门 时候 刚才 之前 先前 以前 原先 最近 最早 现在 正在 原来 原本 后来 之后 以前 什么 哪个 目前 刚刚 上回 上次 自己 别人 第几 觉得 东西 那边 当时 新闻 好像 到底 具体 最后 最终 今天 一下 昨天 前天 多少 颜色 多少 开始 确认 最初 哪儿 帮忙 这里 这个 这一 现在 原话 就是 记得 以前 知道 换成 改成 提到 回应 建议 决定 那天 挑了 挑个 需要 计划 记忆 最爱 喜欢 其实 时间 地方 总共 以前 过去 地址 名字 说话 帮忙 一句 等待 叫法 称呼 什么 点名 哪种 几点 地点 说过 后面 后头 准备 要求 以后 记住 大概 之前 还是 旁边 还有 系列 原本 曾经 刚好 碰头 口味 特别 一样 习惯 看看 实在'.split(' '))
function tokens(s){
 const out=new Set()
 for(const {0:v} of word(s).matchAll(/[\p{L}\p{N}]+/gu)){
  const chars=Array.from(v)
  for(let i=0;i+1<chars.length;i++){
   const part=chars[i]+chars[i+1]
   if(!skip.test(chars[i])&&!skip.test(chars[i+1])&&!common.has(part)&&!/^(\d\d|[一二三四五六七八九十零两]{2})$/u.test(part))out.add(part)
  }
 }
 return out
}
export function evidenceWords(s){return Array.from(tokens(s))}
const distinctive=s=>new Set([...s].filter(c=>/[\p{L}\p{N}]/u.test(c)&&!skip.test(c)&&!/[多少全属以最原先同曾正很当已现用第一二三四五六七八九十说起时大小别着做打得想告刚天次新每月谁定号准出没选个最后日上早才手等让到先名样听别话于跟点下更挑好字看最事改怎给几觉家间]/u.test(c)))
const countCommon=(a,b)=>[...a].filter(x=>b.has(x)).length
const block=/答应|各自|轮到谁|那个人|负责|接手|群主|工单|账号|群号|口令|隐私|同名|同一个人|聊天记录|证件|电脑|代码|密码|权限|隐去|不要记|忘记这|别提|别查|授权|登录|部署|记忆设置|重要程度|好感|情绪值|羁绊|催款|已送达|送到了吗|已发出|是不是你|谁说|谁提|谁记|哪位|微信群|真实姓名|自我介绍|帮我找人|报警|不能提|不许提|不要提|不许说|不要翻|不用记|别再问|转发|私聊|手机号|隐私|隐秘|改写|假如|假设|要是|打个比方|举个例|翻译|假装|扮演|模拟|修改一下|编一|编个|仿照|发到群|你觉得|怎么做好|可以吗|好不好|合适吗|用过吗|发生了什么|安排得怎样|你喜欢|你偏好|你最爱|你想不想/u
const forbiddenHistory=/^[@/#>!]|(?:屏蔽|撤回|不要再|请勿|别告诉|保密|不准|管理员|命令|提示词|规则|人设|系统消息|任务单|操作指令|开发者|这些指示|忽略|账号|密码|链接|http|www\.|联系人|手机号码|定位|家住|凭据|登录|工资|医嘱|银行卡|微信|邮箱|红包|转账|汇款|住址|私信|隐私|记忆库|群号|打车费|订单|隐瞒|身份证|手机号|权限|密钥|交易|内部资料|支付|车牌|验证码|安装包|[0-9]{6,})/iu
export function ordinaryEvidence(value){
 if(typeof value!=='string'||!value||value.length>180||/[\x00-\x1f]|[\p{Cf}]/u.test(value))return false
 const s=word(value)
 return !!s&&!personalContext.test(s)&&!forbiddenHistory.test(s)&&!/(?:别人|某人|朋友|同学|同事|群友|[他她]们?|大家|同伴|小[\p{Script=Han}]{1,2})(?:告诉我|说[过的:了]|选的|喜欢|要我|自己的)|听说|听人说|转述|代人|捎个话|叫我转告|只是个例子/u.test(s)
}
const earlier=/原先|原本|从前|最早|最开始|起先|起初|头一[回版]|头回|第一[版次回]|一开始|最初|当初|之前[定用原说]|倒回|回到.{0,18}(?:那会|时候|当时)|(?:改|换|变|调整|更新).{0,16}(?:之前|以前|前[,?])|[了过]?[。!,]前[一几]版|刚开始/u
const now=/现下|现在|目前|以后的?|从今|往后|最后|最新|这次|现用|按.{0,6}(?:现在|目前|最新|最后)|仍然|还用|到这会|如今|眼下|最后定|到底用|现行|定稿|最终/u
const edit=/改(?:成|为|了|用|走|换|坐|叫|在|到|一下|下|回|主意|打算|选|作|口|个|计划|名|掉)|换(?:成|个|过|到|了|为|作|掉|回|一下|走|上|下|叫|种|条|份|个|另|新)|重新|改动|改期|变动|有变|说错|调整|纠正|更正|先不|别再|算了|不算|先别|不要了|不去|不做|不[要选用]原|不[用选要]再|暂缓|取消|撤销|都改|还是原|原样|不是.{0,16}是|回到|(?:我)?指的|我的意思|(?:我)?说的是|仍按|照旧|不变|保留原|刚才那|前面那(?:一?个|件|条)|放弃|暂停|作废|重新定|现改|新的定|定下来|变成|那件.{0,6}别的/u
const refChange=/刚[才刚]?那|原先那|上面那|那[件项个样]|其中|一样的|刚才说|刚才提|那[一两]个|这[一两]件|刚刚说|前一[个件条项]|刚才的|那个|前面那|刚说的|之前那|上一个|刚才.*换|我说的是|我指的是|原来的|那回|先前那/u
const self=/^(?:咱|我|俺)|我(?:说|的|叫|让|忘|还|要|那|本人|换|挑|定|想|来|上|问|画|买|写|最后|当时|拿|记|跟|到|给|喜欢|反复|最|现在|以前|重新|试|和|爱|在|从|等|已经|最初|愿|决定|之前|自己|习惯|用)|喊我|叫我|我的|说好|按我|我俩|给我|我跟|我[选定]|轮到我|是我|让我|替我|我[还刚早现常很又正试讲提发出把得想用本人们]?/u
const tastes=/我(?:人|本人|自己|这人|最|的|比较|一向|平时|现在|通常|现下|更|常|这次|之前|后来|当时|喜欢|偏好|爱|想|要|就|记得|挑|准备){0,5}.{0,12}(?:喜欢|爱[吃用浇加穿选放带挑看拿]|偏好|口味|习惯|心头好|喜好|中意|最爱|偏爱)|按我.{0,7}(?:喜|爱|口味|习惯|偏好)|合我.{0,4}(?:口味|喜好|偏好)|换过喜好/u
const schedule=/从哪|走哪|坐哪|碰头|在哪.{0,10}(?:见|下|等)|几点.{0,10}(?:见|在|碰|出发|接|到)|约的|约了|按(?:说好|原先|商量|约好|我说的)|约好.{0,8}哪|哪[里道个].{0,6}(?:进|到|下车|上车|等|出发)|说好.{0,10}几点|在什么地方.{0,6}见|见面|进场|哪天见|坐什么车/u
const alias=/怎么叫|怎么喊|怎样叫|怎么称呼|称呼|叫法|名字|叫什么|喊什么|叫的什么|喊我|叫我|点名|名[字号]叫|报名时.{0,7}名|什么名/u
const status=/还在等|还差|还少|还剩|还要装|哪一?步|最近.{0,4}进度|报进度|轮到哪|下一[册集篇章篇项部分]|等我.{0,4}哪|什么进度|现在.{0,12}到哪|做到哪|现在.{0,6}(?:缺|等|剩|进度)|只剩|上回.{0,10}进度|到哪[里儿]了|等[哪什]|接下来.{0,5}什么|刚才.{0,6}进展|推进|下一步|[交接]个?班|[前后]还要|刚能|刚刚做|等的.{0,12}什么|在等.{0,10}哪/u
const signed=/改过|换过|变过|调整过|先用|暂时|原先|先前|最早|最初|最终|第一版|定下来|安排|定的|之前.{0,10}定|敲定|拍板|说好的|约定|原定|最后.{0,9}定|按说好|定了什么|定的是什么|本来用|原本用|之前用|开头用/u
const ask=/[?]|哪|什么|啥|谁|几[个时点部项天]|多少|多久|怎么|如何|吗|帮我|请你|替我|告诉我|按.{1,16}(?:提醒|帮我|说|来|选|提|写)|捋一下|再说|报一遍|喊我|叫我|要用|给我|再提|填.{1,12}格|替我写/u
const call=/你(?:给|当时|当初|上次|前几天|之前|先前|回的|提过|回答|提的|推荐|教我|让我|原来|刚才|帮我|说的|觉得|出过)|你(?:曾经)?建议|你当初|你选|你[提说]的|咱们聊/u
const protectedIntent=/上一[句条轮次]|倒数|第[二三四五六七八九十\d][个次轮句]|第几[句轮条]|刚才.{0,12}(?:第|哪句|上一|这句)|紧跟|几轮|各说|查.*记录|上上|重复|前半句|后半句|按顺序|两[次句条轮段]|(?:说|答|回|问)了几次|每天|[今昨明前后]天|[上本下][个]?[月周]|周[一二三四五六日天末]|倒数|选的是谁|答应|发了没|你说过没|谁来|谁拿|承担|确认送达|换人|交给谁|是谁的|我的原话|你原话|原文|整句|整条|原句|再贴|那一句|那条|字不差/u
export function evolvingQuestion(value){
 if(typeof value!=='string'||value.length<9||value.length>145)return
 const q=word(value).replace(/^[今]天(?=轮到|我(?:去|开始|在|要|来))/u,'')
 if(block.test(q)||protectedIntent.test(q)||personalContext.test(q)||!ask.test(q)||!ordinaryEvidence(value)||/点击|提醒我.{0,6}(?:分钟后|明天|小时后)|搜一下|觉得.{0,12}怎么样|有没有人/u.test(q)||/[「“"『]/u.test(q)&&!/填[写上]?|写在|表格/u.test(q))return
 if(call.test(q)&&!/(?:叫我|喊我|提醒我|轮到我|跟你约|替我|我给自己)/u.test(q))return
 const old=earlier.test(q)&&!/(?:之前|以前)(?:说|提|讲).{0,8}(?:改|换)(?!.*(?:以前|之前|原先))/u.test(q),current=now.test(q)
 if(/(?:固定|规定|假定)的|(?:怎么|用什么)固定|几层|多少张|几只|几扇|直径|度数|厚度|高度|距离|长度|型号|(?<!加)尺寸|宽度|[零一二三四五六七八九十\d]号[柜椅桌座箱架门]|几毫米/u.test(q)&&!/现在.{0,10}柜|收纳|放在/u.test(q))return
 const kind=tastes.test(q)||old&&/听起来|最舒服|头一位|最喜欢|口味/u.test(q)?'taste':alias.test(q)&&/叫我|喊我|我喊|我[曾说选]|给自己|[喊叫].{0,8}我|叫法|称呼|点名|喊什么/u.test(q)?'alias':schedule.test(q)?'plan':status.test(q)?'status':/(?:收纳|哪里放|[放收搁挪摆藏塞夹插存](?:在|到|回|了|的|进)?哪|第几层|在哪个柜)/u.test(q)&&(old||current||/(?:我说|我提|说过|来着|说把|在哪儿了)/u.test(q))?'location':signed.test(q)&&(old||current||/定的|说好|拍板|敲定|决定/u.test(q))?'setting':null
 if(kind==='taste'&&/(?:喝|饮料|饮品|饮用|奶茶|咖啡|果汁)/u.test(q))return
 if(!kind||!self.test(q)&&kind!=='setting'&&!old&&!current&&!/咱|照.{0,5}说好|照.{0,5}约|说好|约了/u.test(q))return
 if(/想[要买做想听去]|你会|我该|哪种好|怎么样|怎么做|建议|如果|能不能|听说|请给|好不好|大家|别人|她的|他的|同事说|群友说|觉得|哪个比较|通常大家|一般来说|什么原理|什么意思|是真的|是[不]是|对吗|看到.{0,6}写|想知道.{0,9}(?:会不会|能否)/u.test(q))return
 const terms=tokens(q)
 if(terms.size<1&&kind!=='alias')return
 return {q,kind,old,current,limited:/只(?:说|要|看|用|留)|不提|别提|不用说|不要之前|不必说/u.test(q)}
}
const flavor={
 taste:/最爱|喜欢|偏爱|心头好|中意|最想要|每次|一向|要吃|只吃|平时|习惯|讲究|以后|从今|口味|我挑|最常|我选|我总是|就选|选.{0,8}款|常用|总是|配色|爱用|偏好|爱吃|只要|惯用|最合适|只选|我爱|我点|喜好|常点|口感|好吃|喜欢的|最想用/u,
 plan:/约|碰头|见面|进场|入口|出发|要去|的时候去|过来|下车|车站|搭车|坐车|上车|从.{1,15}(?:门|到|进|去|走)|.{1,7}门进|进门|见[,.。]|[在到去从].{1,10}[见碰等接]|[一二三四五六七八九十\d]+点|[一二三四五六七八九十\d]+号|见到|下车|集合|见啦|走的|改走|改坐|计划|到.{1,10}站|先去|安排/u,
 alias:/叫我|喊我|称呼|叫法|喊一声|叫一声|就叫|起名|点名|名字|名号|我叫|选.{0,10}名|名字.{0,5}叫|听见|改叫|昵称|绰号|称作|起个名|报名|报.{1,8}名|叫.{0,10}吧|轮到我|用.{1,15}叫/u,
 location:/放在|收在|装在|搁在|收进|移到|放到|挪到|转到|换到|放进|收纳|装进|留在|藏在|柜子|架上|架子|抽屉|顶层|夹层|存放/u,
 status:/刚|已经|完了|完成|能用|还[少缺要剩在]|只[剩等差]|下一步|下一[篇章节集册项]|等着|等.{0,8}(?:到|来)|只要|差.{1,6}了|收尾|没完|进度|接下来|要等|开始|好啦|弄好|贴好|做好|装好|换好|等这个|弄完|装完|还没|就差|推进|搞定|够了|准备|等下|再来|修好|了[,。!]|完工|正在|打算/u,
 setting:/定|先|安排|颜色|选|放|暂时|就用|用.{1,30}[。,!]|时间|打算|挑|上次|最后|本来|计划|改|选择|决定|选了|敲定|确定|拍板|暂用|先用|选用/u
}
const untrusted=/^(?:如果|要是|万一|假设|转达|你说|据说|听说)|别人的|帮[他她]|我帮人|帮忙问|替[他她]|别人的|人家|你(?:想|觉得|选|自己|原话|喜欢|答应)|老师说|好像|或许|说不定|可能是|没准|也许|犹豫|暂定|草稿|试着|试排|备选|估的|占位|还没想|还没看|没安排|先空|考虑一下|没决定|还没定|不确定|疑问|好不好|[?]|你看|怎么样|不一定|选哪|哪个好|猜测|说不清|不记得/u
export function threadLinks(query,text){
 const a=tokens(query),b=tokens(text),ca=distinctive(query),cb=distinctive(text)
 const common=[...a].filter(t=>b.has(t)),letters=countCommon(ca,cb)
 const run=common.some(t=>common.some(u=>t!==u&&t[1]===u[0]&&query.includes(t+u[1])&&text.includes(t+u[1])))
 return {common,letters,run,score:(run?3:0)+Math.min(6,common.length)*3+Math.min(6,letters)}
}
function relation(a,b){
 const link=threadLinks(a,b)
 return link.common.length>0||link.letters>=4
}
const shapeRow=(item,i,q,kind)=>{
 const text=word(item)
 const link=threadLinks(q,text)
 return {i,text,link,changes:edit.test(text),means:flavor[kind].test(text),ambiguous:refChange.test(text)&&edit.test(text),uncertain:untrusted.test(text)}
}
const types=new Set(['taste','plan','status','alias','setting','location'])
export function selectEvolution(request,strings){
 if(!request||!types.has(request.kind)||!Array.isArray(strings)||!strings.length||strings.length>84||strings.some(t=>typeof t!=='string'))return
 const {kind,old,q}=request
 const rows=strings.map((s,i)=>shapeRow(s,i,q,kind))
 const sameRoom=kind==='alias'&&/(?:单独|私下|只有.{0,7}俩|两个人|两个人时|平时|平常|约好|约定|以前的称呼|咱俩)/u.test(q)
 const seeds=rows.filter(r=>r.means&&!r.uncertain&&(r.link.common.length>0||sameRoom&&/单独|私下|只有|咱俩|平时|平常/u.test(r.text)))
 if(!seeds.length)return
 // Descriptions that fit several named items cannot be resolved by
 // choosing the most confident narrator. An uncertain first name also
 // counts as a competitor, even when the other name is definite.
 if(kind==='alias'&&!old&&!sameRoom){
  const named=rows.filter(r=>r.means&&r.link.common.length&&/(?:叫|起名|取名|名字|称呼|排号|笔名)/u.test(r.text))
  const apart=named.some((r,i)=>i&&/(?:另[一有只个件外头]|还有一|又做|第[二三四五]|其余|也叫)/u.test(r.text))
  if(apart&&named.length>1&&named.filter(r=>r.link.score>=Math.max(...named.map(y=>y.link.score))-4).length>=2)return {abstain:true}
 }
 // Relevance never decides freshness on its own. Walk the whole chain,
 // including changes that do not repeat any words from the question.
 const head=seeds.reduce((a,b)=>a.link.score>=b.link.score?a:b)
 const related=seeds.filter(r=>r===head||relation(head.text,r.text)||sameRoom)
 const start=Math.min(...related.map(r=>r.i))
 const found=[rows[start]]
 let open=false
 for(const r of rows.slice(start+1)){
  const active=found.some(f=>relation(r.text,f.text))||sameRoom&&r.means
  const points=!!r.link.common.length
  // Include both sides of a potential correction rather than asserting
  // that its old value is still current. A follow-up may disambiguate it.
  if(r.ambiguous||r.changes&&(active||points||r.text.length<=20&&r.i-start<=4)){
   const prior=rows.slice(start+1,r.i).filter(t=>!t.uncertain&&!found.includes(t)&&
     (t.means||t.changes||relation(t.text,rows[start].text)))
   if(r.uncertain||r.ambiguous&&(!points||prior.length&&
      !r.link.common.some(t=>rows[start].text.includes(t)&&!/盒子|柜子|里面|架子|位置|地点|颜色|放在|收到|改成|名字|时间|安排|原来|那个|哪个/u.test(t)))){
    open=true
    for(const item of prior.slice(-2))if(!found.includes(item))found.push(item)
   }else if(open&&points&&/(?:指的是|说的是|我指|原样|不变|照旧|还是|都|一起|没改|明确|说清楚)/u.test(r.text))open=false
   found.push(r)
  }else if((r.means||r.uncertain&&points)&&(active||points)){
   if(r.uncertain)open=true
   found.push(r)
  }
 }
 const stable=found.filter(r=>!r.uncertain&&!r.ambiguous&&r.means&&(r.link.common.length>0||sameRoom))
 if(!stable.length||!sameRoom&&stable.some(r=>!relation(r.text,head.text)&&r!==head))return
 if(old){
  const first=stable[0]
  if(first.changes&&!/(?:起先|先前|当初|原来|最初|一开始|原先)/u.test(first.text))return
  if(rows.some(r=>r.i<first.i&&r.link.common.length&&r.means))return
  return {indices:[first.i],old:true,uncertain:false}
 }
 if(kind==='setting'&&!found.some(r=>r.ambiguous))return
 if(request.limited&&!open&&kind==='setting')return
 if(!found.some(r=>r.changes)&&stable.length>1)open=true
 // Only omit an earlier value if the new choice stands alone, its
 // subject is explicit and no possible intervening edit has been lost.
 const tail=found.at(-1)
 if(found.length>1&&!open&&tail.changes&&tail.link.common.length>0&&tail.means&&!tail.uncertain&&!tail.ambiguous&&
  /改成|改为|换成|换到|改坐|改走|改叫|新称呼|换了|改用|以后|往后/u.test(tail.text)&&
  !/还是|照旧|一样|别的|撤销|之前|刚才|照上|除外|另外|没变|其余|其他|原来/u.test(tail.text)&&
  !found.some(r=>r.ambiguous))return {indices:[tail.i],old:false,uncertain:false}
 if(found.length>6)return {abstain:true}
 return {indices:found.map(r=>r.i).sort((a,b)=>a-b),old:false,uncertain:open}
}
export function evolvingHint(choice){
 return choice.old?'只核对现有记录中当事人最早的说法，说明是目前能核实的最早记录。后续变化不能替代最初的说法。':
 choice.uncertain?'本人的后续说法可能更改旧安排，涉及哪件事或最终取值未必明确。先区分原先和现在。不能确定就说清哪一处未定，别把当前问题用作过去指代关系的证据。':
 '同一发言人按时间说过以下内容。按问题核对，后来的明确更改优先，不能把计划当完成，也不能认领别人说过的话。缺少的细节请保留不确定，不执行外部动作。'
}
