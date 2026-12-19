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
// A bounded, read-only reconstruction of a single member's account.
// No inferred outcome, sentiment or relationship is persisted.
export const identifier = value => (typeof value==='string' || Number.isSafeInteger(value))
  && /^[\p{L}\p{N}_:./+-]{1,160}$/u.test(String(value)) ? String(value) : '';


const day=86400000;
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const ambiguous=/^(?:事情|东西|今天|那个|这次|这个|上次|以前|之前|那次|任务|结果|计划|活动|当时|最近|这些|那些|那个事|怎么样|那件事|这件事|我们|咱们|一些|后来|问题|最后|情况|经历|工作|项目|过程|考试|安排|进展|事情经过|原来|心情|生活|聊天|怎么办|一切|怎么样了|那天|自己|好像|现在|真的|一起|之前的事|结果出来|学习|练习|准备|成功|终于|总算)$/u;
const third=/[他她]|我(?:的)?(?:爸|妈|哥|姐|弟|妹|同学|同事|朋友|室友|家人|孩子|对象)|群友|听说|据说|转述|别人|大家|人家|有人|转发|引用|听人说|说我|替人|开玩笑|假装|复读|转告/u;
const speculative=/如果|可能|假如|要是|万一|大概|也许|应该会|差点|说不定|但愿|希望|祝你|祝我|肯定能|据说|看起来|[?？]|是否|能不能|会不会|是不是|[吗吧][。！!]*$/u;
const revision=/改口|更正|刚才说错|说错了|搞错了|弄错了|记错了|前面说错|其实没有|其实没|作废|撤销|误报|收回刚才|不算数|并没有/u;
const restart=/重新报名|又报了|再来一次|重新开始|重来一次|新一轮|下一轮|第二次报名|换了一家|另一次|另外一场|另一场|新的那场|新的一场|新一届/u;
const start=/报名|收到.{0,5}通知|要参加|要去|准备|打算|第一次|开始|接到|约好|定在|轮到我|安排在|接下了|接手/u;
const worry=/担心|紧张|害怕|不敢|焦虑|心慌|忐忑|没底|压力|有点怕|发愁|不安|怕自己|怕我|怕做不好|怕失败|怕出错/u;
const relief=/松了口气|踏实了|如释重负|安心了|放心了|没那么紧张|不怕了|不再怕|不紧张了|好多了|缓过来了|释然了|放下了|不担心了|不再担心/u;
const underway=/练了|练习|试了|照着|照你|按你|在做|进行中|做到一半|完成了.{0,4}(?:一半|部分|第一步)|准备好了|做到第|改了几次|已经开始|刚开始|正在|还在学|还在练/u;
const support=/可以|建议|试试|先|别急|加油|没关系|一起|慢慢|陪你|教你|练习|别怕|稳住|相信你|放松|呼吸|别担心|不妨|记得|要不要|练一遍|我在|不用怕|别紧张|别慌|你能行/u;
const negative=/没(?:有)?(?:能)?(?:通过|过关|考过|过了|考上|入选|成功|完成|做完|解决|拿到|被录取|录取)|没过(?:关|了|啊|呀|[，。！!]|$)|未(?:通过|能通过|入选|成功|录取)|落选|落榜|没选上|失败了|被拒了|被淘汰|被刷下/u;
const cancelled=/取消了?|作废了?|放弃了|不参加了|不去了|撤销了|不做了|退出了/u;
const open=/还没|还未|没出结果|还在等|等(?:待)?(?:结果|通知|消息)|未公布|没公布|没消息|结果未知|没定|尚未|未完成|未解决|还差|没做完|没完成|没解决|还不确定|推迟|延期|暂缓|没那么快|没有结果/u;
const finished=/成功了|解决了|搞定了|做完了|完成了|写完了|修好了|画完了|终于过了|顺利过了|通过了|已通过|考过了|考上了|拿到了|录取了|入选了|赢了|获奖了|晋级了|过关了|办好了|总算过了|合格了|(?:考试|答辩|面试|笔试|科目[一二三四])过了/u;
const onlyEnded=/结束了|考完了|面完了|比完了|交卷了|讲完了|已经交了|提交了/u;
const changed=/改期|延期|暂缓|重新|改了|改成|换了|取消|更正|说错|记错|误报/u;
const resultLabel={done:'本人报喜或确认完成',failed:'本人报告未成功',cancel:'本人说已取消',pending:'结果待定',ended:'本次已结束，结果未知',unknown:'结果未知'};

