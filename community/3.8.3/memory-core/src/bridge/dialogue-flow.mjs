const weak=new Set('这个 那个 这些 那些 一下 不是 是不 我觉 觉得 今天 一个 一点 还是 所以 但是 不过 现在 刚才 怎么 什么 这样 那样 一样 真的 确实 这个 那张 这张 可以 时候'.split(' '));
export function topicTerms(value){
  const terms=new Set();
  for(const run of String(value||'').normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]+|[a-z][a-z0-9]{2,}/gu)||[]){
    if(/^[a-z]/u.test(run)){terms.add(run);continue;}
    for(let i=0;i<run.length-1;i++){
      const term=run.slice(i,i+2);
      if(!weak.has(term))terms.add(term);
    }
  }
  return terms;
}


const incidental=new Set('助手 机器人 老师 介绍 怎么 如何 还有 应该 一样 只是 意思 现在 我该 该怎 么在 刚刚 之前 什么 咱们 大家 这个 那个 我的 你们 我们 这里 其实 不同 事情 昨天 一起 一下 你说 刚才'.split(' '))
export function sharesDetail(previous,current){
 const terms=current instanceof Set?current:topicTerms(current)
 for(const t of topicTerms(previous))if(!incidental.has(t)&&terms.has(t))return true
 return false
}
const textOf=value=>String(value??'').normalize('NFKC').replace(/^[\s,]*(?:助手|机器人)[,、:\s]*/u,'').trim().slice(0,1200)
const memory=/记不记得|还记得|回忆|上回|上次|上面那|旧事|翻(?:翻|一下)?记录|查(?:群)?记忆|谁(?:提到|提|讲|写|说|发)过|说过什么|接着上|继续刚才|(?:留|记|忘)一下|记住|别再提|以前的|之前的/u
const wordplay=/梗|玩笑|开玩笑|复读|学我说|接下去|再来一遍|再说一次|口癖|称呼|改口|数一数|字数|念一遍|换个叫法|怎么叫|叫我什么|有几个字|扮演|接龙|押注|下注|打赌|猜猜|调侃/u
const review=/(?:你|刚才|刚刚|上句|上一条).{0,14}(?:回|答|接|理解|看|说|听).{0,10}(?:不太对|不对|不搭|不合适|偏了|错了|有问题)|没(?:听|看)懂我|答非所问|你在自说自话|又串台|你(?:都|也|又|根本)?没(?:有)?(?:在听|帮上|回答|答我|给辅助)/u
const change=/^(?:(?:好[啦了]|行了|算了|啊|诶)[,\s]*)?(?:换个话题|先不说这个|这个先放一放|不说这个了|说个正事|说正事|回到正题|不闹了|言归正传|另外问个事|问个正经的|认真问一下|对了[, ])/u
const concrete=/(?:怎么(?:在|给|把|让|跟|向|去|样才|才能|处理|解决|修复|设置|介绍|选择|判断)|该怎么|如何|怎样|有什么(?:方法|办法)|能不能帮我).{2,}|(?:帮我|教教我).{2,}(?:怎么|如何)|(?:哪个好|怎么选|哪一个更好|你怎么看|有啥建议|有什么建议)/u
const dependent=/^(?:那|然后|所以|刚才|接着|继续|还有|这个|那个|这样|那样|这种|那种|这俩|那俩|他|她|它|你说的|上面|前面)|(?:这|那)(?:个|种|样|俩|两|次|一句|一条|件事|张图)|刚说的|你说的/u
const clarify=/(?:我的意思是|我指的是|我说的是|我想说的是|准确地?说|说反了|理解反了|我打错了|我说错了|纠正一下|补充一点|其实是|不对[, ]*是|没变[, ]*(?:变|只)|一样(?:大|小|多|高|长|宽)?的?[, ]*(?:只是|区别|不同|但是|但|就)|不是[^?。!]{1,36}?(?:[, ]+(?:而?是|我说)|而是)|意思没有变)/u
const progress=/(?:依旧|还是|仍然|还在|正在|仍在|目前|暂时).{0,7}(?:修复|修理|调试|排查|报错|没(?:修|弄|完|好|解决|通过)|失败|没动静|加载|测试|处理|写代码)|(?:测试|更新|修复|加载|编译|调试|修理|排查|处理)中(?:[啦呀啊喵!。,~\s]|$)|(?:刚|已经|终于|现在).{0,7}(?:修好|弄好|搞定|通过了|解决了|完成了|跑通)|(?:进度|额度|用了|剩下|剩余|还剩|用掉|消耗|花了|跑了|涨了|掉了).{0,8}\d+(?:\.\d+)?\s*(?:%|分钟|小时|秒|次|条|天|块|元)/u
const asks=/(?:怎么|怎样|如何|为什么|为啥|有什么|怎么办|你觉得|请问|你认为|你选|哪[个种]|能不能|是不是|好不好|有没有|对不对|吗[呀啊~喵]*[?.!]*$|\?)/u

