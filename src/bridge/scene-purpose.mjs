import {evidenceWords} from './event-frame.mjs'

const fold = s => s.normalize('NFKC').toLowerCase().replace(/[\p{Cf}\s]/gu,'')
const incidental = /^(?:大家|有人|一直|正在|已经|虽然|突然|结果|真的|终于|总算|居然|竟然|发现|出来|下来|拿到|回家|分钟|小时|周末|好久|感觉|晚上|打算|希望|期待|想要|好看|确实|好玩|开心|好像|最近|难得|好不|那么|这样|一定|只有|每次)$/u

// A chain of overlapping bigrams refers to one mention. Repeating it
// or finding a substring of it cannot supply a second independent detail.
function anchors(q,s) {
 const hits = evidenceWords(q).filter(t=>!incidental.test(t)&&s.includes(t))
 const spans = new Set()
 for(const t of hits){
  let i = q.indexOf(t)
  while(i!==-1){
   let end = i+t.length
   while(end<q.length && /[\p{L}\p{N}]/u.test(q[end]) && s.includes(q.slice(i,end+1)))end++
   spans.add(q.slice(i,end))
   i=q.indexOf(t,i+1)
  }
 }
 const all=[...spans]
 return all.filter(a=>!all.some(b=>a!==b&&b.includes(a)))
}

const report = /新闻|报道|报导|据说|听说|转发|热搜|媒体|记者|头条|通报|预告|宣传|广告|视频里|电视里|电影里|小说里|故事里|直播里|网上说/u
const simile = /比喻|比作|形容成|就像|简直像|像是[一只个]|好比|宛如|如同|犹如|仿佛|好似|像极了|像.{1,15}(?:似的|一样|一般)/u
const other = /(?:替|帮|给|为)(?:别人|他|她|人家|同事|朋友|同学|邻居|室友|孩子|家人|客户|客人|[爸妈哥姐弟妹])|(?:^|[,。!]|我(?:的)?|隔壁|路过的|旁边的?|那[个位家]|有[个位])(?:姑娘|小孩|客人|店主|老板|路人|同事|网友|小伙子?|男生|女生|朋友|邻居|同学|室友|同桌|同伴|队友|亲戚|别人|他|她|[爸妈哥姐弟妹]{1,2})(?:们)?(?:那|的|家|说|问|想|爱|也|刚|最近|今天|已经|打算|准备|终于|又|在|要|买|订|换|选|拿|找到|开始|喜欢|讨厌|最|去|用|带|把)/u
const beneficiary = /给我(?!看|发|讲|说)|送我|帮我|让我|陪我|替我|和我|跟我|邀我|我们一起/u

// A pronoun in a later clause can describe someone acting in a scene
// the speaker is watching. Check who owns the object or the decision.
function anotherGoal(q,shared){
 return q.split(/[,。!;]/u).some((part,index)=>{
  if(!other.test(part)||beneficiary.test(part))return false
  if(!index||!/^([他她]们?)(?:又|也|刚|已经|在)/u.test(part))return true
  return shared.some(a=>part.includes(a))||/想|决定|打算|准备|喜欢|挑选|买了|买到|订了|换了/u.test(part)
 })
}
const technical = /用多[大长宽高粗厚]|多少(?:钱|克|斤|公斤|厘米|毫米|升|瓦|伏|度)|怎么(?:清洗|清洁|消毒|安装|拆卸|维修|保养|收费|计费|保存|运输|操作|接线)|什么(?:字体|材质|型号|规格|原理|意思)|保质期|使用方法/u
const practical = /请教|请问|想问|问问|咨询|怎么(?:样才|才能|操作|处理|办|做|用|装|拆|洗|修|调|开|关|写|读|算|走|买|卖|存|换|保养|清理|收费)|如何|哪里(?:有|买|卖|修)|(?:收费|价格|尺寸|规格).{0,6}(?:多少|怎样|如何|多大)|能不能|能否|是否可以|可不可以|有什么用|保质期/u
const repurposed = [
 /转卖|卖掉|二手出售|退货|转手|捐掉|扔掉|处理掉/u,
 /清洗|清洁|消毒|保养|维修|修理|修好|拆开修|换零件|(?:送|拿|交|寄)(?:去|到|给|往).{0,12}修|送修|返修/u,
 /陈列|展品|展柜|展览|博物馆|展厅/u,
 /贴.{0,4}标签|印刷|字体|印错|少印|贴歪|招牌|包装设计/u,
]
const changed = /换个?话题|另外一件|另问|顺便问|说点别的|与.{1,12}无关|改作|改造(?:为|成)|当作|用作|拿.{1,12}当|把.{1,16}(?:做成|制成|当成|改成|变成)|用来(?:当|做|装饰)|另有用途/u
const recall = /记得|记不记|原话|原文|说过|聊过|提过|问过|来着|回忆|之前|以前|上[回次]|当时|按(?:照)?我|我的(?:喜好|口味|偏好)|那件事/u