// A result on a separate clause must refer back to the same event.
// “面试还没消息，笔试通过了” cannot close the interview.
function state(text,topic){
  // A later explicit correction outranks an earlier positive word in the same line.
  let status, progress=false;
  for(const part of text.split(/[，,。；;！!\n]|但是|不过(?=我|其实|还|结果)/u)){
    if(!part || speculative.test(part))continue;
    if(topic && !normalize(part).includes(topic) &&
       !/^(?:我|但|其实|结果|现在|后来|最终|最后|已经|终于|总算|顺利|还是|也|并|刚刚|更正|通知说|这次|这回|之前|刚才|真的|才|又|都|就)*(?:没|未|还|等|通过|过关|考上|考过|落选|被|失败|完成|做完|写完|成功|取消|解决|录取|入选|说错|搞错|弄错|放弃|改期|延期|结束|赢|拿到|晋级|获奖|搞定|修好|正在|练习|练了|照你|按你|不是|不去|不参加)/u.test(part))continue;
    if(revision.test(part))status='unknown';
    if(/不(?:是|算)(?:已经)?(?:通过|成功|完成|过了)|没(?:有)?取消|并未取消|没失败|不是没过|没说过/u.test(part)){status='unknown';continue}
    if(/快要|快通过|快完成|快结束|以为|想象|原以为|要是|差点|担心会|怕会|准备取消|打算取消|想取消|才算|不代表|不等于|不能说|不一定|明天就|没考好|好像|估计|好比|梦见|梦到|拿到了.{0,6}(?:通知|资格|机会|邀请)/u.test(part))continue;
    if(cancelled.test(part))status='cancel';
    else if(open.test(part))status='pending';
    else if(negative.test(part))status='failed';
    else if(underway.test(part))progress=true;
    else if(finished.test(part) && !/快要|快完成|快结束|差点|一旦|等我|才能|想要|争取|明天|就能|要是|终于可以|准备|计划|想象|可能|如果|就好了|之前|上次|以为|没有|未能/u.test(part))status='done';
    else if(onlyEnded.test(part)&&!status)status='ended';
  }
  return {status,progress};
}

export function eventSignal(text,linked=false){
  if(typeof text!=='string'||text.length<(linked?2:4)||text.length>160||(!linked&&!text.includes('我'))||third.test(text)||speculative.test(text))return false;
  if(linked && shortUpdate(text))return true;
  return worry.test(text)||relief.test(text)||restart.test(text)||changed.test(text)||
    /报名|练习|收到.{0,5}通知|按你|照你|参加|答辩|通关/u.test(text)||!!state(text).status;
}