const explicitChallenge=/(?:你|助手|机器人)(?:刚刚|刚才|之前|上次|自己|这次|怎么|是不是|又|还|说的|回的|答的|刚说的|刚回的|\s){0,4}(?:(?:那|这|前|上)一?(?:句|条|段|句话|个回复)|说话|说的|答的|回的|接话|理解|回复|回答|接的).{0,14}(?:怪怪|有点怪|好怪|很怪|太怪|真怪|不对劲|说反|奇怪|不搭|不合适|不通|莫名其妙|答非所问|矛盾|不是一回事|没(?:有)?逻辑|讲不通|逻辑(?:有问题|有毛病|不对|好怪|很怪|不通|混乱|哪里对|都没有))|(?:你|助手)(?:到底|这又|又|咋|怎么|是从哪|从哪|为什么|怎么就|哪来|哪儿来|在|别|自己){0,4}(?:脑补|瞎编|编出来|加戏|强行接|硬接|乱接|乱编|接错|把话说反)/u
const unclearReply=/(?:你|刚才|刚刚|上面)(?:刚才|刚刚|说的|回的|刚说的|刚回的|的|你说的|你回的|\s){0,3}(?:那|这|上|前)一?(?:句话?|条|段|个回复)(?:听着|怎么|有点|好像|好|很|真|这么|有些|是|我|在|有点儿|听起来|到底|什么意思|[,\s]){0,5}(?:怪|不对劲|不通|莫名其妙|说反|什么意思|哪里来的|哪来的|没听懂|听不懂|没看懂)/u

