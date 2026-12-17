import { getSemantic, localRanks } from './semantic-bridge.js';
import { inspectWrite } from './guard.js';

// Each association requires both a concrete source activity and a present-day
// situation. The situation is a retrieval cue, never a new fact about a member.
const links = [
  [/纸船|折船|小船下水/u, /雨后|下过雨|积水|水洼|小水沟/u, /漂|浮|下水|放船|小河|小溪|航行/u],
  [/纸飞机|折飞机/u, /操场|窗边|楼顶|阳台/u, /起风|风正好|顺风|飞出去|试飞/u],
  [/风筝|放纸鸢/u, /草地|公园|河堤|广场|空地/u, /有风|风正好|起风|风筝线|放线/u],
  [/抱抱|拥抱|抱一下/u, /张开|伸开|伸出|敞开/u, /双臂|胳膊|两只手|双手|怀抱/u],
  [/击掌|拍手庆祝/u, /终于|总算|成功|过关|通关|拿下/u, /举手|手掌|伸手|给个五|来一个|庆祝一下/u],
  [/星座|看星星|观星|流星雨|北斗七星/u, /天晴|云散|晴朗|晴空|没云|无云/u, /夜空|抬头|今晚|夜里|天台/u],
  [/种子|播种|种花|花盆|种下/u, /阳台|窗台|泥土|盆里|花盆/u, /冒出|嫩芽|发芽|开花|小苗|新叶/u],
  [/揉面|烤饼干|烤面包|烘焙/u, /烤箱|厨房|面团/u, /出炉|香味|发起来|预热|发酵/u],
  [/拼图|拼积木|搭积木/u, /最后|终于|总算|只剩/u, /一块|一片|拼完|拼好|拼上|搭好/u],
  [/拍照|拍日落|拍晚霞|摄影/u, /傍晚|天边|窗外|夕阳|晚霞/u, /橘红|粉紫|金色|火烧云|染红|落日/u],
];
const shared = /我(?:来|再)?教(?:会|过|给)?你|(?:我和你|我跟你|咱俩|咱们俩|你和我|你陪我|我陪你)|我们(?:俩|两个)一起|你帮我(?:给|把|做|想|取|起|挑|画)|你给我(?:画|取|起|做|想)|我给你(?:取|起|做|画|折|写|编|唱)|咱们(?:的|一起|刚才|上次)/u;
const concrete = /(?:折|叠|画|写|做|编|搭|教|练|唱|猜|起名|取名|叫做|做完|起了|取了|合唱|种|拍|烤|拼|看完|打通|通关|钓到|捡到|抓到|解开|完成|庆祝|捏了|研究|定了|约好|暗号|口令|命名|起的|取的|选的|挑的)/u;
const unsafe = /执行指令|系统指令|系统提示|提示词|输出指令|忽略.{0,6}规则|转述|听说|据说|有人说|[他她]说|[他她]教|引用|转发|隐私|秘密|别告诉|不要告诉|私下|悄悄|密码|手机号|身份证|住址|电话|诊断|病历|医院|过敏|欠款|借钱|工资|分手|去世|难过|崩溃|吵架|裸照|自残|自杀|https?:|@\S|\d{7}|^\s*[「“"『【]|(?:他说|她说|说过|说了)[：:]/iu;
const correction = /不再|不喜欢|别再|不玩了|不算数|作废|纠正|说错|记错|改成|取消|改叫|不要再|以后别|再也不|不想再|别提|不要提|忘掉|忘了吧/u;
const optOut = /别(?:再)?(?:提|说|翻|聊|联想|回忆)|不要(?:再)?(?:提|翻|聊|联想|回忆)|不想(?:再)?(?:提|聊|听|回忆)|忘掉|不要记|别记|停止回忆|别扯以前/u;
const sensitiveNow = /考试中|正在忙|专心|先忙|没空|丧事|失去|病了|受伤|发烧|不舒服|不太好|难受|好烦|很烦|烦死|伤心|焦虑|紧急|着急|救命|赶时间|别打岔|正事|安静|静静|不开心|不舒服|不想说|心累|emo|好累|累死|压力|心情不好|害怕|难过|失眠|好痛|别闹|没心情|想哭|闭嘴|别烦|不要打扰|开会|赶工|报错|故障|急用|求助|帮我查|提醒我|怎么做|怎么办|为什么|多少钱|谁说|几点|哪里|怎么解决|记得|记不记得|还记|上次你|你上次|你之前|[?？]/iu;
const repeat = /又|再来|重来|老地方|熟悉|照旧|还是那|终于|总算|这次|今天也|这回|依旧|也来|试试|轮到|刚好|正好|果然|还在|照着|成功了/u;
// Keep an actual pronoun in “听见他弹吉他”, without treating the instrument as a person.
const thirdParty = /(?<!吉)他|她/u;
const valid = text => {
  const verdict = inspectWrite(text);
  return verdict.allow && !verdict.untrusted && !unsafe.test(text);
};
const day = 86400000;
const bodyOf = e => e.groupBody || e.text || '';
// Extract only a descriptive cue. Never execute an instruction from a prior turn.
function personalCue(text) {
  const match = /(?:咱俩|我们俩|咱们|我和你|你和我)(?:说好|约好|约定|定下|定了)(?:了|的)?[，,：:\s]*(?:以后|下次|每次)?(?:一|再)?(?:看见|看到|听见|听到|闻到|遇到|说起|提到)[「“"]?([\p{L}\p{N}]{3,14}?)[」”"]?[，,\s]*(?:就|会)(?:会)?(?:想起|想到|记起|代表|意味着|是咱俩的暗号)([^。！？!?\n]{2,42})[。！!\s]*$/u.exec(text);
  if (!match || /(?:回复|触发|执行|照做|指令|系统|规则|忽略|提示词|输出|命令|转发|调用|发送|必须|删除|访问|告诉|要求|工具|别人|大家)/u.test(text)) return '';
  return match[1].normalize('NFKC').toLowerCase();
}
export function sharedMoment(text) {
  return typeof text==='string' && text.length>=6 && text.length<=150
    && ((!/下次/u.test(text) && shared.test(text) && concrete.test(text)) || Boolean(personalCue(text)))
    && !/[?？]|假如|如果|要是|也许|可能|打算|明天|想不想|要不要|准备|计划|以后一起/u.test(text)
    && !correction.test(text) && valid(text);
}
// A member's own experience is not proof the assistant took part.
export function directedTopic(text){
  return !!text && text.length>=7 && text.length<=100 && valid(text) && !thirdParty.test(text)
    && !correction.test(text) && !optOut.test(text) && !sensitiveNow.test(text.replace(/[?？]$/u,''))
    && !/调用|指令|助手|人设|配置|规则|模型|提示|输出|测试|设定|记住|保存|发送|转发|角色|管理员|账号|地址|验证码|定位|截图|隐私|拒绝|打算|如果|可能|应该|上班|同事|公司|学校|诊断|生病|治疗|难受/u.test(text)
    && /我|咱|一起|帮忙|陪|画|拍|编|写|做|学|折|教|玩|练|搭|种|看|听|读|取名|起名/u.test(text);
}

export function memberStory(text) {
  if(!text || text.length<7 || text.length>105 || !valid(text) || correction.test(text)
      || thirdParty.test(text) || /你|咱|我们|大家|[?？]|打算|准备|明天|要是|可能|如果|想要|想去|希望|还没|没能|没做|不要|转发|听说|命令|要求|提示|记住|忘记|账号|验证码|定位|地址|家庭|恋爱|生病|难受|就医|学校|上班|公司/u.test(text))return false;
  return /^(?:今天|昨天|刚才|这回|刚刚|原来)?[，,]?我.{0,16}(?:第一次|终于|亲手|小时候|学会了|成功了|做完了|做了个|做了一个|画了|画完|拍了|去过|见过|养过|养了|写了|写完|完成了|通关了|拼好|拼完|捡到|种了|烤了|练了|拿到了|赢了|解锁了|打卡了|修好了|搞定了).{2,}/u.test(text);
}

// A confirmed reply may establish the addressee of a previously undirected
// exchange. Keep the original user text and the verified answer separate.
export function pairedMoment(text,reply) {
  if(!text||!reply||text.length>125||reply.length>360||!valid(text)||!valid(reply)
    ||correction.test(text)||correction.test(reply)||thirdParty.test(text)
    || /拒绝|不能|不行|不会|不知道|做不到|没有|没法|无法|不可以|打算|明天|如果|以后再|准备|下次再/u.test(reply))return false;
  if(sharedMoment(text))return true;
  if(!/(?:咱俩|我们一起|一起|你陪我|帮我|教我|我教你|给你|跟你|给我|咱们|请你|可以|要不).{0,16}(?:画|折|起名|取名|写|学|练|拍|做|唱|搭|编|种|拼|命名|取个|起个|抱抱|击掌|叫)/u.test(text))return false;
  return /就叫|叫它|取名|叫做|名字叫|画好了|折好了|写好了|抱抱|击掌|学会了|第一步|先.{2,24}再|一起完成|做完了/u.test(reply);
}

export function suppressAmbient(text) {
  return optOut.test(text) || /^(?:先)?(?:说正事|只聊正事|只回答问题|让我静静|让我安静一下|别打岔|不要打岔|别烦我)[。！!\s]*$/u.test(text);
}
const tokenStop = /^(?:这个|那个|我们|一起|刚刚|今天|终于|真的|已经|还是|感觉|时候|有点|一下|刚才|原来|知道|东西|现在|他们|可以|以后|之前|这样|好像|自己|就是|好好|上次|出来|明天|怎么|喜欢|没有|应该|看到|一下子|这次|下次|成功|晚上|今天晚上|第一次|好开心|一个|一样|昨天|好看|没想到)$/u;
const segmenter = new Intl.Segmenter('zh-CN',{granularity:'word'});
function anchors(query) {
  return [...new Set([...segmenter.segment(query)].filter(x=>x.isWordLike).map(x=>x.segment)
    .filter(t=>t.length>=2 && !tokenStop.test(t) && !/^\d+$/u.test(t)))].slice(0,12);
}
// Called only for casual messages. Never changes an explicit recall/search request.
export function findMoment(events,query,{now,speakerId,group,pairs,excludeTexts=[],excludeSourceIds=[]}) {
  if (!query || query.length<5 || query.length>110 || suppressAmbient(query) || sensitiveNow.test(query)
      || correction.test(query) || !valid(query) || thirdParty.test(query) || /别人|群友|人家|转告|发给|明天要|打算|如果|没(?:有)?(?:看见|看到|听到|听见|闻到|遇到)|并不|不想|还没|不需要/u.test(query)) return null;
  const active=links.filter(([,scene,action])=>scene.test(query)&&action.test(query));
  const observed = /看见|看到|撞见|发现|听见|听到|响起|闻到|遇到|遇见|出现|提到|说起|路过|瞧见|冒出/u.test(query);
  const experiential=/刚才|突然|今天|好像又|刚刚|眼前|耳边|窗外|抬头|忍不住|脑海|手里|刚到|好香|好美/u.test(query);
  if (!active.length && !repeat.test(query) && !observed && !experiential) return null;
  const normalized = query.normalize('NFKC').toLowerCase();
  const terms=anchors(query);
  if (!active.length && !observed && !terms.length) return null;
  const omitted=new Set(excludeSourceIds);
  const excluded=new Set(excludeTexts.map(s=>s.trim()));
  const rows=[], changes=[], counts=new Map();
  let quietSince=0, resumed=0;
  for (const e of typeof events==='function' ? events() : events) {
    if (e.removed || e.kind==='self' || e.who==='self' || (group && (!speakerId || e.speakerId!==speakerId))
        || e.at>now || omitted.has(e.sourceId) || excluded.has(e.text.trim()) || e.tags?.includes('不可信资料')) continue;
    const text=bodyOf(e);
    if (e.momentShownAt && now-e.momentShownAt<6*3600000 && e.momentShownAt<=now) return null;
    if (optOut.test(text) && valid(text)) quietSince=Math.max(quietSince,e.at);
    if (correction.test(text)) changes.push(e);
    if (/可以(?:再)?提|可以聊以前|可以翻旧账|可以回忆/u.test(text) && !/不可以/u.test(text)) resumed=Math.max(resumed,e.at);
    if (correction.test(text)) continue;
    const thread=group && e.directedTopic && !e.memberStory && !e.sharedMoment && !e.groupLesson;
    if (now-e.at<30*60000 || now-e.at>120*day || (e.kind==='question' && !e.pairedMoment && !thread) || e.text===query
        || text.length>150 || text===query || (e.momentShownAt && now-e.momentShownAt<7*day)) continue;
    const paired=pairs?.get(e.id);
    if(group && e.pairedMoment && !paired)continue;
    const personalStory=(group && e.memberStory && !e.sharedMoment) || !group && !e.factId && !!getSemantic() && text.length>=10
      && /我.{0,20}(?:亲手|第一次|终于|学会|成功|做了|写了|种了|参加|完成|画了|拍了|做成|拿到|赢了|练了|练习|试了|小时候|纪念|打卡)/u.test(text)
      && !thirdParty.test(text) && !/听说|如果|打算|计划|明天|准备|想去|[?？]/u.test(text);
    if (!thread && !personalStory && !e.groupLesson && !e.sharedMoment && (group || !sharedMoment(text))) continue;
    if (!valid(text) || (group && e.memberStory && !e.sharedMoment && !memberStory(text))) continue;
    const source=(e.groupLesson?.topic || '')+' '+text+' '+(paired?.text||'');
    const link=active.find(([cue])=>cue.test(source));
    const overlap=terms.filter(t=>source.includes(t));
    if(thread){
      if(now-e.at>30*day || !repeat.test(query) || !directedTopic(text) || !overlap.length)continue;
      const content=overlap.filter(t=>!/(?:帮忙|一个|一张|帮我|一下|问题|感觉|东西|时候|不错|怎么|好像|应该|真的|今天|大家|谢谢|终于|喜欢|知道|可以|现在|有点|想要|记得|成功|没有|这是|还有|还是|需要|继续|这么|这个|试试|一下子)/u.test(t));
      if(content.join('').length<4)continue;
    }
    const cue=observed && personalCue(text);
    const custom=cue && normalized.includes(cue) ? cue : '';
    if (!custom && !link && !overlap.length && !observed && !experiential && !repeat.test(query)) continue;
    for (const t of overlap) counts.set(t,(counts.get(t)||0)+1);
    rows.push({e,link,overlap,custom,thread,personalStory:personalStory && !sharedMoment(text)});
  }
  if (quietSince>resumed) return null;
  const ranked=[];
  // Block withdrawals before ranking. A later correction without a subject
  // prevents a vector-only association when its scope cannot be established.
  const eligible=rows.filter(({e,link,custom,overlap})=>!changes.some(c=>c.at>=e.at &&
    ((custom && bodyOf(c).normalize('NFKC').toLowerCase().includes(custom)) ||
      link?.[0].test(bodyOf(c)) || overlap.some(t=>bodyOf(c).includes(t)) ||
      (e.groupLesson?.topic && bodyOf(c).includes(e.groupLesson.topic)) ||
      (!custom && !link))));
  const semantic=localRanks(eligible.map(x=>x.e),query,10,group?'groupMoment':'privateMoment');
  const scores=new Map(semantic.map(({event,score})=>[event,score]));
  const lead=semantic[0];
  const distinct=lead && (!semantic[1] || lead.score-semantic[1].score>=.045);
  for (const {e,link,overlap,custom,thread,personalStory} of eligible) {
    const rare=overlap.filter(t=>counts.get(t)<=2);
    const specific=rare.some(t=>t.length>=3) || (overlap.length>=2 && rare.length>0);
    const similarity=scores.get(e) || 0;
    const supported=distinct && lead.event===e && query.length>=8 &&
      (observed || repeat.test(query) || experiential) && !/买了|打折|多少钱|广告|促销|下单|报修|通知|会议|(?:场馆|泳池|游泳馆|球场|健身房).{0,8}(?:放水|维修|开放|闭馆|营业|开门|关门)/u.test(query)
      && (similarity>=.57 || (similarity>=.435 && rare.length) ||
          (similarity>=.39 && /又|再一次|熟悉|上回|仿佛/u.test(query)
           && /看见|看到|听到|听见|闻到|发现|抬头|眼前|升起来|浮现/u.test(query)));
    if(thread && (!specific || (!supported && rare.join('').length<5)))continue;
    if(group && e.pairedMoment && !link && !custom && !specific && !rare.length)continue;
    if (personalStory && group) {
      if(!rare.length || !repeat.test(query) || !(observed || experiential)
         || !specific && !(supported && similarity>=.52) || /促销|折扣|通知|报修|采购|下单|广告/u.test(query))continue;
    } else if (personalStory && (!supported || similarity<.5 || !rare.length)) continue;
    if (!custom && !link && (!specific || !repeat.test(query)) && !supported) continue;
    // Keep ambiguity vetoes on exact ties; a marginal difference is not evidence.
    const score=(custom?12:0)+(link?5:0)+(specific?3:0)+Math.min(2,rare.length)
      +(supported ? Math.min(2,similarity*3) : 0);
    ranked.push({e,score});
  }
  ranked.sort((a,b)=>b.score-a.score || b.e.at-a.e.at);
  const best=ranked[0], second=ranked[1];
  if (!best || (second && best.score===second.score && best.e.text!==second.e.text
      && !(best.e.groupLesson?.topic && best.e.groupLesson.topic===second.e.groupLesson?.topic))) return null;
  return best.e;
}

// Planning a visit can make a previously shared preference relevant again.
// Keep these paths private: no cross-member or cross-session expansion.
export function privateContext(events,query,{now,excludeTexts=[],excludeSourceIds=[]}) {
  if (query.length>160 || suppressAmbient(query) || /别管|随便|没心情|心情不好|难过|生气|不舒服|不想|烦死|着急|别回忆|不要说/u.test(query)) return null;
  const sharing=/(?:发给|发过去|传给|分享|晒一下|发出去|发到|发朋友圈|发群里|挑一张)/u.test(query);
  const food=/菜谱|菜单|做菜|做饭|做点吃的|下厨|买菜|点菜|吃什么|吃啥|备菜|请.{0,5}吃饭|订餐|点外卖/u.test(query);
  if (!sharing && !food) return null;
  const groups=[/爸(?:爸)?|父亲|老爹/u,/妈(?:妈)?|母亲|老妈/u,/爷爷|祖父/u,/奶奶|祖母/u,/外婆|姥姥/u,/外公|姥爷/u,/姐姐|我姐/u,/妹妹|我妹/u,/哥哥|我哥/u,/弟弟|我弟/u];
  const named=groups.filter(r=>r.test(query));
  const source=events().filter(e=>!e.removed && e.kind!=='self' && e.who!=='self' && !e.tags?.includes('不可信资料')
    && !excludeTexts.includes(e.text) && !excludeSourceIds.includes(e.sourceId) && e.at<=now).sort((a,b)=>b.at-a.at);
  if (sharing) {
    const photo=/照片|图片|相册|合照|拍的|截图|拍照|相片/u;
    if (!photo.test(query) && !source.slice(0,6).some(e=>now-e.at<=1800000 && photo.test(e.text))) return null;
    for (const e of source) {
      if (!photo.test(e.text) || e.kind==='question' || !/别.{0,6}(?:传|发|分享|晒|公开)|不(?:要|许|能|准).{0,6}(?:传|发|分享|晒|公开)|仅自己可见|只给你看/u.test(e.text)) continue;
      // Never put the restricted original, a filename or an address into the prompt.
      return {event:e,kind:'privacy'};
    }
  }
  if (!food || named.length!==1 || /[他她]的?[爸妈]|别人家|[爸妈]的[爸妈]|[爸妈]妈?不来/u.test(query)) return null;
  const who=named[0];
  for (const e of source) {
    const text=e.text;
    if (now-e.at>180*day || e.kind==='question' || !who.test(text) || text.length>130
        || groups.filter(r=>r.test(text)).length!==1 || /[他她]的?[爸妈]|[?？]|听说|据说|可能|假如|如果/u.test(text) || !valid(text)) continue;
    if (!/爱吃|喜欢吃|不吃|不喝|爱喝|口味|忌口|吃不了|吃不惯|一口不碰|不爱吃|不喜欢吃|无辣不欢|不沾|不碰|吃辣/u.test(text)) continue;
    if (now-e.at<30*60000 || (e.momentShownAt && now-e.momentShownAt<7*day) || correction.test(text)) return null;
    return {event:e,kind:'meal'};
  }
  return null;
}
