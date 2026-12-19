/* Adapted from skysun233/memory-core @ 74977ab6. Local group projection only.
MIT License

Copyright (c) 2026 skysun233

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// A short update can close a recent everyday thread without repeating its
// nouns. Match states, never use another speaker's text as positive evidence.
export const identifier = value => (typeof value==='string' || Number.isSafeInteger(value))
  && /^[\p{L}\p{N}_:./+-]{1,160}$/u.test(String(value)) ? String(value) : '';

const sensitive=/家暴|离婚|感情问题|网恋|失恋|失业|裁员|丧事|欠款|欠债|抑郁|惊恐|疾病|生病|手术|复查|治疗|体检|看病|病情|住院|心理咨询|霸凌|创伤|去世|急诊|受伤|怀孕|流产|性骚扰|自伤|报警|求救|秘密|别让|别告诉|不公开/u;
const shut=/翻篇|这事就到这|到此为止|不用安慰|不需要安慰|不想被安慰|不想被问|不方便说|别追问|别安慰|别问|不想谈|不想说|先不聊|不想聊|别管我|别关心|不用关心|别打扰|换个话题|不必再提|别翻旧账|暂时不说|让我静静|别再问|不要再问|别提了|别再提|不想再提|就此打住/u;
const busy=/赶时间|赶 deadline|急用|先忙|忙着|在开会|没空|只说正事|只聊正事|只是通知|只是说一声|打个卡|求助|先解决|先别打岔|不用回|别插话|没心情|想静静|受不了|崩溃|救命|很痛苦|难受|难过|想哭|别烦|很烦|好烦|心烦|生气|着急|出事了/iu;
export function careBoundary(text){
  return shut.test(text)||/(?:别|不要|不许|不用)(?:再|继续)?(?:主动)?(?:关心|追问|问起|问我|安慰|提起|说起|提醒我|打听|聊起|提(?!交|供|升|前|高|示|取)|问)/u.test(text);
}
export function avoidCallback(text){
  return careBoundary(text)||busy.test(text)||sensitive.test(text)||/体检|检查身体|去做检查|就诊|复诊|化验|治疗|看医生|心理医生/u.test(text);
}

const minute=60000;
const norm=t=>String(t??'').normalize('NFKC').trim().replace(/[~!。…,.，、\s]+$/gu,'').replace(/(?:啦|呀|啊|哇|呢|咯|喵|哦){1,2}$/u,'');
const wake=/^(?:(?:大家|各位)?(?:早上好|早安)(?:大家|各位)?|我?(?:刚刚|刚|才)醒|(?:早[~!，,\s]*)?(?:我)?(?:刚刚|刚|才|终于)?(?:起床了?|睡醒了?|醒了|起来了)(?:上班了?)?)$/u;
const rest=/^(?:我)?(?:今天|现在|这回|也|先|要|准备|去|得|该|真的|回去){0,3}(?:睡觉了?|睡了|去睡了|去睡觉|困了|太困了|好困了?|困困|有点困|有点睡眠不足|没睡够|想睡觉了?)(?:[，,\s]*(?:大家|各位)?晚安(?:大家|各位)?(?:[，,\s]*大家注意休息)?)?$/u;
const night=/^(?:大家|各位)?晚安(?:大家|各位)?$/u;
const work=/^(?:我)?(?:刚|要|准备|又要|正在|还在|开始|去|得|今天|现在){0,2}(?:加班|上班|开工|赶工|上课|上学|赶作业|写作业|出门上班|去上班)(?:了|中|去|去了)?$/u;
const end=/^(?:我)?(?:刚|刚刚|现在|终于|总算|已经|可算|才){0,2}(?:下班|下课|放学|收工|忙完|写完作业|加完班|回到家|回家|到家|到宿舍)(?:了|了啊)?$/u;
const travel=/^(?:我)?(?:已经|刚|现在|终于|还在|准备|正在|在|刚刚){0,2}(?:出门了|赶路|坐车|等车|上车了|出发了|在路上|回家路上|路上|坐上车了|站着累死了|站着累死|走累了|累死了|好累了?)$/u;
const hungry=/^(?:我)?(?:好|有点|真的|快|肚子|又|太){0,2}(?:饿了?|饿死了|饿坏了|饿要死了|饿得不行了|还没吃饭|没吃饭|没顾上吃饭|肚子饿了)$/u;
const meal=/^(?:我)?(?:刚|准备|刚刚|终于|总算|现在|已经|去|要去|才){0,2}(?:开饭了|吃上饭了|吃饱了|吃完饭了?|吃好了|吃(?:早|午|晚)?饭了|吃饭去(?:了)?|吃了(?:早|午|晚)(?:餐|饭))$/u;
const hints={
 wake:'对方先前聊到休息，现在又来打招呼或说起床了。可随口问一句休息得怎么样，不推断睡了多久。',
 night:'你们之前互道过晚安。可以接一句轻松的早安，不推断作息。',
 finish:'对方之前提过有事要忙。可以顺口道声辛苦，别追问安排或断言事情都做完了。',
 home:'对方之前提过奔波或疲倦。顺着现在这句关心一下，别提地点或行程，也不推断已经到家。',
 food:'对方先前提过饿，顺着此刻的分享接一句，别催促或假定吃过了。',
 project:'对方先前提到在忙这件事，现在又分享了进展。可以顺着进展鼓励一句，不假设已经完成。'
};
function project(t){
 const m=/^我(?:最近|这几天|今天|现在|刚刚|终于|总算|之前|刚|还在|正在|在|又|又在|继续|总算把|把){0,3}(?:调试|优化|改|画|写|做|修|跑|练习|搭建)(了|完了|好了|通了)?([\p{L}\d+#]{3,16}?)(搞定了|跑通了|能用了|写完了|画完了|做完了|修好了|做好了|完成了|有进展了|了)?$/u.exec(t);
 if(!m||/你|他|她|大家|别人|帮|替|我|的|自己|一下|东西|这个|那个|不|没|再说|听说|准备|打算|如果|说|想|朋友|同事|同学|问题|事情|任务|工作|就|明天|下次|项目$|游戏里|小说里|好像|可能|也许|要是|假如|假装|打比方|举例|可以|需要|能不能|吗|么|是不是|还要|想要/u.test(t.slice(1)))return;
 return {name:m[2],progress:!!(m[1]||m[3])};
}
// Only the host's configured names can identify a plain-text greeting.
// The old turn must also have an independently verified sent reply.
const greetings=[
 ['pat',/^(?:摸摸|摸头|拍拍)(.+)$/u,/摸|拍|头发|发夹|呆毛/u],
 ['hug',/^(?:抱抱|抱一下|拥抱)(.+)$/u,/抱|怀里/u],
 ['highFive',/^(?:击掌|碰拳)(.+)$/u,/击掌|碰拳|拍手/u],
 ['goodnight',/^晚安(.+)$/u,/晚安|好梦|睡个/u]
];
function greeting(t,mentions){
 if(!Array.isArray(mentions))return;
 for(const [action,pattern,reply] of greetings){
   const name=pattern.exec(t)?.[1];
   if(!name||!/^[\p{L}\d]{2,12}$/u.test(name)||!mentions.includes('@'+name))continue;
   return {daily:'greeting',anchors:[name,t.slice(0,-name.length)],action,reply,span:7*24};
 }
}
export function dailyCue(text,mentions){
 if(typeof text!=='string'||text.length>36||/[\r\n@?？]|别|不要|不想|不回|打扰/u.test(text)||avoidCallback(text))return;
 const t=norm(text);
 if(wake.test(t))return {daily:'wake',anchors:['睡','休息','困','晚安','起床'],span:16};
 if(end.test(t))return {daily:'finish',anchors:['班','课','工作','忙','回家','到家','饿','路上'],span:15};
 if(meal.test(t))return {daily:'food',anchors:['吃','饿','饭'],span:4};
 const ritual=greeting(t,mentions);
 if(ritual)return ritual;
 const p=project(t);
 if(p?.progress)return {daily:'project',anchors:[p.name],span:7*24};
}
function link(cue,t,nowText,age){
 switch(cue.daily){
 case 'greeting':
   if(t===nowText&&age>=120)return 'greeting';
   break;
 case 'wake':
   if(rest.test(t)&&age>=45)return 'wake';
   if(night.test(t)&&age>=180&&/早/u.test(nowText))return 'night';
   break;
 case 'finish':
   if((work.test(t)||/^(?:我)?(?:还没下班|还在加班|还没下课|还在上课)$/u.test(t))&&!(/下课|放学/u.test(nowText)&&/班|开工/u.test(t))&&
      !(/下班|收工|加完班/u.test(nowText)&&/上课|上学/u.test(t)))return 'finish';
   if(/家|宿舍/u.test(nowText)&&/到|回到|回家了/u.test(nowText)){
     if(travel.test(t))return 'home';
   }
   break;
 case 'food':if(hungry.test(t))return 'food';break;
 case 'project':{
   const p=project(t);
   if(p&&!p.progress&&p.name===cue.anchors[0])return 'project';
 }
 }
}
const unsafe=e=>e.dialogueExcluded||e.courseReply||e.quotedMessageId!=null||e.replyMessageId!=null||
 e.quote||e.quoted||e.quotedText||e.isQuote||e.mentionedOther||e.mentions?.length||e.fromAgent||
 e.removed||e.editedAt||e.recalled||e.revoked||e.revokedAt||e.layerWithdrawn||e.layerUncertain||
 e.anonymous||e.isAnonymous||e.noMemory||e.private||e.forwarded||e.isForward||e.authorConflict||
 e.replyConflict||e.repeatCount>1||e.repeatSpeakers?.length||e.archived||e.replaced;
const local=(r,id)=>r?.ok&&!r.self&&!r.expired&&r.actor===id&&!unsafe(r.e)&&r.e.text.trim()===r.text&&
 identifier(r.e.sourceId)&&r.e.sourceId.startsWith('in:'+id+':');
const sameEcho=(a,b)=>a===b||wake.test(a)&&wake.test(b)&&a.includes('早')&&b.includes('早')||
 night.test(a)&&night.test(b);
const replyTopic={wake:/休息|晚安|睡|好梦|困/u,night:/晚安|好梦/u,home:/路上|辛苦|休息|到家/u,
 finish:/辛苦|加油|休息|下班|上班|上课/u,food:/吃|饿|饭/u};
export function dailyHint({cue,request,current,rows,chat,member,now,closedAt,cutoff,safe,max}){
 if(!local(current,member)||current.e.at>now||now-current.e.at>5*minute)return;
 const at=current.e.at,t=norm(request),since=at-cue.span*60*minute;
 const candidates=[];
 for(const r of rows){
   if(r.self||r===current||r.actor!==member||r.e.at<since||r.e.at>=at)continue;
   const age=(at-r.e.at)/minute,prior=norm(r.text);
   if(!local(r,member)||!safe(r)||r.e.at<=closedAt||age<20||prior===t&&cue.daily!=='greeting')continue;
   const kind=link(cue,prior,t,age);
   if(kind)candidates.push({r,prior,kind});
 }
 if(!candidates.length)return;
 const {r,prior,kind}=candidates.sort((a,b)=>b.r.e.at-a.r.e.at)[0];
 // Do not associate two clusters of greetings, or revive a resolved state.
 for(const e of chat.events){
   if(!e||e===current.e||e===r.e||e.kind==='self'||!Number.isFinite(e.at)||e.at>at||
      e.at<r.e.at-3*minute||cutoff!=null&&!(e.turn<=cutoff))continue;
   const s=norm(e.groupBody||e.text);
   if(e.speakerId!==member){
     if(kind==='greeting'&&norm(e.who)===cue.anchors[0])return;
     if(Math.abs(e.at-r.e.at)<=3*minute&&sameEcho(s,prior)||at-e.at<=3*minute&&sameEcho(s,t)||
        kind==='project'&&s.includes(cue.anchors[0]))return;
   }else if(e.at>=r.e.at){
     if(careBoundary(s)||/开玩笑|不是我|说错|改口|记错|别问|别关心|不用担心|别管|别回|别提|算了|不聊|已取消|别接话|打扰|别再摸|别碰|别抱|讨厌这样|我没说|我在复读|是在模仿/u.test(s)||
        kind==='food'&&/^(?:我|已经|刚|刚刚|早就|现在|也|都|其实|真的|才)*(?:不饿|吃饱|吃过|吃完|吃了|吃上|开饭|不吃|没饿)/u.test(s)||
        (kind==='wake'||kind==='night')&&/没睡|没去睡|不睡|睡不着|通宵|醒了|起床|早安|早上好/u.test(s)||
        (kind==='finish'||kind==='home')&&end.test(s)||
        kind==='project'&&s.includes(cue.anchors[0])&&/弃|不做|搞错|换|不用|放下/u.test(s))return;
   }
 }
 const linked=rows.filter(b=>b.self&&b.ok&&b.parent===r&&b.actor===member&&!b.expired&&safe(b)&&
   !unsafe(b.e)&&b.e.at>=r.e.at&&b.e.at<=r.e.at+10*minute&&b.e.at<at&&
   b.e.sourceId?.startsWith('out:')&&(identifier(b.e.deliveryId)||b.e.triggerSourceId===r.e.sourceId)&&
   !/别烦|没用|不许|不准|活该|不要|别来|[她他]|@|别摸|别抱|别碰|不喜欢|不愿意|不想|拒绝|走开|别再/u.test(b.text)&&
   (kind==='greeting'?cue.reply.test(b.text):kind==='project'?b.text.includes(cue.anchors[0]):replyTopic[kind].test(b.text)));
 const bot=linked.length===1?linked[0]:null;
 if((kind==='night'||kind==='greeting')&&!bot)return;
 const used=bot?[r.e,bot.e]:[r.e];
 if(used.some(e=>e.momentShownAt<=now&&now-e.momentShownAt<7*86400000))return;
 const prompt=(bot?'【共同对话】你曾回应过这位成员。':'【本人近况】只知道这位成员自己说过的事，不称你参与过。')+
   (kind==='greeting'?'这位成员以前也这样招呼过你，可以带点熟悉感回应。不暗示现实接触、亲密关系或特殊称呼。':hints[kind])+
   '只接当下这句，不点名、不翻旧话、不说教。气氛不合就略过。';
 if(prompt.length>max)return;
 return {thread:bot?'dailyExchange':'dailyUpdate',used,prompt,moment:r.e};
}
