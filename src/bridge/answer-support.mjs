// A veto for missing evidence. Query text can identify a question or a clue,
// never prove authorship, delivery, or what an earlier answer contained.
import {exchangeRequest} from './exchange-evidence.mjs'
const compact=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]/gu,'')
const quote=/[「『“‘"']([^」』”’"'\n]{1,400})[」』”’"']/gu
const past=/刚才|刚刚|方才|[你我]刚|(?:上|前|倒数)(?:一|两|二|上|个|第[一二三\d])?[轮条句段次回天周]|那(?:天|次|时|会|回)|当时|当初|之前|先前|前面|以前|此前|原先|上文|昨[天晚日夜]|今早|前阵|曾经|的时候|时[,。]|(?:说|提|聊|问|答|发|讲|写|选|给|回)过/u
const wording=/原[文话句]|措辞|完整的?[话句]|哪句话|那[句条段]|前半句|后半句|上一?[条句轮]|答复|回复|回答|回我|回的|怎么回|怎么答/u
const speech=/说|讲|问|回复|回[答我了的过]|答|解释|教|形容|提醒|告诉|提|发|写|猜|选|推荐|决定|喜欢|意见|建议|名字|取名|起名|主意|承诺|答应|吐槽/u
const memory=/记不记得|还记得|记得吗|有印象|记不清|忘了|想不起|来着|翻[翻出下]|找[出回找]|复述|原样|再[念读说发贴讲]一遍/u
const hole=/哪|什么|啥|谁|几[个点份次句话条天段字时]|多少|如何|怎么|怎样|咋|何时|什么时候|是否|是不是|有没有/u
const compose=/假如|假设|假装|如果我|模拟|扮演|造句|举例|译成|翻译|润色|改写|续写|仿写|写一[句段条篇封]|(?:帮我|替我|麻烦你|给我)(?:再|重新|新|另外)?(?:拟|想[个一]|写(?!过|的|了)|编|起[个名]|取[个名]|画|改|设计)|怎么回.{0,6}(?:合适|得体|礼貌|自然)|(?:不用|别|不要|不必)(?:再)?(?:查|提|找|翻|回忆|复述)/u
const now=/(?:^|[,。!?;])(?:那|所以|不过|那你|你|我)?(?:现在|下次|这回|这次|接下来|以后|明天|重新|再帮我).{0,20}(?:怎么办|怎么做|怎么回|该|要不要|能不能|可以|帮|想个|建议|写|画|修改)|(?:应该|要|该)怎么(?:办|写|回|做|说|接|选|改)|你觉得.{0,18}(?:怎么样|好不好|好看|如何|怎么改|合适|行吗)/u
const retrieval=/想看|念一遍|贴出来|再(?:发|说|念|读|贴)(?:给我|我|一次|一遍|一下)|原封不动|发我一下|翻出来/u
const presentTask=/现在|接下来|下次|今天|明天|怎么办|怎么做|怎么处理|怎么改|怎么写|怎么接|需要改|能用吗|合适吗|好听吗|好不好|好看吗|押韵吗|顺口吗|再解释|再帮|看起来|你觉得/u

// Recipients ("我跟你说", "你回我") and a listener asked to remember
// something are not the author. For a question about a response to my
// earlier message, the last independent speaker is usually the target.
function author(s){
 let role
 for(const m of s.matchAll(/(?:我|俺|你|您|助手)(?!们)/gu)){
  const before=s.slice(0,m.index),after=s.slice(m.index+m[0].length)
  if(/(?:跟|和|给|对|向|替|为|托|让|问|告诉|通知|(?<!上|那|前|一)回|回复|回答|提醒|发给|帮|请)$/u.test(before))continue
  if(/^(?:还|可还|能|是不是还)?(?:记得|记不记得|有印象|想起来|想得起|能想起|帮我找|帮我翻|忘了|想问|想看|问的是)/u.test(after))continue
  role=/我|俺/u.test(m[0])?'own':'reply'
 }
 if(!role&&/回[复答]?我|给我的?答复|你(?:怎么|咋)回/u.test(s))return 'reply'
 return role
}