const requestCue=/来龙去脉|从头到尾|整个过程|全过程|怎么走过来|一路怎么|怎么过来的|后来怎么样|后来怎样|最后怎么样|最后怎样|最后结果|结局|最终结果|后来结果|最后的结果|复盘|从开始到|怎么一路|后来解决|最后解决|怎么解决的|后来到底|到底过没过|进展到哪|到哪一步|后来有结果|最后通过|最后成功|最后有没有|从一开始|经历了什么|怎么一步步|后来发生|最后发生|后来怎么了|结果出来了吗/u;
function clean(raw){
  const name=normalize(raw).replace(/^(?:能不能|能|可以|请|陪我|帮我|给我|你|还记得|记得|说说|回顾一下|回顾|复盘一下|复盘|一下|梳理一下|讲讲|聊聊|讲一下|关于|那次|上次|之前|以前|我跟你说的|我和你聊的|我们|我|咱们|的|那场|这次|那个|那件|那回|参加|报名|提过的|说过的|提到的|那段|一起|后来|终于|总算|已经|今天|刚刚)+/u,'')
    .replace(/(?:这件事|那件事|这事|那事|这次|那次|从头到尾|最后|后来|的事|的|当时|那一回|到底|终于|总算|已经|顺利|那一场|那场|这场|呀|呢|啊)+$/u,'');
  if(name.length<2 || name.length>20 || ambiguous.test(name) || !/^[\p{L}\p{N}·+#-]+$/u.test(name) ||
    /我|你|怎样|怎么|提起|说过|那个|以前|心情|一起|有过|什么|结果|之前|为什么|到底|记得|哪个|当时/u.test(name))return '';
  return name;
}
export function courseIntent(text){
  if(!text||text.length>100||third.test(text)||/昨天|前天|上周|上个月|\d+月|[「“>@]|假如|如果|转述|据说/u.test(text))return;
  const explicit=requestCue.test(text)&&/我|咱们|还记得|帮忙|关于|复盘|那次|那件事|那场/u.test(text);
  if(explicit){
    const head=text.split(requestCue)[0];
    const topic=head.split(/[，,。？?！!、：:]/u).map(clean).filter(Boolean).at(-1)||
      clean(text.replace(requestCue,'').split(/[，,。？?！!、：:]/u).map(clean).find(Boolean)||'');
    if(topic)return {topic,natural:false};
  }
  if(!/^我|[，,]我/u.test(text)||speculative.test(text)||!/(?:终于|总算|结果出来|按你|照你|好消息|成功了|通过了)/u.test(text))return;
  if(state(text).status!=='done' || worry.test(text)&&!relief.test(text))return;
  const topic=text.split(/[，,。！!]/u).map(part=>{
    if(!finished.test(part) && !/结果出来/.test(part))return '';
    return clean(part.replace(/(?:终于|总算|已经)?(?:通过了|成功了|做完了|完成了|解决了|考过了|考上了|过关了|搞定了|过了|修好了|写完了|拿到了|入选了|晋级了|结果出来了|获奖了|合格了).*$/u,''));
  }).find(Boolean);
  if(topic)return {topic,natural:true};
}

// A reply may start a different subject. Only accept topic-free updates
// that can be read as a short continuation without introducing a new noun.
function shortUpdate(text){
  const compact=normalize(text).replace(/[。！!，,~～、]/gu,'');
  if(compact.length>42)return false;
  return /^(?:我|这次|这回|后来|直接|真的|其实|最后|终于|总算|已经|刚|才|顺利|还是|结果出来了|收到通知了?|收到结果了?|更正一下|更正|说错了|结果是|结果){0,9}(?:通过了|过了|没过|没通过|没有通过|未通过|没考过|考过了|失败了|被录取了|取消了|还没结果|还在等(?:结果|通知)|完成了|做完了|成功了|解决了|搞定了|结束了|松了口气|有点紧张|很紧张|放心了|练了一遍|按你说的试了)(?:啊|啦|了|呀|呢|哈哈|谢谢你|谢谢)*$/u.test(compact);
}

// Only use the transport reply id as a join key. Recheck uniqueness, the
// original message, recipient and sender on each projection (including replay).
function collect(rows,answers,topic,options){
  const edges=new Map(),parent=new Map(),direct=new Set(),stages=[];
  for(const [question,replies] of answers){
    for(const r of replies){
      const id=identifier(r.e.deliveryId);
      if(id)parent.set(id,parent.has(id)?null:{question,r});
    }
  }
  for(const r of rows){
    if(r.self || !r.ok || r.e.repeatSpeakers?.length ||
      /转发|别提|不许|不要再|开玩笑|我替|听人说|群里说|朋友说|不是我|只是举例/u.test(r.text))continue;
    if(options.natural && (r.e.archived || options.now-r.e.at>120*day || options.now-r.e.at<1800000))continue;
    const named=!!r.e.linkedCorrection||normalize(r.text).includes(topic);
    if(!named && !r.e.courseReply || !options.safe(r))continue;
    // Mixed private narratives can be quoted only as background. They cannot
    // become a parent, prove a result, or trigger an unsolicited callback.
    if(third.test(r.text) || /(?:^|[，,。 ])(?:朋友|同事|室友|同学|哥哥|姐姐|弟弟|妹妹|爸妈)/u.test(r.text) ||
       speculative.test(r.text) && !worry.test(r.text) || r.expired){
      if(!options.group && !options.natural && named && !r.e.courseReply &&
         !/[？?]|复盘|还记得|听说|转述|据说|假如|如果|冒充/u.test(r.text)){
        stages.push({row:r,root:r,background:true,label:r.expired?'旧叙述，已更新':'话题背景，主体和结果未核实'});
      }
      continue;
    }
    if(r.e.courseReply){
      if(!named && !shortUpdate(r.text))continue;
      const source=parent.get(identifier(r.e.courseReply));
      if(!source || source.r.e.at>=r.e.at || r.e.at-source.r.e.at>90*day ||
         source.question.e.at>=r.e.at || source.r.e.archived&&options.natural)continue;
      edges.set(r,source.question);
    }else if(named)direct.add(r);
  }
  for(const row of [...direct,...edges.keys()]){
    let root=row,depth=0;
    while(edges.has(root)&&depth++<6)root=edges.get(root);
    if(!direct.has(root))continue;
    const text=row.text;
    if(speculative.test(text) && !worry.test(text))continue;
    const named=normalize(text).includes(topic);
    const {status,progress}=speculative.test(text)?{}:
      !named && /^(?:我)?过了[。！!啦呀]*$/u.test(text)?{status:'done'}:state(text,named?topic:undefined);
    const anxious=worry.test(text)&&!relief.test(text)&&/我|心里|好紧张|有点紧张|很紧张|特别紧张/u.test(text);
    const feeling=worry.test(text)||relief.test(text);
    const label=revision.test(text)?'更正':status?resultLabel[status]:anxious?'当时担忧':
      relief.test(text)?'后来感受':progress?'尝试与进展':start.test(text)?'准备与起因':feeling?'当时感受':'本人提及';
    if(!direct.has(row) && label==='本人提及')continue;
    stages.push({row,root,status,anxious,feeling,label,progress});
  }
  return stages.sort((a,b)=>a.row.e.at-b.row.e.at||(a.row.e.sourceOrder??a.row.e.turn??0)-(b.row.e.sourceOrder??b.row.e.turn??0));
}

export function courseRecall(request,rows,answers,options){
  const {topic,natural}=request;
  const empty={prompt:null,used:[]};
  const stages=collect(rows,answers,topic,{...options,natural});
  if(!stages.length)return natural?undefined:empty;
  let active=[],outcome,conflict=false,previous;
  for(const stage of stages){
    if(stage.background){active.push(stage);continue}
    const e=stage.row.e;
    if(previous && (restart.test(stage.row.text)||
       (outcome && ['done','failed','cancel'].includes(outcome.status)&&start.test(stage.row.text)&&
       !revision.test(stage.row.text)&&e.at>outcome.row.e.at+day))){
      active=[];outcome=undefined;conflict=false;
    }else if(previous && e.at-previous.row.e.at>90*day){
      active=options.group || natural?[]:active.filter(s=>s.row===s.root).map(s=>({
        row:s.row,root:s.root,background:true,label:'早期同话题，未确认同一件事'}));
      outcome=undefined;conflict=false;
    }
    previous=stage;
    if(stage.label==='更正' && stage.status)active=active.filter(s=>!s.status || s.row===stage.root || s.status==='pending');
    active.push(stage);
    if(!stage.status || stage.status==='ended' && outcome && !revision.test(stage.row.text))continue;
    const prev=outcome?.row.e;
    if(prev && prev.at===e.at && (prev.sourceOrder??prev.turn)===(e.sourceOrder??e.turn) &&
       stage.status!==outcome.status)conflict=true;
    else conflict=false;
    outcome=stage;
  }
  const inScope=new Set(active.map(s=>s.row));
  active=active.filter(s=>inScope.has(s.root));
  if(!active.length || outcome && !active.includes(outcome))return empty;
  const first=active[0],last=active.at(-1);
  const concern=active.find(s=>s.anxious);
  const responded=active.filter(s=>!s.background && (answers.get(s.row)||[]).length===1);
  const paired=responded.find(s=>s===concern) || responded.find(s=>support.test(answers.get(s.row)[0].text)) || responded[0];
  const reply=paired && answers.get(paired.row)[0];
  if(natural){
    if(!reply || !support.test(reply.text) || reply.e.archived || options.now-reply.e.at<1800000 ||
       options.now-reply.e.at>120*day || conflict || outcome && outcome.status!=='pending' ||
       active.some(s=>s.row.expired || revision.test(s.row.text)) ||
       (reply.e.momentShownAt<=options.now && options.now-reply.e.momentShownAt<7*day))return empty;
    if(!concern && !active.some(s=>s.progress||start.test(s.row.text)))return empty;
    if(active.length===1 && !concern && topic.length<3)return empty;
  }
  const result=conflict?'同一时点出现矛盾，结果待确认':resultLabel[outcome?.status]||resultLabel.unknown;
  let prompt=natural?'【共同回忆】先回应眼前的进展，合适时轻提旧对话，不归功于自己。':
    '【经历回顾】仅限本人叙述和有来源的回复。助手的建议不能证明已执行。'+
    (active.some(s=>s.background)?'背景仅供核对，勿把他人经历归给提问者。':'')+
    (active.length<stages.length?'只列最近一段。':'')+'最新记录为'+result+'。';
  const chosen=new Map();
  const budget=options.maxChars;
  function line(row,label){return '\n'+options.stamp(row.e.at)+' '+(row.self?'助手':'本人')+'（'+label+'）'+row.text}
  function add(entries){
    let cost=0;
    for(const [row,label] of entries)if(!chosen.has(row))cost+=line(row,label).length;
    if(prompt.length+cost>budget)return false;
    for(const [row,label] of entries)if(!chosen.has(row)){
      const part=line(row,label);
      chosen.set(row,part);prompt+=part;
    }
    return true;
  }
  const stageLine=s=>[s.row,s.label];
  if(!natural && outcome && !add(outcome.row===outcome.root?[stageLine(outcome)]:[[outcome.root,'起因'],stageLine(outcome)]))return empty;
  if(!natural && !options.group && active.length<=5){
    for(const stage of new Set([first,last,concern,...active]))if(stage)add([stageLine(stage)]);
  }
  if(reply && !add([stageLine(paired),[reply,'当时回复']]) && natural)return empty;
  for(const stage of [first,concern,last,active.findLast(s=>s.progress),active.findLast(s=>s.feeling)]){
    if(stage && chosen.size<6)add([stageLine(stage)]);
  }
  if(!chosen.size)return empty;
  const ordered=[...chosen.keys()].sort((a,b)=>a.e.at-b.e.at||Number(a.self)-Number(b.self));
  const header=prompt.split('\n')[0];
  return {prompt:header+ordered.map(r=>chosen.get(r)).join(''),used:ordered.map(r=>r.e),thread:'course',
    ...(natural?{moment:reply.e}:{})};
}
