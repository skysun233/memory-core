// A transcript request can describe a subject without quoting it. Distinguish
// the description from a request for "the last turn" before ordering anything.
import {norm,body} from './subject.mjs'
import {audience,instruction,calendar,samePeriod,acknowledgment} from './transcript.mjs'
import {evidenceType} from './turn.mjs'
import {avoidCallback} from './daily.mjs'
const day=86400000
const speech=/原话|原句|原文|整[句话条段]|那句话|哪句话|那条回复|那句|哪句|回复|答复|你.{0,10}(?:回我|怎么答|怎么回|怎么说|咋说|咋回)|我.{0,16}(?:怎么说的|怎么问|说的那条)|要当时|当时.{0,10}答了|贴我发|我报.{1,18}(?:消息|找)|我把.{1,28}问的那条|我.{0,12}当时.{0,12}讲的|开头答|最先给我|放一块.{0,3}问的/u
const request=/再来|再[说讲读发贴看找翻]|再一[次回遍]|什么|[?？啥哪咋呢吗]|捞一|找[找来出下一]|翻[一出看下]|完整|当时|当初|只[找要给]|贴|复述|重说|我要|怎么|说的|我自己|记不起|想看|最先给|打错了|换成|找错|我要的是/u
const answers=/你.{0,20}(?:答的|答了|答我|给的|给我的|回应|回答|答复|回复|建议|回我|回给|回了|回的|提的|说的|原话|咋[回答说]|怎么[回答说]|紧接|紧跟)|(?:你|给我).{0,10}(?:的(?:那|这)[条句段](?:回复|答复)|答复)|你回.{1,20}那[条句次]|你最[早先].{0,6}给/u
const generic=/^(?:那|那句|那条|上一条|这个|上回|这条|这句|说过|当时|完整|回的|发的|提到|第二|刚问|回答|开头|那件|具体|编号|文字|标题|句子|时候|最早|自己|事情|东西|名字|问题|几个字|谢谢|我又|问你|没说|答应|不是|你给|来的|提问|提过|表述|之前|原先|末尾|读完|原样|头次|刚才|那时|那轮|形式|紧跟|紧接|后来|讲过|印象|真的|那边|我说|消息|还记|多少|一下|明白|直接|一个|还想|想看|整句|不要|答的|上次|收回|确认|怎么|表达|啥来|提醒|就行|开始|用来|第一)$/u
const grammar=/不要再|用不着|别改字|(?:别|不要)(?:串|弄错|搞混|混淆)(?:了)?(?:人|发言人|对象|说话的人)|完整的|当时的|这一次|那个问题|那一(?:整)?[句条轮次回]|第一(?:次|回|条|轮)|再来一次|再来一遍|再[发说听看贴想找找翻读讲]一?(?:次|下|回|遍)|完整|记得|复述|重说|重发|原话|整句话|那句话|那句|那一次|原文|原句|消息|我的|我想听|我想看|语气|改问|以前|有一次|大家|还是|继续|指的是|当初|最初|首先|方才|刚才|刚刚|最近|亲口|头一?[回次]|最早|最先|先前|当时|那时|那会儿?|时候|记错|怎么|咋样|怎么说|怎么回|那件事|答复|回复|答应的|回答|再给|到底|没看清|漏了|后来|具体|问题|第一次|一次|一遍|哪个|什么|那回|这回|找[一下]|说的|问的|我自己|我本人|我亲自|我要|直接|写的|紧接着|紧跟着|那个|上一?回|上一?次|之前|前一条|上条|上轮|几个字|语句|一整句|提问|来着|最开始|追问|最后|开头|要的是|帮忙|顺便|请问|行吗|我刚|以前|昨天|前天|今天|晚上|上午|早上|中午|下午|昨晚|那段|这段|不能|从头|这事|漏记|想要|本人|自己|那边|要不要|没说|是不是|上次|描述|图案|说错|找错|打错了|说岔/gu
const functionWords=/[啊诶哦呀啦嘛呢吧嗯吗啥哪那你我他她这的了有说提讲问找翻请把给再贴答回应当曾都完没与和是被会叫让着之时几只如里上在能就对可诶哎过]/gu
const canon=t=>norm(t).replace(/碰头|会面/gu,'碰面').replace(/取名|起个名|起名字/gu,'起名').replace(/没有/gu,'没').replace(/搁|摆/gu,'放')
const quote=/[「“『"‘]([^」”』"’\n]{2,80})[」”』"’]/gu
function terms(raw){
 const decoded=raw.normalize('NFKC').replace(/^(?:不用|别|不必|不要)(?:再)?(?:复述|找|提|说|查|给)[^,。!?;]{1,22}[,。!?;]/u,'').replace(/[,。!;?](?:(?:别|不用|不必|不要)(?:再)?(?:找|给|把|看|贴|复述).*|[^,。!;?]{1,12}就算了[。!;?]?)$/u,'')
 const words=decoded.split(/[^\p{L}\p{N}]+/u).map(canon).join(' ').replace(grammar,' ').replace(functionWords,' ').split(/\s+/u)
 const result=new Set(decoded.match(/第[一二三四五六七八九十\d]{1,2}[只个班份件台瓶盒套张本]/gu)||[])
 for(const w of words)for(let i=0;i<w.length-1;i++){
  const k=w.slice(i,i+2)
  if(!generic.test(k))result.add(k)
 }
 return result
}
const original=/最初|一开始|最先|最早|头一?[次回轮条]|第一[次回轮]|起初|开头|当初/u
const shortLink=/还是[刚才前面那]|对[，,。]|就是那|那次|就它|给全|再[来贴发]|(?:找|查|翻)(?:一下|下|出)?你(?:最先|最初|最早|第一次|头一回)|再回到/u
const metaQuery=raw=>/(?:你|我).{0,14}(?:怎么|咋)?(?:答[复的了啥]|回[我答的复了给啥]|说(?:了什么|过啥|什么|的啥|的是|的什么|到哪|过吗)|提的|问的|建议的)|原话|原句|原文|再[讲发贴翻找说]一[遍次]|说一遍|我.{0,12}来着|刚才.{0,12}(?:什么|哪|啥)|上次.{0,16}(?:什么|哪|啥)|我说.{0,12}(?:哪|什么|咋|啥)|我头一?回问|头一回.{0,8}建议|[什哪啥].{0,10}来着|刚问|记不清|忘[了啦]|没听清|你.{0,13}(?:怎么|咋|如何)(?:答|接|说|回|建议)|你(?:说|让|建议|提过|选的).{0,15}(?:什么|啥|哪)|(?:我问你|我问|时你|那会).{0,14}你.{0,12}(?:啥|什么|怎么|哪|咋)|我.{0,6}问(?:你|过你)(?:的?时候|时|那回)|第一回你.{0,6}建议|你答[了的啥]|我(?:刚才|后来)?(?:把)?.{0,14}(?:选的|挑的|动的|拿的|改的|让的|放的|装的|在哪).{0,7}(?:哪|啥|什么)|能.{0,16}那(?:一)?[句条段](?:原话)?(?:找|翻|查)(?:来|出来|到)/u.test(raw)
const isQuestion=t=>/[?？]|哪[个里把边条儿]|啥|什么|咋|怎么|是[不没]|[吗呢呀嘛]$/u.test(t)
const hidden=/假设|打比方|如果|别[人家]说|据说|听说|据传|(?:他|她|网友|同事|朋友)说|模拟|代发|转述|玩笑|瞎编|不是真的/u

export function hasAnswer(q,text){
 const t=norm(text)
 if(/(?:我报|我说|买了|报过).{0,14}(?:数量|几个|几张|几只|多少个|多少份)/u.test(q)&&!/[一二两三四五六七八九十百千\d]+[个张台只条片件盒斤包份组把卷支本瓶碗杯块]/u.test(t))return false
 if(/第几名|名次|得了第/u.test(q)&&!/(?:第[一二两三四五六七八九十百\d]+|[冠亚季]军|[一二三\d]+等奖)/u.test(t))return false
 if(/里程|(?:总共|全程|跑了|骑了).{0,8}(?:几里|多少里|多少公里|多远)/u.test(q)&&!/[一二两三四五六七八九十百千半\d](?:公里|千米|里|米)/u.test(t))return false
 if(/成品(?:长度|尺寸)|多长|宽度|多宽|几厘米/u.test(q)&&!/(?:米|英寸|厘米|[尺寸丈]|公分|毫米|长|宽|cm|mm)/u.test(t))return false
 if(/哪部电影|片名/u.test(q)&&!/[《「“]|片名|电影叫|名字叫|出自/u.test(text))return false
 if(/哪一站|在哪站|从哪儿上车/u.test(q)&&!/(?:上车|上了车|上了.{0,4}[车船]|站[上下])/u.test(t))return false
 if(/定下来|确认[过的]|拍板|最后决定/u.test(q)&&(!/定下|就定|已定|定了|确定|决定|拍板|就按|定稿/u.test(t)||/还没|没定|先不|商量|也许|可能|打算|想要|应该|考虑|如果|要是|能否|[?？]/u.test(text)))return false
 if(/周几|星期几/u.test(q)&&!/(?:周|星期|礼拜)[一二三四五六日天]/u.test(t))return false
 if(/编号|门牌|焦距|报价|店名|具体数值/u.test(q)&&!/[零一二三四五六七八九十百\d]|书店|商店|药店|名叫|店叫/u.test(t))return false
 return true
}

export function topicRequest(raw,req,spec){
 if(!raw||raw.length>120||spec||['double','unique','promise'].includes(req?.type)||!request.test(raw))return
 const sub=[...raw.matchAll(quote)].map(m=>norm(m[1])),outer=raw.replace(quote,' ')
 const s=norm(outer)
 if(!sub.length&&/^(?:你|我)?(?:方才|刚刚|上一次|上回|刚才|上次|此前)(?:你|我)?(?:对我|给我|跟我|和我|向我)?的?那?(?:条|句|段)?(?:答复|回复|回答|话|原话|消息|原句|内容)/u.test(s)&&!/我.{2,15}时你/u.test(s))return
 const questionTarget=/问你|追问|提问|我问|问题|问的|问过你|对着问|一起问|一起.{0,5}问/u.test(s)&&!/我(?:自己|本人|当时)?(?:怎么|咋|如何)(?:说|讲|描述)|我要我说/u.test(s)
 if(sub.length){
  if(!questionTarget||sub.length>2||!/(?:提问|那句话|那一?条|那轮|问的|对着问|引号|追问|原话|放一块|放在一起)/u.test(s))return
 }else if(!speech.test(raw))return
 if(!/我|你|当初|那件|最早|当时|翻.{0,12}原话|那次/u.test(s)||audience.test(s)||instruction.test(s.replace(/没撤回的|像不像(?=.{1,8}那次你)/gu,''))||hidden.test(s)||
    /图像|截图|画图|出图|头像|原图|这张图|照片发|下载|上传|权限|当前话题|操作|播放|订单|任务|卡片|称呼|口味|爱喝|最喜欢|一共几次|体重|几斤|进度/u.test(s))return
 if(req?.ordinal||/倒数|上上|第二[轮条次]|分别|[这前上两]两|[和跟]你都|前一句|上一[条句]|上条|最后一[条句]|上轮|最近一[条句]|哪两个字|顺序|下一句|两轮/u.test(s))return
 const role=answers.test(s.replace(/^你(?:再)?(?:给我|帮我)?(?:找找|找一下|找下|翻翻|翻一下)/u,''))&&!/我(?:当时|自己|之前)?(?:怎么回你|回你的)|只(?:找|要|看)我(?:自己)?那[句条段]/u.test(s)?'reply':'own'
 const first=original.test(s),link=shortLink.test(raw)
 const set=terms(outer)
 const specific=/我(?:自己|本人|之前|当时|当初|在?群里|刚才|前头)?(?:提到|说|讲|问|报|发|嫌|改|写).{2,18}(?:原[话句文]|整句|那句|那条|你.{0,12}回|你.{0,12}答)|我.{1,13}的原话|那会儿|当初|最初|起初|找错|说岔|我那次|那回|我拿|我后来|怎么说的|我最早|头一回|头回|紧跟|紧接|贴我发的|(?:找|查|翻)(?:一下|下|出)?你(?:最先|最初|最早|第一次|头一回)|开头答|我要问|改问|我要的是|记错|打错|换成|你再(?:给我|帮我)(?:找|翻)|我当时.{1,15}的那句|(?:怎么|咋|如何)(?:回|答|回复|回应)的来着/u.test(s)
 if(!sub.length&&!(specific||first||link||/原话|原句|原文|整[句条]|那句话/u.test(s)))return
 if(!sub.length&&!set.size&&!first&&!link)return
 const period=calendar(s)
 if(period===false)return
 return {role,first,set,link,raw,s,sub,period,questionTarget,short:/刚才|刚刚/u.test(s),originalOnly:!questionTarget}
}
export function chooseTopic(info,mine,replies,usable,pair,at){
 const {s,role,sub,first,link,set}=info
 const limit=info.short?1800000:180*day
 const all=mine.filter(e=>at-e.at<=limit&&samePeriod(e.at,at,info.period))
 const prior=all.filter(e=>at-e.at<=300000).slice(0,6)
 const previous=prior.find(e=>metaQuery(body(e))||isQuestion(body(e))&&/我.{0,8}(?:日子|说|选|放|约|定|买)|你.{0,6}给我|哪.{0,6}天/u.test(body(e)))
 const rows=[],linksByParent=new Map(),pairs=new Set()
 if(role==='reply')for(const reply of replies){
  if(!reply.replyTo)continue
  if(!linksByParent.has(reply.replyTo))linksByParent.set(reply.replyTo,[])
  linksByParent.get(reply.replyTo).push(reply)
 }
 const corrected=/^(?:刚才|现在|那我)?(?:改问|换成|这回问|说岔了[,，]我要问)([\p{Script=Han}\d]{2,8})[，,。!！?？]/u.exec(info.raw)?.[1]?.replace(/那[张个件只条款份]$/u,'')
 const stored=role==='own'&&/(?:收|放|藏|搁|存)([\p{Script=Han}]{1,4})子(?:的|那|时|在|进|放|收|我|搁|哪)/u.exec(s)?.[1]
 const denied=/(?:没|没有)(答应|同意|承诺)([搬送借带做还交寄写买])/u.exec(s)
 for(const clause of info.raw.normalize('NFKC').split(/[,!?。;]/u)){
  if(/^(?:不要|别找|不问|不用)/u.test(clause))continue
  const actions=canon(clause).matchAll(/([订选挑改送买取拿写挂放装捡画借交带做修寄搬])(?:了|的|哪|那|这一?|一|条|件|只|个|张|本|我|过|来){1,5}([\p{Script=Han}])/gu)
  for(const [,v,n] of actions)if(!/[你我的它上东西这那个来过]/u.test(n))pairs.add(v+n)
 }
 for(const e of all){
  const raw=body(e),t=canon(raw),question=isQuestion(raw)
  const meta=metaQuery(raw)
  if(sub.length){
   if(!question||!sub.every(v=>norm(raw).includes(v)))continue
   if(/引号/u.test(s)&&![...raw.matchAll(quote)].some(m=>sub.includes(norm(m[1]))))continue
   if(/开头/u.test(s)&&!norm(raw).startsWith(sub[0]))continue
  }else{
   if(meta||acknowledgment(raw))continue
   if(role==='own'&&(info.originalOnly?question:!question))continue
   if(/没答应|没同意|没承诺|没送|没有送|没说要/u.test(s)&&!/(?:没|没有|不曾|未).{0,12}(?:答应|同意|承诺|送|说要)/u.test(t))continue
  }
  const links=linksByParent.get(e.id)||[]
  const hits=[...set].filter(word=>t.includes(word))
  const chars=t.replace(/[的了给过有个来下哪我你里去是上把后]/gu,'')
  for(const word of pairs)if(chars.includes(word)&&!hits.includes(word))hits.push(word)
  if(corrected&&!t.includes(canon(corrected)))continue
  if(denied&&t.includes('没'+denied[1])&&t.includes(denied[2]))hits.push(denied[1]+denied[2])
  if(stored&&t.includes(stored)&&/(?:塞|装|收|藏|存|放|扔)(?:了|好)?(?:在|到|进|入|回)/u.test(t)&&!/没|想|准备|打算|要不要|可能|试试/u.test(t))hits.push(stored)
  const adjacent=hits.some((k,i)=>i&&hits[i-1][1]===k[0])
  const eligible=usable(e)&&(!evidenceType(raw)||sub.length&&question&&evidenceType(raw)==='转述或引语')&&!hidden.test(raw)&&!avoidCallback(raw)
  rows.push({e,links,hits,question,eligible,score:hits.length+(adjacent?1:0)})
 }
 let best
 if(sub.length){
  if(rows.length===1)best=rows[0]
 }else{
  let anchored=rows.filter(r=>r.score)
  if(/没撤回的|未撤回的|仍然有效的/u.test(s))anchored=anchored.filter(r=>r.eligible&&!r.e.removed)
  if(role==='reply'&&anchored.some(r=>r.links.length))anchored=anchored.filter(r=>r.links.length||r.question)
  if(first&&anchored.length>1){
   const core=[...set].find(k=>anchored.some(r=>r.hits.includes(k)))
   if(core&&anchored.every(r=>r.hits.includes(core)))anchored=[anchored.at(-1)]
  }
  if(role==='reply'&&anchored.length>1){
   const linked=anchored.filter(r=>r.links.length)
   if(linked.length===1&&anchored.every(r=>r.score<=linked[0].score))anchored=linked
  }
  if(anchored.length){
   const max=Math.max(...anchored.map(r=>r.score))
   const options=anchored.filter(r=>r.score===max)
   if(options.length===1){
    if(max===1&&set.size>=4&&!first&&!corrected&&!pairs.size&&!denied)return
    best=options[0]
   }else if(first){
    best=options.at(-1)
   }else{
    const changes=/[选挑买订裁剪穿吃拿寄送换借取交写]/gu
    const requested=[...new Set(s.match(changes)||[])]
    const fits=options.filter(r=>requested.some(w=>canon(body(r.e)).includes(w)))
    if(fits.length===1)best=fits[0]
   }
  }else if((first||link)&&previous&&usable(previous)&&at-previous.at<=300000){
   const choices=rows.filter(r=>at-r.e.at<=360000&&r.e.at<previous.at&&
     (role!=='reply'||r.links.length===1))
   if(set.size<=2){
    const hints=[...new Set(prior.filter(e=>e.at>=previous.at-120000&&usable(e)&&isQuestion(body(e))).flatMap(e=>[...terms(body(e))]))]
    const scores=choices.map(row=>({row,n:hints.filter(w=>canon(body(row.e)).includes(w)).length}))
    const high=Math.max(0,...scores.map(x=>x.n))
    const matches=scores.filter(x=>x.n===high)
    if(choices.length===1&&(!set.size||high||role==='reply'||/^(?:还想|想看|找出|再看|整句)$/u.test([...set][0])))best=choices[0]
    else if(matches.length===1&&high>=2)best=matches[0].row
    else if(high&&/列出|列了|哪几样|有哪些/u.test(s)){
     const lists=matches.filter(x=>/[、]|[一二两三四五六七八九十0-9].{1,9}(?:和|跟|还有|加上|以及)/u.test(body(x.row.e)))
     if(lists.length===1)best=lists[0].row
    }
   }
  }
 }
 if(!best?.eligible||!best.e||rows.some(x=>x!==best&&x.e.at===best.e.at))return
 if(role==='reply'){
  if(best.links.length!==1||pair(best.links[0])!==best.e||!hasAnswer(s,best.e.text+' '+best.links[0].text))return
  return {role,events:[best.e,best.links[0]]}
 }
 if(!hasAnswer(s,body(best.e)))return
 return {role,events:[best.e]}
}