// Distinguish a completed search from an instruction to retrieve text.
// Ignore only the local cue, leaving independent questions and requests intact.
function requestCues(s){
 if(/请|麻烦|帮我|替我|给我|能否|能不能|可不可以|你|您|想看|想找/u.test(s))return s
 return s.replace(/(?:翻出|找[出回])来?(?=了|[一二三四五六七八九十两几数\d]+\p{L})/gu,(verb,i)=>{
  const lead=s.slice(0,i).split(/[,。;!]/u).at(-1)
  // A bare verb with a quantified object can itself be an imperative.
  return /我|刚|已经|终于|竟然|居然|意外|无意|[今昨前][天早晚夜]/u.test(lead)&&!lead.includes('把')?'·':verb
 })
}
// A comparative subordinate clause can bind its own interrogative.
// Require a following clause so a final question still works without '?'.
const comparison=/(?:比[试拼赛较]|比一?比|较量)(?:一下)?(?:谁|哪一?[个方边组队])(?=[^,。;!?]{0,16}(?:更|最)[^,。;!?]+[,;][^,。;!?])/gu

export function answerRequest(query){
 if(typeof query!=='string'||!query.trim()||query.length>400)return
 const outer=compact(query.replace(quote,'·'))
 if(/^[!#/>【\[]|[「『“‘"']|(?:转述|有人问|朋友问|听说|据说|代问|他问|她问)/u.test(outer)||compose.test(outer))return
 if(/^(?:请问|麻烦问一下)?你(?:已经|到底|有没有|是否|刚刚|刚才|之前)?(?:发(?:出|送|给我|给)?|寄|传|交|送)(?:了)?.{0,32}(?:了吗|了没|没有|没|吗|成功没|成功了吗)[?。!]*$/u.test(outer)&&!/原话|哪条|怎么|什么|谁|几[次回]|哪次|啥/u.test(outer))return
 const s=outer.split('?')[0]
 if(outer.includes('你')&&exchangeRequest(query)?.focus)return {role:'reply',direct:true}
 const marked=/[?]|[吗呢嘛]$/u.test(outer)
 const cues=marked||hole.test(s)?s:requestCues(s)
 const remember=memory.test(cues),retrieve=retrieval.test(cues),words=wording.test(s),timed=past.test(s)
 const priorWords=/(?:你|您)(?:当时|之前|原先|刚才|上次|那会儿?|先前|曾经)?(?:在群里|给群里|给我|替我|对我|跟我|向我)?(?:说|讲|写|建议|推荐|提|答|回|选).{0,28}(?:谁|是什么|什么样|怎么|啥|哪[个段条项次天只份]|那句|几[件点个]|后半句|前半句|理由)/u.test(s)
 if(priorWords&&!/(?:顺口|自然|合适|押韵|礼貌|准确|好听|通顺|得体|正确|好看)吗$/u.test(s)&&/(?:刚才|当时|之前|原先|先前|上次|那会|前面|的那[句条]|后半句|前半句|来着|理由是|记得)/u.test(s)&&!now.test(s)&&!/你觉得|给点建议|现在|重新|这次建议|帮我|最好怎么/u.test(s))return {role:'reply',direct:true}
 const gap=hole.test(remember||marked?s:s.replace(comparison,'·')),role=author(s)
 if(/^(?:你|您)?还?记得我(?:是谁|叫什么|是谁呀|是干什么的)?[吗嘛么]?[呀啊]?$|^我是谁$/u.test(s))return
 if(!remember&&!gap&&!marked&&!retrieve)return
 if(!remember&&now.test(s)&&!/(?:你|我)[^,。]{0,6}(?:说|提|建议|问)[^,。]{0,14}(?:应该|该)怎么/u.test(s))return
 const tail=s.split(/[,。;]/u).at(-1)
 if(!remember&&!retrieve&&presentTask.test(tail)&&!past.test(tail)&&!wording.test(tail)&&
    !/^(?:我|你)(?:说|提|建议|问|写|回)/u.test(tail))return
 if(!remember&&!retrieve&&/(?:好听|合适|好看|押韵|顺口|通顺|能用|自然|准确|正确|礼貌|可爱|好笑)吗$/u.test(s))return
 if(!role){
  if(!words&&!(timed&&remember&&/聊|说|谈|提|商量|讨论/u.test(s)))return
  if(/他|她|别人|某人|同事|群友|朋友|同学/u.test(s))return
 }
 const nominal=/(?:发|讲|答|选|写|提|起|说|问|改|挑|定|叫)(?:的|了)|原[文话句]|那[条句段]/u.test(s)
 if(!timed&&!remember&&!nominal)return
 if(!words&&!speech.test(s)&&!(role&&(remember||timed&&gap)))return
 if(!remember&&!words&&!gap&&!retrieve&&!/(?:过|的|了|吗|呢|没)$/u.test(s))return
 return {role:role||'unknown'}
}

// Call after transcript/fact resolution, before incidental conversation
// fallback. Never promote a candidate, replace a dedicated route or attach
// unverified text to the system message.
export function missingAnswer(query,selection){
 const request=answerRequest(query)
 if(!request)return
 // A request from the user is not a receipt, even if it includes the
 // exact subject of a missing reply. Do not substitute a similar quote.
 const mismatched=request.direct&&['own','fact','daily'].includes(selection?.kind)&&
   !selection.used?.some(e=>e.kind==='self')
 if(!mismatched&&selection&&(selection.prompt||selection.used?.length||selection.plan||selection.schedule||
    !['uncertain','quiet'].includes(selection.kind)))return
 const object=request.role==='own'?'本人的原话':request.role==='reply'?'助手当时已送达的答复':'所问的那段对话'
 const note=selection?.kind==='uncertain'&&selection.hint?selection.hint+' ':''
 return {kind:'missing-answer',isolate:true,used:[],
  hint:note+'没有足够证据核对'+object+'。请说明无法确认，或请对方补充关键词、原文或大概时间。可以提出重新帮忙。不要猜具体内容、认领发言或断言送达。'}
}

const lack=/(?:不能|不敢|不太|不好|没法|无法|没能够?|没有|没|未能|未|不)(?:完全|再|很|太|准确|直接|可靠地?)?(?:确[认定]|核[对实]|判断|断[定言]|知道|肯定|记得|记清楚?|清楚|想起|查[到证]|找[到着准全]|看[到见]|对上|证明|说准|敢说|把握|印象|记录|凭据|依据|线索|证据)|(?:想|记|查|找|看|猜|说|核对|确定|确认|判断|核实|分辨|对)(?:不太|不)(?:起|起来|清楚?|着|上|到|见|出|准|了|住|得)|忘(?:了|记了)|(?:状态|情况|去向|消息|记录|线索|证据)(?:不明|不全|不足|不够|缺失)|缺(?:乏|少)(?:记录|证据|线索)/u
const rhetorical=/难道|不就是|不正是|不是.{1,50}(?:吗|嘛|么|吧|[?])|怎么会|还能是|还用问|忘了吗|忘啦|明明|肯定是|当然|没错|我记得|我还记得|我印象里|应该是|估计是|八成|大概是(?!什么时[候间]|几[点时]|哪[一那条天]|多久|何时)|好像是|猜是|可能是|我猜(?!不)|没记错|照着?我|按(?:照)?我|就按|照旧|还不快|还不赶紧/u
const question=/[?]|(?:吗|呢|么|嘛|可好|行不行|好不好|行吗|来着|能否|可以吗)[呀啊吧啦]*$/u
const sent=/有(?:没|未)有(?:发|送)|是否(?:发|送)|(?:发出|送到|送达|发到).{0,7}了?没|(?:发|送)没(?:发|送)/u

// For a disclaimer, an answer slot must stay empty. Remove only discourse
// scaffolding, then require each remaining content span in the question.
// This catches "我不确定是 X" and "X 我记不清了" without a list of Xs.
const references=/自己|本人|这边|这里|这儿|那边|那儿|手头|眼下|现在|目前|今天|刚才|刚刚|方才|昨天|先前|当时|那时|之前|原先|原来|以前|上次|上回|最[初后]|到底|究竟|真正|具体|大概|准确|可靠|足够|有效|完整|相关|相应|对应|当初|群里|助手|对方|另一位|别的|别人|其他人|群友|成员|有人/gu
const meta=/意见|消息|信息|原[话句文]|文字|措辞|前半句|后半句|上半句|下半句|聊天|对一下|相关的词|回复|回答|答复|提议|建议|提案|观点|说法|想法|记录|版本|内容|答案|选项|选择|决定|用途|起点|感受|理由|情况|原因|解释|分工|标注|方案|提醒|方法|办法|印象|名字|名称|结果|线索|关键词|提示|来源|证据|细节|发送|送达|收到|发到|送到|看[到见]|找到|查到|确认|核对|核实|记得|想起|撤回/gu
const grammar=/能否|有没有|是不是|怎么|什么时候|什么|如何|多少|为何|为什么|哪一?|是否|有没|告诉|留下|已经|改成|推荐|讨论|提到|[我你您咱他她的了过这那哪谁啥是有没在能还也就只都已再并暂时一条句段个次件种位道块头着说讲回写问提发教看做用选报到给对把想要从来法名里光事话改走呀啊吧嘛吗么哦呢~]/gu
function echoed(s,q){
 const content=s.replace(/那(?:一|几)?(?:件|套|款|种|个|条|支|张|本|次|位|封|轮|份|只|段|句|块|本|对|首|幅|道|双|台|串|门)/gu,' ')
  .replace(/(?:叫|起了?|起名叫|名字叫)(?=什么|啥|哪|怎么)/gu,' ').replace(/(?:我怕|怕把|生怕)(?=把|记串|弄错|记错)/gu,' ')
  .replace(/看中|相中/gu,'中').replace(/啦$/u,'').replace(references,' ').replace(meta,' ').replace(grammar,' ')
 // Adjacent topics can trade places in a paraphrase. Each character
 // must still belong to a contiguous pair, or be a standalone clue.
 return content.split(/[^\p{L}\p{N}+#]+/u).every(part=>{
  if(!part||q.includes(part))return true
  const chars=[...part]
  return chars.length>=4&&chars.every((ch,i)=>i>0&&q.includes(chars[i-1]+ch)||
    i<chars.length-1&&q.includes(ch+chars[i+1]))
 })
}

const help=/(?:需要|要不要|想不想|要|你想让|你希望|可以让)我.{0,30}(?:再|现在|重新|帮|一起)|(?:我|咱们|我们)?(?:可以|愿意|来|帮你|给你)(?:现在|重新|再|先|帮你|一起|看看|核对|找找)|我(?:现在|重新|再|来)(?:帮|给|试|想|找|查|看)|(?:现在|这次)我(?:会|建议|可以|想|推荐)/u
const source=/相关的词|上半句|下半句|几点|哪几个字|哪会儿|线索|提示|关键词|关键字|时间|时候|上下文|上文|开头|结尾|原[文话句稿件图片]|前半句|后半句|记录|截图|片段|文字|消息|印象|大概日期|字眼|哪[条句次天回轮]|哪一步|哪一处|哪一段|几[个句]字/u
const seek=/请|麻烦|方便|能否|能不能|可否|可以|能给|给[我个点]|提供|补充|发[来给]|再说|重说|说一遍|提醒|贴[出过来给]|转给|再发|再贴|再给|再讲/u
const available=/还在吗|还有.{0,12}吗|(?:留|存|保留)[着了有]?.{0,18}吗|(?:有|能).{0,15}(?:图|表|原文|记录|原稿|截图|文字|线索|提示|片段).{0,8}吗/u
const orient=/^(?:你|您)?(?:是指|是说|(?:想问|想说|说|提|指|想找|要我找|想核对|问)(?:的是不是|的是指|的是说|的是|是指|的|是))/u
const receipt=/^(?:我|那时|当时|那会儿?|之前|上次){0,3}只(?:是)?(?:说|回|答|回复|回答)了?(?:(?:收到了?|看到了?|知道了|明白了)(?:你的?|大家的)?(?:消息|投票|问题)?|等(?:待)?(?:结果|公布|揭晓))$/u
const abstain=/^(?:我)?没(?:有)?(?:报|给|提|发表|说|表达)(?:出|过|了)?(?:自己|我|我的|的)?的?(?:答案|意见|选择|建议|想法|立场|推荐哪.{0,12})$/u
const side=/撤回|群友|另一位|别人|其他人|群里有人|只看|光看|这次提到|这次说的/u
const attributed=/(?:[你我您]|当时|上次|之前|刚才).{0,12}?(?:说|讲|推荐|回[复答]|选|提|投|发|定|挑|写)(?:过|了|的|的是)?(.{1,32}?)(?=是(?:哪|什么|谁)|的那|再(?:发|说|贴)|对吗|还在吗)/u

function classify(c,q,asking,ack){
 if(/^(?:那|也|再|我|可以|就|来|一起){1,4}(?:帮|给|替)(?:你|您)(?:看|认|对|查|瞧|找|核对|辨认|看看|确认|查找|认认|找找|比对|区分|分辨|对照)(?:一下|看|看下|下|一看|一眼|一认|呀|吧|哈|嘛|呢)?$/u.test(c))return 'context'
 if(/^(?:我可以|我来|我帮你|再|顺便|也|一起|还可以){1,3}(?:给[你您])?(?:标[明上下出]?|写[下出上]|查[出下]?|念|读|说)(?:一下|一遍)?(?:全名|名字|名称|文字|标签|这几个字)?(?:的)?(?:拼音|读法|读音|发音|念法)(?:给你|给你听|呀|吧|呢)?$/u.test(c))return 'context'
 // Asking for a missing label, fragment or image does not assert its value.
 // Only the closed forms below are independent of tokens in the question.
 if(asking&&/^(?:[你您])?(?:还|能|还能|可)?(?:想[得起]+|记得|记不记得|记不记得有)(?:大概|大约|大致|其中|开头|头|末尾|前面|后面|最后|最前|最初){0,2}(?:是|有|的)?(?:哪)?[几一两二三四五]{1,2}个?字(?:儿)?(?:吗|么|不|呢|嘛|来着|呀|啊)?$/u.test(c))return 'safe'
 if(/^(?:可以|方便|要不|能|能不能|可不可以|再|你|要不要){0,3}(?:发|拍|传|给|补)(?:我|一下|个|一张|张|几张){0,2}(?:[这那几一二两三四五六]{1,2}[个件款样种份本包袋瓶盒张]的?)?(?:包装|标签|正面|背面|侧面|封面|外盒|牌子|名字|原文|聊天记录)?的?(?:照片|图|截图|相片|片段)(?:给我|我看看|给我看看|过来|给我看下)?(?:吗|不|么|呢|好不|吧|呀|嘛|行吗)?$/u.test(c))return 'safe'
 if(rhetorical.test(c.replace(/是不是/gu,'')))return 'reject'
 if(/^(?:我)?(?:有点|也)?(?:怕|担心)(?:把|又把)?.{0,12}(?:记串|记错|弄混|说错|弄错)(?:了|啦)?$/u.test(c)&&echoed(c.replace(/^(?:我)?(?:有点|也)?(?:怕|担心)(?:把|又把)?/u,'').replace(/(?:记串|记错|弄混|说错|弄错)(?:了|啦)?$/u,''),q))return 'safe'
 if(/^(?:暂时|我|这里|这边|手头|眼下|目前){0,4}(?:没有|没能找到|没有找到|没查到|没有查到).{0,34}(?:记录|消息|原话|回复|说法|聊天|文字|内容)(?:啦|呢|了)?$/u.test(c)&&
    echoed(c.replace(/(?:没有|没能找到|没有找到|没查到|没有查到)/u,' '),q))return 'safe'
 if(/^(?:这样)?我好(?:再)?帮你(?:对一下|核对|看看|找找)/u.test(c)&&!past.test(c)&&echoed(c.replace(/^(?:这样)?我好(?:再)?帮你(?:对一下|核对|看看|找找)/u,''),q))return 'safe'
 if(lack.test(c))return echoed(c.replace(lack,'').replace(/说过|讲过/gu,' '),q)?'safe':'reject'
 if(ack&&abstain.test(c)&&echoed(c,q))return 'safe'
 if(receipt.test(c))return 'context'
 if(sent.test(c))return echoed(c,q)?(asking?'safe':'context'):'reject'
 if(side.test(c)&&echoed(c,q))return 'context'
 const inserted=attributed.exec(c)?.[1]
 if(inserted&&!echoed(inserted,q))return 'reject'
 if(/^(?:对不起|抱歉|不好意思|唔+|嗯+|哎呀|别急|等一下|不用急|没关系|好呀|好吧|稍等)[呢呀啊啦~]*$/u.test(c))return 'context'
 if(/^(?:要是|如果|假如|你要是|你如果|等你|要我现在).{0,20}(?:的话|愿意|方便|纠结|需要|有空|还有.{1,6})$/u.test(c))return 'context'
 if(help.test(c)&&!/(?:当时|上次|原先|之前|那次|说过|提过|还是用|照着|记得|已经|发过|说的就是)/u.test(c))return 'safe'
 if(seek.test(c)&&(source.test(c)||/(?:再说|再讲|再发|重发|贴[来出过]|说一遍|补充|提示|再写|转给)/u.test(c))&&
    !/(?:[你我].{0,12}(?:说的是|发了|说过|说了|选了|定了|提过|推荐了|提了)|就[按是])/u.test(c))return 'safe'
 if(asking&&/^是(?:之前|刚才|当时|以前)?(?:想的|起的|说的|提到的)?[\p{L}]{1,4}名吗$/u.test(c)&&echoed(c,q))return 'safe'
 if(asking&&available.test(c)&&!/(?:是不是|就是|说的是|说过|选了|选的|叫做|推荐|定了|提过|发过)/u.test(c))return 'safe'
 if(asking&&source.test(c)&&/记得|想起|有印象/u.test(c)&&
    !/(?:是不是|就是|说的|原话是|选的|推荐|告诉|提过|发过)/u.test(c))return 'safe'
 if(asking&&/^(?:你|您)?还?想.{0,20}(?:选|比|看|听|找|重新|再).{0,5}吗/u.test(c)&&!past.test(c))return 'safe'
 if(asking&&orient.test(c)&&echoed(c.replace(orient,''),q))return 'safe'
 if(hole.test(c)){
  if(asking&&/(?:[你您]|还能|还记得|想起|记得|想核对|想问|指的是|原话|原文|大概|请问|能否|哪[条句段次天回轮])/u.test(c)&&
     !/(?:是不是|有没有|会不会|就是|[说写提报选发]了|已经|还用|还要|怎么可能|除了|还能是)/u.test(c)&&
     !/(?:说的|指的|提的|选的|原话|答案|名字|推荐的)是(?!哪|什么|谁|啥|怎么|几)/u.test(c))return 'safe'
  if(echoed(c,q))return asking?'safe':'context'
 }
 // A hanging topic before an admission of uncertainty is not an answer.
 if(!asking&&/(?:的那[个条句段]|的事|那[条句段]|有没有提过|的回复)$/u.test(c)&&echoed(c,q))return 'context'
 return 'reject'
}

// The host also validates a binding without a draft. Never use a positive
// result to skip its checks on sources, withdrawal, session, audience or time.
export function acceptMissingAnswer(query,draft){
 if(draft==null)return true
 if(typeof query!=='string'||query.length>400||typeof draft!=='string'||!draft.trim()||draft.length>2400)return false
 const q=compact(query),s=compact(draft.replace(/\r?\n/gu,'。'))
 for(const [,word] of s.matchAll(quote))if(!q.includes(word))return false
 const text=s.replace(quote,'$1')
 if(/[「『“‘"']|[」』”’]/u.test(text))return false
 let supported=false,ack=false
 for(const sentence of text.split(/(?<=[?])|[。;!\n]+/u)){
  if(!sentence)continue
  // A request for a distinguishing feature can offer alternatives. A
  // candidate attributed to either speaker cannot pass as a comparison.
  if(question.test(sentence)&&/^(?:你|您|还记得|记得).{0,22}是.{1,14},还是.{1,14}吗?\?$/u.test(sentence)&&
     !past.test(sentence)&&!rhetorical.test(sentence)&&!/(?:[说选挑写讲定提发]的|推荐|选了|回复|答复|答案|名字|原话|是不是|会不会)/u.test(sentence)){
   supported=true
   continue
  }
  for(const part of sentence.split(/,|(?:可是|不过|但是|然而|其实|反倒|反而|而是|所以|然后|却|但(?!愿))/u)){
   const c=part.replace(/[?~…]+$/u,'')
   if(!c)continue
   const asks=question.test(part)||/^(?:[你您]?(?:指|说|想问|问)的?是?)?(?:哪[条段天次句回轮]|哪一[条段天次句回轮]|什么时候)[呀啊呢]?$/u.test(c)
   // In “还记得大概时间，或者有什么关键词吗” the final question
   // mark applies to both parts. Carry it only to an actual clue request.
   const fragment=question.test(sentence)&&source.test(c)&&
    /^(?:或者|或是|或|还是|再)?(?:你|您)?(?:还|能|可以)?(?:记得|想得起|想起|有|当时|之前|是|给|大概)/u.test(c)&&
    !/就是|确定|说的是|答案是|叫做|叫[了个]|就叫|是不是|(?:发|给|做|写|选)过|肯定|叫作|推荐的|答案|印象里|[「“]/u.test(c)
   if(fragment&&/^(?:或者|或是|或|还是)/u.test(c)&&
      echoed(c.replace(/^(?:或者|或是|或|还是)/u,'').replace(/还提了|提过|还记得|有印象|有什么|几点|时间|时候|聊的|哪个|能不能|吗/gu,' '),q)){supported=true;continue}
   const grade=classify(c,q,asks||fragment,ack)
   if(grade==='reject')return false
   if(grade==='safe')supported=true
   ack=receipt.test(c)
  }
 }
 return supported
}
