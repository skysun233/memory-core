// Recognize tasks about today's supplied text before matching speech inside it.
// This gate allows no data. It only prevents unrelated memory from being added.
const quotation=/[「“『"‘]([^」”』"’\r\n]{1,210})[」”』"’]/gu
const meta=/翻译|译[为成一成到]|译一下|[中英文日法韩德俄西]语怎么|翻成|英文里|汉语里|文言|改写|改得|改成(?:陈述|疑问|感叹|祈使|直接|间接)|润色|书面|客气|语气|口吻|句子成分|重音|主语|谓语|指代|标点|标语|语法|量词|量字|语文题|字谜|偏旁|部首|字旁|拟人|反问|造句|举例|比较正式|更正式|读着|朗读|引号|问号|逗号|陈述句|台词|问法|缩写|压到|字以内|合成一句|原样抄|缩短|缩成|字里|写法|停顿|反义词|双语|怎么读|押韵|差个字/u
const imagined=/模拟|虚构|设想|假如|假设|要是|如果|当作|当成|编一个|排练|演出里|我演|扮演|演一下|故事|童话|寓言|绘本|旁白|笑话|段子|谜面|谜语|台词|读者|作文|剧本|角色|接龙|接梗|想象|脑补|戏里|小品|举个例[子吗]|比如说/u
const writing=/拟(?:个|一|条|回|答)|帮(?:我|忙|.{1,4})写|给.{1,7}写[一两句条段]|替.{1,6}回|回[复答]?.{0,4}(?:得体|合适|礼貌|自然|委婉)|怎么接(?:话|自然)|[要该]怎么回|用来回复|要回[他她]|怎么回比较|用.{1,5}怎么说|追问一句|想个开头|来句[祝贺]/u
const question=/[?？]|记得|什么|怎么|哪.|[啥吗]|以前|之前|刚才|上次|说过|来着|问过|上一句/u
const recall=/我(?:的|刚|之前|当时|上次|那次|昨天|先前|自己|最后|前面|刚刚|以前|最早|前天|之前曾经|之前有|曾经|有次)?(?:说|发|问|提|写|讲|聊)|你.{0,13}(?:回复|答复|回我|回了|怎么答|怎么回|说的|给我的|原话|怎么建议)|记得.{0,12}(?:我|上次|当时)|原话|原文|原句|整[个句话条段]|翻[出到]|找[找回到]|提过|我那条|我有一条|我.{0,6}消息|曾经|完整|上回|谁说|当时/u
const calculation=/一共.{0,8}(?:多少|多[久长重高]|几)|[面体]积.{0,6}(?:算|多少)|加起来|总共多少|相差几|剩下几|等于几|怎么算|求解|数学题|应用题|平均分给|边长.{0,10}厘米/u
const reference=/[「“『"‘]/u
export function currentTextOnly(actor,value){
 if(!actor||actor.replyMessageId!=null||actor.replyLocal!=null||actor.media?.length||actor.images?.length||actor.imageCount||typeof value!=='string'||value.length>400)return false
 const text=value.normalize('NFKC'),parts=[...text.matchAll(quotation)],outer=text.replace(quotation,' ').trim()
 const active=recall.test(outer)
 // A lookup can be abandoned at the end of a multi-clause message. Judge
 // the outer speech act only, never a veto copied inside a quotation.
 const stop=/(?:^|[,。!?;…])(?:这次|那|现在|先|还是|嗯|唉)?(?:算了|算啦|算了吧|不必了|找到了|找着了|(?:不[必用要]|别|停止)(?:再|去|继续)?(?:查找|翻找|查|翻|找|回忆|复述|重念)(?:了|啦|那句了|记录了)?)(?=$|[,。!?;…])/gu
 const abandon=[...outer.matchAll(stop)].at(-1)
 if(abandon&&active&&!/(?:改(?:问|查|为)|只[看查要问]|还是(?:要|想)|但|换成|而是|另[查问]|重新|帮我|请你|再[查找翻]|[?？]|原[句话文])/u.test(outer.slice(abandon.index+abandon[0].length)))return true
 if(/造(?:个|一[个条]?)?[句词]|(?:假装|假设).{0,26}(?:示范|编|模仿|举例)|现编.{0,8}(?:一句|一条|一段|个)/u.test(outer)&&!/原[话句文]|找.{0,8}当时/u.test(outer))return true
 // Cancellations can precede the object or be appended as a short
 // imperative. Avoid interpreting a quoted or translated question.
 const veto=/(?:不用|不要|别|不需要|不必|无需|停止|不许)(?:再|替我|帮我|给我|麻烦你|先|继续|特意|去){0,4}(?:翻|找|查|提|说出|贴|发|回忆|复述|重复|回答|转述)(?:一下|到|找|出|回|那|过|一|给|原|刚|之|我|你|此|从|[，。！!]|$)|(?:别|不要|不用|不必|无需)把.{0,38}(?:原话|记录|那[条句段]|答复|回复|历史).{0,10}(?:翻|找|查|贴|发|讲|说|复述|重复|回答)/u.exec(outer)
 const distinct=veto&&/(?:不必|别|无需|不用|不要)(?:再)?(?:复述|重复|贴|念|引用)(?:我|我的)[^，,。!?？！]{0,16}[，,。!?？！].{0,25}你.{0,8}(?:回复|原话|回的|怎么回|答复|回答)/u.test(outer)
 if(veto&&!distinct&&active&&!/(?:而是|这次要|但(?:是)?|改为|改查|只问|只要|换成|重新问|改问)/u.test(outer.slice(veto.index+veto[0].length)))return true
 // Canceling a lookup must not reintroduce the very material being cancelled.
 if(/(?:不用|不要|别|不需要|不必|无需)(?:再)?(?:翻|找|查|回忆|回答|提起|复述|重复|查找)(?:一下|找)?(?:我|你|咱|它|原话|之前|刚才|那句|历史|记录)/u.test(outer)&&
    !/[，,。;；](?:这次)?(?:我想|我要|找|只|请|改为|我问|我.{0,10}时你)/u.test(outer))return true
 if(parts.length&&parts.length<=2&&/我.{0,30}(?:问你(?:过)?的(?:那|这)[句条段]|(?:放|凑|合)(?:一起|一块儿?)问|对着问|追问你)/u.test(outer)&&
    !/改写|替换|举例|翻译|语法|改成|模仿|假如|帮我写/u.test(outer))return false
 if(parts.length===1&&/^(?:我说的是|提示是|关键词是|关键词|我指的是|带|线索是|我问的是|说的是)/u.test(outer)&&!meta.test(outer))return false
 if(!active&&calculation.test(outer))return true
 if(!parts.length){
  if(reference.test(text))return false
  // Reported questions and self-contained impressions are not requests to investigate the past.
  if(!/[?？我你]|请问|结果呢|能否|怎么|帮忙|帮我|请说|回答一下/u.test(text)&&/(?:在问|他问|她问|有人问|大家问|他们问|刚问了|问那).{3,90}[。！!]/u.test(text)&&!/(?:问的是|问过我|你问|还记得|谁问)/u.test(text))return true
  if(!active&&!question.test(text.replace(/之前|刚才|上回|上次|刚刚/gu,''))&&
    /^(?:刚才|先前|之前|原来).{0,22}(?:以为|觉得|感觉).{1,28}[，,](?:现在|结果|可现在|没想到).{2,40}[啦了啊呀！!。]+$/u.test(text))return true
  if(/(?:怎么回(?:复)?|怎么答).{0,5}(?:礼貌|合适|自然|得体)|如果我.{0,32}你会怎么回/u.test(text))return true
  if(!active&&(meta.test(text)||writing.test(text))&&/这[句段条几个]|造句|字谜|改写|拟答|语文|句子|语法|翻译|拟人/u.test(text))return true
  if(/这(?:几|两|三|四|五)个字|这句话读|这几个词|这段话写/u.test(text)&&!/上条|我说的|提到|之前那|上次的/u.test(text))return true
  return false
 }
 if(imagined.test(outer)||writing.test(outer)&&!active)return true
 if(meta.test(outer)&&(!active||/(?:帮我|把这|这句|语文|句子|用.{1,5}语|润色|翻译|译成|改得|朗读|标点|句式)/u.test(outer)))return true
 if(parts.some(p=>question.test(p[1]))&&
    (!active||/有人问|问了句|问同桌|有人说|听见|转述|问了一句|读的是|小[熊鸟兔猫]|学徒|当例子|对话练习|写着|举例|老师说|两个人|一句话里|传来一句/u.test(outer)))return true
 if(!active&&/敲几下|想起来了|怎么接|语气|做例子|怎么理解|指谁|怎么处理|更自然|成分|想换|笑出声/u.test(outer))return true
 return false
}