const assignedRole=/(?:你|助手).{0,8}(?:怎么|咋|为啥|为什么)(?:(?:就|突然|还|又|擅自|已经|自作主张|能|会){1,4}(?:替我|代我|把我说成|说成我|觉得我|变成我|成了我|算到我)|.{0,5}(?:把我说成|说成我|变成我|成了我|算到我|认定我)|.{0,5}(?:替我|帮我|代我).{1,12}(?:了|过了|过的|背锅|做决定|做主))/u
const deniedPremise=/(?:没(?:有)?(?:人|谁|人要|人让|人叫|人说)|谁(?:说|让|叫|要|提)|我(?:又|也|根本|压根|明明|从来|刚才|都|并|可){0,4}(?:没(?:有)?|什么时候|哪有|也没|又没)(?:让|叫|要|说|提|请|求|被)|我只(?:是|说|想|要)).{0,38}(?:(?:怎么|为啥|咋|为什么|结果|反而|你却|你倒|就|还)(?:就|你|又|要|会|能|已经|还|成|突然|开始|给|都|能给|反倒|一下子){0,5}(?:替我|帮我|把我|给我|算我|成我|成了我|变成|说我|脑补|编出|觉得我|说成|认定我)|(?:你|助手)(?:自己|又|在|还)?(?:脑补|瞎编|加戏))/su
const disputedRole=/^(?:(?:我(?:又|也|可|根本)?没|也没人|又没人|哪有人|没人|没有人|没|谁)(?:说要|叫|让|请|要|要求)(?:你|助手)(?:帮我|替我|代我)|(?:那|这)?(?:为啥|为什么|怎么|咋|凭什么)(?:就|你|会|还|又|突然|要){1,5}(?:替我|代我|你觉得我)|你(?:又|是|怎么|咋|凭什么|就|哪){1,6}(?:认定我|看出我|脑补我|知道我(?!是(?:谁|哪位)|的?(?:名字|群名片|编号|账号|QQ号)|叫什么)))/iu
export function replyChallenge(value){
 const s=textOf(value)
 if(!s||s.length>180||change.test(s)||memory.test(s)||/^(?:他说|她说|有人说|他问|她问|转述|假如|如果|比如|例如|测试用例|[「“"『])|(?:换个话题|先别聊|别再提|不要再提|不用回|别回我|不想聊|不说了|别提了|[＠@]|https?:\/\/|(?:请|帮我)(?:翻译|改写|画|写|生成|润色|分析)|(?:故事|小说|剧本|角色扮演|台词|造句|工单号))/u.test(s))return false
 return explicitChallenge.test(s)||unclearReply.test(s)||assignedRole.test(s)||deniedPremise.test(s)||disputedRole.test(s)
}
const requestShare=/^(?:(?:也|那|我也|你|快|再|倒是|能不能|能|先|可以|请|来|就|想){0,3}(?:(?:分|给|借|匀|送|留|赏|来|整|尝)(?:我|咱|给我|给咱|俺)?(?:一丢丢|一点点|一点儿|点点|一点|一份|一些|一口|一块|一半|点儿|点|半个|一个|一只|半份|些)|(?:分|借|匀|给|留)我|我?也(?:想)?要(?:一点|一些|一份|一个|一口|点|一半)?))(?:好不好|好嘛|可以吗|行吗|嘛|吗|吧|呀|啦|喵|哇|呗|哦|啊|捏|呢|呜|嘛喵){0,5}[\p{P}\s~]*$/u
export const sharingRequest=value=>requestShare.test(textOf(value))
const lightResponse=/^(?:嗯+|好[啦呀哦哇吧诶耶]|对呀|哈哈+|确实|好耶|给你|拿去|收下了|谢谢|嘿嘿+|是呀|好嘞|好哦|是嘛|可爱|好可爱|真棒|接住了|接住|收到)(?:啦|呀|哦|啊|喵|嘛|呢|呗|诶|哇|捏){0,3}[\p{P}\s~]*$/u
export const lightTurn=value=>sharingRequest(value)||lightResponse.test(textOf(value))
const roleReminder='刚才那段话里，分清谁做了什么、事情落在谁身上。对方只接了一小部分，顺着他要的那一点聊就好。自己的糗事留给自己，别凭空替别人安排经历、动机或代价。'
const checkRelation='对照自己回给他的原话，先分清原来发生的事和你后来添的解释。具体哪一步没依据就说那一步，已经说过的部分照实保留。看不到那句话时别猜，也别装作想起来了。有不同理解可以直说，别急着附和、道歉或用另一个玩笑圆过去。'

const retrospective=/(?:我|助手).{0,9}(?:替你|帮你|代你|替你们|帮你们)(?:先|早就|已经|刚才|刚刚|都|全|给|也|把|提前|顺便|多|又|一并|可|倒是|硬是|扛着){0,4}(?:挨|受|扛|挡|顶|担|背|承受|承担|摔|撞|疼|挨骂|受罚|赔|吃亏|吃苦|吃苦头|交罚款).{0,18}(?:过|了|完|掉)/u
const ownTrouble=/(?:我.{0,42}(?:挨|摔|跌|受罚|被罚|出糗|撞|砸|倒霉|受伤|背锅|挨骂|吃亏|吃苦|失手|罚了|疼)|(?:自己|自个儿?).{0,22}(?:摔|挨|被打|打伤|撞|碰伤|磕伤|受罚|背锅|倒霉|疼|受伤))/u
const priorConsent=/(?:帮我|替我|代我|替你|帮你|代你|替咱|替他|替她|代价|副作用|后果|惩罚|扮演|假如|演一|演个|演戏|续写|编个|接着演|继续演|陪我演|配合我|接梗|玩梗|替身|挡刀|挡箭|救我|脑补一下|讲故事)/u
export function finishSmallReply(value,history,result){
 if(!sharingRequest(value)||!result?.text||typeof result.text!=='string'||result.text.length>200||
    result.recallQuery||result.chatSearch||result.memoryRecall||result.privateMemoryUsed||
    /[\[\]「」“”『』<>]|(?:DRAW_|WEB_LOOKUP|RECALL_MEMORY|BOT_|https?:\/\/|@)/iu.test(result.text))return result
 const s=result.text.trim()
 const split=/^([^。！？!?\n]{1,48}[。！？!?]+)(?:\s*)([^。！？!?？\n]{3,90}[。！!~]*)$/u.exec(s)
 if(!split||!/(?:给你|分你|给啦|分给|分一|拿去|拿好|接好|接着|收好|借你|来点|送你|匀你|留给你)/u.test(split[1])||
    !retrospective.test(split[2])||/(?:如果|假如|要是|幸好|本来|不然|才怪|别以为|没有|没替|没帮|没代|不会|不是|不用|哪能|开玩笑|下次|等你|说不定|搞不好|差点|可能|我可没|我才不|要不|要不要)/u.test(split[2]))return result
 const before=history.slice(0,-1).slice(-6)
 const last=before.at(-1)
 if(last?.role!=='assistant'||!before.some(r=>r?.role==='user')||
    !ownTrouble.test(String(last.content).split('\n')[0])||/当时回复另一位群友|当时回复对象未核实/u.test(last.content))return result
 for(const r of before){
  const line=String(r?.content??'').split('\n')[0]
  if(priorConsent.test(line)||r?.role==='user'&&/挨打|挨骂|受罚|摔跤|背锅|挡刀|承担|受伤|救我|帮忙|保护我|不必挨|不用挨/u.test(line))return result
 }

 const {afterSketchReply,sticker,...rest}=result
 return {...rest,text:split[1],stickerAllowed:false}
}

export function talkMove(value){
 const s=textOf(value)
 if(!s||memory.test(s))return ''
 if(replyChallenge(s)||review.test(s))return 'review'
 if(change.test(s))return 'switch'
 if(wordplay.test(s))return ''
 if(concrete.test(s))return 'practical'
 if(clarify.test(s))return 'clarify'
 if(asks.test(s))return 'ask'
 if(progress.test(s))return 'progress'
 return ''
}

export function localFocus(value){
 const mode=talkMove(value),s=textOf(value)
 if(mode==='clarify')return mode
 if(mode==='switch')return dependent.test(s.replace(change,'').replace(/^[,\s]+/u,''))?'':mode
 if(mode==='practical'&&s.length>=10&&!dependent.test(s))return mode
 return ''
}

const compare=/(?:刚才|刚刚|上一句|上句|上回|刚还|前脚|上秒|上一秒|这次|刚才还|之前还).{0,45}(?:怎么|变成|就又|这就|改口|还是|换成|又把|转头|后脚|结果|下一秒|现在)|(?:把|又|怎么).{0,22}(?:改口叫|改叫|换成[「“])|(?:改口|换了个称呼)/su
const lettering=/[「“][^」”\n]{1,22}[」”].{0,26}(?:改|变|换|字|遍|称呼)|(?:多了|少了|换了|加了|偷偷把).{0,16}(?:一个字|两个字|[「“])/su
const action=/^[（(][^()\n（）]{2,100}[）)]/u
const face=/[（(][^\n()（）\p{Script=Han}]{3,35}[）)]\s*[~!。]*$/u
const question=/[?？][~。!！]*$/u
const cues={
 review:'先核对对方质疑的那一点。能确定自己答偏了就补上漏答的内容，哪里还不确定就只说那里。别靠自嘲接过去，也别假称看过后台。',
 switch:'话题已经换了。先接新内容，上一段的称呼、包袱和情绪可以放下。',
 practical:'对方在问具体办法或选择。先说可用的做法或你的选择，问到几方就顾到几方。轻松的语气也可以认真回答。',
 clarify:'对方在解释或纠正细节。接住新信息，听清哪一点相同、哪一点变了。若回答了你，别再问一遍，也不用转回自己的梗。',
 progress:'按这次说出的进度或数字回应。分清还在做、已经完成和仍有问题，别擅自宣布结果或把辛苦当笑料。',
 ask:'先弄清对方真正问的那一点。能答就直接说，需要确认时只问关键处。'
}
export function dialogueAdvice(value,history=[],{tone='',optional=false}={}){
 const s=textOf(value)
 if(!s||['space','settled','listen','care'].includes(tone))return ''
 const move=talkMove(s)
 const prior=history.filter(r=>r?.role==='assistant'&&!r.longWriting&&typeof r.content==='string'&&r.content.length<=500)
   .slice(-3).map(r=>r.content.replace(/^〔助手当时[^\n〕]*〕/u,'').split('\n这次回复对应的消息')[0].trim())
 const notes=[]
 if(move==='review'&&replyChallenge(s))notes.push(checkRelation)
 else if(sharingRequest(s))notes.push(roleReminder)
 else if(move)notes.push(cues[move])
 else if(lightTurn(s))notes.push('一句轻轻的回应就能接住。按自己的风格说就好，意思到了就停，别每次又加个动作或反转。')
 if(optional&&move)notes.push('先看这句在对谁说，已有群友在回答时，有新内容再接。')
 if(!wordplay.test(s)&&prior.length){
  const repeat=re=>prior.filter(t=>re.test(t)).length>=2
  if(repeat(compare)||repeat(lettering)||move&&prior.some(t=>compare.test(t)||lettering.test(t)))
   notes.push('刚用过对照前后措辞的接法。这次聊意思，放下改称呼、数字游戏和逐字找不同。')
  else if(repeat(question)&&!move)notes.push('前面问过几次了，这回有自己的感受就说，留点余地给对方。')
  if((repeat(action)&&!action.test(s))||repeat(face)||repeat(/^…/u)||repeat(/\n\s*\n/u))
   notes.push('前几句的动作、表情或分段排得很像。这回自然说完就好，别再补一段旁白。')
  else if(!move&&!lightTurn(s)&&repeat(/(?:喵|嗷|呜呜|嘛|害羞|委屈|脸红|再摸|再揉|再抱)/u))
   notes.push('可以只说你眼下真想说的。刚用过几次的语气或动作让它歇一歇，除非对方正玩这一段。')
 }
 return notes.join('')
}

export function staleBanter(value,draft){
 const s=textOf(value),reply=textOf(draft)
 if(!['clarify','practical','switch','progress','review'].includes(talkMove(s))||
    !reply||wordplay.test(s)||!compare.test(reply)&&!lettering.test(reply))return false
 const said=topicTerms(reply)
 if([...topicTerms(s)].some(t=>said.has(t)&&!['刚才','怎么','这次','现在','已经','认真','一个','一下','一样'].includes(t)))return false
 return /称呼|改口|换成|字数|这[几个两]个?字|又叫我|还叫我|怎么叫|叫我.{1,10}叫我/u.test(reply)
}