// Check the role of the shared span, rather than rejecting all mentions
// of a colour, name, image or quotation anywhere in a sentence.
function representation(q,a){
 const pos=q.indexOf(a),left=q.slice(Math.max(0,pos-14),pos),right=q.slice(pos+a.length)
 return /(?:名叫|名为|取名|叫做|叫作|[个家间座款只部本位]叫|名字是|命名为|配色是|颜色是|色号是|画的是|印着|绣着|画着|印了|绣了|画了|刻了|长得像|就像|简直像|好像一|好像个)(?:一?[幅个只张朵条台辆件把枚座块款种本架]|[^,。!]{0,6}的)?[《「“"]?$/u.test(left)||
  /^(?:[》」”"]?的)?(?:色(?:系|号|调|[,.。!的])|造型|图案|形状|主题|模型|标志|标识|图标|印花|字样|三个字|两个字|这个词|同名|风格的|牌的|牌子|纹样|标本|玩具|贴纸|海报|插画|广告|招牌)/u.test(right)||
  /[《「“"]$/u.test(left)&&/^[》」”"]/u.test(right)
}

const facets = [
 /[吃喝尝咬嚼拌煮烤炖炒煎]|味道|口感|入口|上菜|出锅|端上/u,
 /[读翻写抄]|阅读|笔记/u,
 /试穿|穿上|穿着|换上|戴上|戴着|尺码|合身/u,
 /练习|练了|训练|排练|演出|上场|开练/u,
 /[听唱弹奏]|声音|响了|响起/u,
 /报名|排队|排到|入场|进场|入座|轮到|名额|座位/u,
 /挑选|比较|选[了个中到好]|挑[了个中到好]|选哪|对比|选项|二选一/u,
 /安装|拆卸|装好|修理|修好|坏了|故障|送修|返修|(?:送|拿|交|寄)(?:去|到|给|往).{0,12}修|接通|调试/u,
 /租|居住|搬家|搬进|看房|入住|住在/u,
 /拍摄|拍[了张照到]|镜头|快门/u,
]
const opportunity = /轮到|排到|排了|排队|打折|降价|还剩|剩下|还[有能].{0,6}(?:位|名额|机会)|空出|有空|有货|补货|开[售放场]|到货|(?:终于|总算|刚刚?)到[啦了]|拿到|到手|送来|送到|寄到|收到了|买到|领到|分到|分给我|带我|带回|给我|轮上|轮着|摆在我|就在眼前|摆好了|终于能|总算能|刚好能|正好能|可以试|试[了过完好]|试一|试着|选一个|挑一个|比一下|对比|二选一|准备好了|翻出来|到了现场|开始了/u
const personalGoal = /我.{0,26}(?:想|[盼怕愁烦嫌爱]|喜欢|希望|期待|准备|打算|在意|介意|宁可|宁愿|受不了|总是|从来|每次|一向|向来|习惯|指望|偏好|讨厌|坚持|很难|一直|最好)|最[爱怕烦想]|特别喜欢|很想|很怕|一直想|一直在|一直等/u

// Three outcomes: incompatible, corroborated, or insufficient on its own.
// A nearby elliptical reply can still rely on adjacency in the last case.
export function practicalQuestion(query){
 const q=fold(query)
 return !recall.test(q)&&technical.test(q)&&
   /[?]|请问|怎么|为什么|什么|如何|多少|多大|多长|吗[。!]*$/u.test(q)
}

export function sceneRelation(query,previous){
 const q=fold(query),s=fold(previous)
 const shared=anchors(q,s)
 const conflict=report.test(q)||simile.test(q)||changed.test(q)||
   anotherGoal(q,shared)||
   (practical.test(q)||practicalQuestion(q))&&!recall.test(q)||
   repurposed.some(re=>re.test(q)&&!re.test(s))||
   shared.some(a=>representation(q,a)!==representation(s,a))
 if(conflict)return 'different'
 if(!shared.length)return 'unknown'
 if(shared.length>1)return 'supported'
 const a=shared[0],current=q.replaceAll(a,' '),prior=s.replaceAll(a,' ')
 if(facets.some(re=>re.test(current)&&re.test(prior))||
    opportunity.test(current)&&personalGoal.test(s))return 'supported'
 return 'unknown'
}

// Apply only to unsolicited lexical candidates. Focused history requests,
// reminder rules and verified facts have their own evidence requirements.
export function incidentalScene(query,previous,ageMinutes){
 if(typeof query!=='string'||typeof previous!=='string'||query.length>300||
    previous.length>480||recall.test(query)||!personalGoal.test(previous))return false
 const relation=sceneRelation(query,previous)
 return relation==='different'||relation==='unknown'&&ageMinutes>1080&&
   !/[?？]|吗|哪|什么|谁|多少|推荐|建议|怎么|提醒/u.test(query)&&
   /[,，。!！]|刚|已经|今天|现在|居然|了$/u.test(query)
}
