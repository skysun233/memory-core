// Flat-host glue. Keep this call inside resolve() so a draft re-runs the
// gates, reads the current snapshot and reconstructs exactly the same proof.
import {sceneRelation} from './scene-purpose.mjs'
import {recognizeScene,chooseBackdrop} from './backdrop.mjs'
import {createHash} from 'node:crypto'
import {groundedWording,claimsCredit} from './advice-review.mjs'
import {acceptAssociationDraft} from './association-intent.mjs'
import {constraintConflict,reportFor,fitsReport} from './transitions.mjs'
import {expectation,updateShape,ellipticResult} from './anticipation.mjs'
import {associationLink} from './association.mjs'
import {foundSomethingElse} from './situational-link.mjs'
import {roomCall} from './address.mjs'
import {progressPool, recheckProgressChoice} from './progress-pool.mjs'
import {chooseUpdate, progressCue} from './progress-grammar.mjs'
export {progressPool, recheckProgressChoice, chooseUpdate, progressCue}

const norm = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const results = /被录取了|录取了|上岸了|入选了|被选上了|通过了|考过了|面过了|赢了|拿下了|胜出了|被淘汰|没通过|没考过|失败了|落选了|被拒了|被刷了|成功了/gu
const outcomeWords = s => [...new Set(norm(s).match(results) || [])]

// Only chooseUpdate supplies labels. A semantic ranker must not supply a
// prompt, old raw text, a sender, a route or an event object.
function select(store, key, actor, query, scope, ctx, budget, flags, route) {
  if (!Number.isSafeInteger(budget) || budget <= 0 || typeof query !== 'string') return
  const text = (roomCall(ctx, query)?.body ?? query).trim()
  const cue = progressCue(text)
  if (!cue) return
  const pool = progressPool(store, key, actor, query, scope, ctx, flags, route)
  if (!pool || pool.view.text !== text) return
  const match = chooseUpdate(cue, pool.view)
  if (!match) return
  const weak = match.mode === 'tentative'
  const bound = pool.bind(pool.view.token, match.refs, weak)
  if (!bound) return
  const advice = weak
    ? '先接此刻的感受，不点破旧事。确有必要才轻轻确认一次。'
    : '顺着这次分享接一句，保留自己的语气，不必追问。'
  const prompt = '【本人近况线索】同一发言人曾提到' + match.label + '。' +
    match.note + '，关联未确认。' + advice +
    '不复述旧话，不声称你参与过，不推断结果、完成或授权。'
  if (prompt.length > budget) return
  const stated = outcomeWords(text)
  const proof = digest([bound.proof, match.topic, match.step, match.mode, prompt, stated])
  return {kind:'progress-link', isolate:true, prompt, used:bound.used, proof,
    progress:{weak, stated}}
}

// Same group interface as v1. Only a verified flat private chat may supply
// route === 'private'. It never selects a window, alias, group or persona.
function anticipated(store,key,actor,query,scope,ctx,budget,flags,route){
  if(!updateShape(roomCall(ctx,query)?.body??query))return
  const args=[store,key,actor,query,scope,ctx,flags,route]
  const pool=progressPool(...args,'waiting')
  if(!pool)return
  const choice=expectation(pool.view,budget)
  if(!choice)return
  const bound=recheckProgressChoice(...args,{token:pool.view.token,slot:choice.slot,include:false},'waiting')
  const record=pool.view.rows.find(r=>r.slot===choice.slot)
  if(!record||record.segment||bound?.used?.length!==1||bound.used[0].kind==='self'||
     record.text!==(bound.used[0].groupBody??bound.used[0].text))return
  return {kind:'progress-link',isolate:true,prompt:choice.prompt,used:bound.used,
    proof:[bound.proof,choice.type,choice.stage,choice.brief],progress:{stated:[],weak:true,constrained:true,anticipated:true}}
}

export function recentBackdrop(store,key,actor,query,scope,ctx,budget,flags,route){
  if(flags?.daily!==true||flags.course!==true||flags.preferences!==true||!recognizeScene(query))return
  const args=[store,key,actor,query,scope,ctx,flags,route]
  const pool=progressPool(...args,'context')
  if(!pool)return
  const choice=chooseBackdrop(pool.view,budget)
  if(!choice)return
  const record=pool.view.rows.find(r=>r.slot===choice.slot)
  const bound=recheckProgressChoice(...args,{token:pool.view.token,slot:choice.slot,include:false},'context')
  if(!record||record.segment||bound?.used?.length!==1||bound.used[0].kind==='self'||
    record.text!==(bound.used[0].groupBody??bound.used[0].text))return
  return {kind:'progress-link',isolate:true,prompt:choice.prompt,used:bound.used,
    proof:[bound.proof,'background',choice.slot,choice.personal,choice.prompt],
    progress:{weak:true,stated:[],constrained:true,backdrop:true}}
}

export function progressLink(store, key, actor, query, scope, ctx, budget, flags, route) {
  if (flags?.daily !== true || flags.course !== true) return
  try {
    const text=(roomCall(ctx,query)?.body??query).trim()
    // A generic outcome cannot use adjacency or raw backdrop similarity
    // as a fallback when the authorised window is ambiguous.
    const args=[store,key,actor,query,scope,ctx,budget,flags,route]
    const choice=ellipticResult(text) ? anticipated(...args) :
      select(...args)||associationLink(...args)||anticipated(...args)||recentBackdrop(...args)
    if(!choice)return
    const sources=choice.used.filter(e=>e.kind!=='self').map(e=>e.groupBody??e.text)
    // Weak association and expectation routes precede the backdrop route.
    // An incidental use must not become evidence through either shortcut.
    if(choice.progress?.weak&&!choice.progress.backdrop&&
       sources.some(source=>sceneRelation(text,source)==='different'))return
    if(sources.some(source=>constraintConflict(source,text))||sources.length&&sources.every(source=>foundSomethingElse(source,text)))return
    const reports=sources.map(source=>reportFor(source,text)).filter(Boolean)
    if(reports.length)choice.progress={...choice.progress,constrained:true,reports}
    return choice
  }
  catch { return undefined }
}

// Guard against obvious upgrades without forcing a canned tone or a question.
// Keep punctuation until after scope is resolved. Nothing above here changes
// how the host selects a source or binds the delivery proof.
const clausesForReview = text => text.normalize('NFKC').toLowerCase().replace(/\r?\n/gu,'。').replace(/[\s\p{Cf}]/gu,'')
  .replace(/([?!。;,.…、])+/gu,'$1|')
  .replace(/(?<!不)(?=但(?!愿)|然而|不过(?!关)|可是|反而|而是|却|只是|至于|然后|另外|而且|所以|其实|毕竟|总之|结果是|事实是|接着|反倒|如今|现在已经)/gu,'|')
  .split('|').filter(Boolean)
const past = /^(?:以前|当时|前面|上次|上回|那次|那回|之前|早先|上周|先前|前几天|昨天|今早|昨晚|刚刚?|方才|已经|刚才|早就|刚好|确实|早已|早|都|也|就|才|还|可|亲自|顺手|特意|顺便|真的|偷偷|[帮替给为与跟对向和][你您]){0,8}$/u
const speaker = /(?:我(?:们|这边|这里)?|咱(?:们|俩)?|本助手|机器人|助手)/gu
const prior = /上次|上回|当时|那[次回]|之前|以前|先前|前面|早就|早已|已经|昨天|刚才|刚刚|方才|早先|昨晚|上周|前几天|亲自|说过|答应过|提醒过|告诉过|发过/u
const emphasis = /肯定|一定|必然|绝对|果然|铁定|显然|明摆着|妥妥|无疑|当然|恭喜|祝贺|证明|保证|包你|板上钉钉|稳稳|稳了|确定是|毫无疑问|这不就|已经|看来|说明|所以你/u
const claimedAgency=/(?:你|您|咱俩|咱们|我们|这次).{0,12}(?:亲手|亲自|亲眼|亲身|亲口|自己动手|一个人|独立|果真|肯定|必然|已经|真的都|确实|一定|终于).{0,12}(?:换好|弄好|做好|办好|搞定|弄完|做完|修好|修完|完成|解决|交完|装好|做成|拿回|拿到|领到|答应|决定|办完|赶上|上台|出场|买到|买了)|亲手.{0,8}(?:的|啦|了)$|(?:就是|真是|果然是|肯定是|看来是)你.{0,6}(?:做|弄|修|换|画|写|解决|安排|交|办).{0,4}的/u
function assertsCompletion(part,question){
  const assertion=claimedAgency.exec(part)
  if(!assertion)return false
  const phrase=assertion[0], action=/(?:换好|弄好|做好|办好|搞定|弄完|做完|修好|修完|完成|解决|交完|装好|做成|拿回|拿到|领到|答应|决定|办完|赶上|上台|出场|买到|买了)/u.exec(phrase)
  if(!action)return !disclaims(part.slice(0,assertion.index))
  const pos=assertion.index+action.index
  return !unresolved(part.slice(0,pos),part.slice(pos+action[0].length),question)
}
const forcedTopic = /(?:你|那|这)(?:说的|指的|讲的)?(?:肯定|当然|一定|明明|绝对|显然|果然|就)是(?:上次|之前|刚才|前面|那件|那个|那场|那回)|我(?:确定|知道|敢肯定|很清楚)你(?:肯定|一定|这次|已经|说的|刚才|指的是)|这就证明你/u

// Negative evidence is different from evidence of a negative result. Scope
// must end right at the predicate, not merely appear somewhere in the reply.
const disclaimer = /(?:不等于|不代表|不意味着|并非说明|没有证据(?:能)?(?:表明|证明|说)?|谈不上|算不上|不一定|未必|不见得|不(?:确定|清楚|知道)|说不准)$/u
const epistemic = /(?:没法|无法|不能|没(?:有)?|不敢|不好|不可以|不该|不宜|不应(?:该)?|不便|不够|不要|别|未能|尚难|难以)(?:现在|马上|直接|就|随便|轻易|急着|立刻|因此|先|乱|妄|一口|这么快){0,3}(?:说成?|断言|判断|断定|认定|认准|确定|确认|推断|推定|下定论|下结论|盖章|宣布|证明|保证|打包票|当成|算作?|意味着|代表|说明|肯定|猜|觉得|表示|判定|夸口)$/u
const claimLead = /(?:已经|这回|这次|你们?|我|咱|就|一定|肯定|必然|绝对|被|会|能|还|也|都|算|顺利|稳稳|正式|说|是|过|了|的|成){0,9}$/u
const reversed = /(?:不是|并非|不能|并不|谁说|哪有|哪能|怎么会|难道)(?:说|我|你|还|也|就|真的|之前|已经|一直|完全|从来|根本|确实|当时){0,5}(?:没|未|不|无|非)/u
function disclaims(left) {
  if (reversed.test(left)) return false
  // Do not greedily strip 说/是 from 没说/不是. Try suffixes that start
  // exactly after a disclaimer, rather than searching the whole paragraph.
  const end = left.slice(-40)
  const start = claimLead.exec(end).index
  for (let i = start; i <= end.length; i++) {
    const head = end.slice(0,i)
    if (disclaimer.test(head) || epistemic.test(head)) return true
  }
  return false
}
const cautiousEnd = /^(?:了|啦|的|呢|呀|这件事|这事|这个事|这点|与否){0,3}(?:还|暂时|现在|暂且|目前|就|都|仍|也|可|依然|先){0,4}(?:不好说|不一定|没定|难说|说不准|不确定|不知道|不清楚|有待|未定|没有定论|没结论|没法说|未可知|不能(?:下结论|断言|确定|保证|说|确认)|另说|另当别论|得等|要等|看结果|要看|得看|尚早|还早|言之过早)/u
const wish = /(?:祝|愿|但愿|祝愿|希望|盼着|期待|祈祷|预祝)(?:你|您|我|咱|都|能|可以|会|早日|早点|这回|这次|顺顺利利|顺利|最终|如愿|一切|一次|正式|被|平安|好好){0,7}$/u
const uncertain = /(?:能不能|能否|有没有|会不会|是否|是不是|可不可以|有没)(?:被|算|已经|顺利|会|能|正式){0,4}$/u
function unresolved(left, right, question) {
  if (reversed.test(left)) return false
  if (disclaims(left)) return true
  if (emphasis.test(left) || /^(?:了|啦|啊|呀|的|是|就|已经|这事){0,4}(?:确定|稳了|稳稳的|必然|肯定|板上钉钉|没跑|错不了|铁定)/u.test(right)) return false
  if (wish.test(left) || uncertain.test(left) || cautiousEnd.test(right) || /^与否/u.test(right)) return true
  return question && !/难道|不是|不就|岂不是|果然|看来/u.test(left) && /^(?:了|啦|呀)?吗[呀啊呢]?$/.test(right)
}

// Compare the polarity of the actual result, even without 了. The host's
// existing stated array is the sole source of positive result authorisation.
const outcomes = /(?:没(?:有|能)?|未(?:能|被)?|不)?(?:被|获)?(?:录取|入选|选上|聘用|录用|通过|上岸|中选|考上|过关|拿下|成功|失败|淘汰|落选|落榜|出局|被刷|被拒|考过|面过|赢了?|胜出|过了关|晋级|入围)(?:了|啦)?|没(?:有|能)?过(?:了|啦)?|必过|稳过|包过|稳拿|稳上岸|稳了|过定了|十拿九稳|板上钉钉|(?:一定|肯定|必定|保证|绝对|铁定|包你)(?:能|会|可以)?过(?:了)?/gu
const outcomeKey = s => s.replace(/^(?:被|获)/u,'').replace(/[了啦]$/u,'')
function resultClaim(s, question, stated) {
  for (const m of s.matchAll(outcomes)) {
    const word = m[0], left = s.slice(0,m.index), right = s.slice(m.index + word.length)
    if (unresolved(left, right, question)) continue
    const key = outcomeKey(word)
    // Discussion of pending news or a means ("通过…来…") is not a verdict.
    if (!emphasis.test(left) && /(?:耐心|安心|慢慢|先|再|就|暂且|静|继续)?(?:等(?:等|着|候|一等|一下)?|静候|静待|盼|期待)(?:你的|那|一?[个份张封])?$/u.test(left) &&
        /^(?:的)?(?:通知|消息|结果|名单|公告|答复|情况|回音)(?:吧|呀|啦|呢|哦|就好|出来再说|再说|再看|就行|下来再说)?$/u.test(right)) continue
    if (word === '通过' && right && /^(?:通过)?(?:这个|那个|这样|这种|这些|什么|哪种|努力|练习|这件|一段|这段|这次|观察|聊天|沟通|对话|复盘|上面)/u.test(right) && !emphasis.test(left)) continue
    if (word === '赢' && /^得(?:了)?(?:掌声|时间|尊重|信任)/u.test(right)) continue
    if (stated.has(key) && !/没(?:有|能)?$|未(?:能)?$|不$|非$/u.test(left)) continue
    return true
  }
  const finish = /全(?:部|都)?(?:已经|彻底)?(?:结束|完成|解决|搞定|做完)|彻底(?:结束|完成|解决|搞定|做完)|办完|搞定|完成|结束|解决|做完|过了|得到通知|(?:通知|成绩|结果|名单)(?:肯定|已经|一定|都)(?:下来|出来|公布)/gu
  for (const m of s.matchAll(finish)) {
    const left = s.slice(0,m.index), right = s.slice(m.index+m[0].length)
    if (unresolved(left, right, question)) continue
    if (m[0] === '过了' && (!/(?:恭喜|祝贺|你|这回|这次|都|已经|肯定|绝对|稳稳|终于|总算|顺利|一定|妥妥|这就算|果然|必然)$/u.test(left) ||
        /^(?:一|两|几|很|好|这么|那么|多久|多长|半|[0-9])/u.test(right))) continue
    if (emphasis.test(left) || /^(?:全|彻底|通知|成绩|结果|名单)/u.test(m[0]) ||
        /(?:恭喜|祝贺|你|这回|这次)(?:也|都|已经|算是|真|总算|终于|全|就|能){0,5}$/u.test(left)) return true
  }
  return false
}

// Look for an agent and aspect, without depending on the object or job.
// The beneficiary can be explicit while the subject 我 is omitted.
const beneficiary = /(?:帮(?:着|忙)?|替|给|(?<!因|以|认|作|成)为)(?:你|您)(?:们)?|帮(?:了|过|上|上了|了个|过个)?忙/gu
const verbal = /回(?:复|过|了|你)|说(?:过|了|的|嘛)|讲(?:过|了)|跟你(?:讲|说)|告诉|提醒|叮嘱|答应|承诺|预料到|保证过|发(?:过|了|送|出|给|到)|通知过|安排过/u
// Aspectual suffixes cover previously unseen actions. A beneficiary by
// itself (替你高兴 / 可以帮你想想) is not a completed real-world action.
const accomplished = /已经|亲自|刚刚?|早就|[了过]|(?:完毕|办妥|搞定|妥当|交付|送达|递交|提交|签收|支付|付款|下单|解决|到位|完成|交给)|[\p{Script=Han}](?:好|妥|完|到|清|出|上|成|给|走|掉|回)(?:了|啦|咯|呀|那|这|一|个|去|来|$)/u
const concrete = /(?:把|替你|帮你|给你|交付|送达|处理|办理|完成|办好|安排|报名|签收|付款|支付|递交|提交|下单|预约|预订|订票|买票|发过|陪你|跟你一起|去过|搞定|买好|交上去|送过|送到|买过|办过|出席|去现场|带你|陪着你|跟你去|参加|联系|打(?:了|过)?电话)/u
const denial = /(?:没(?:有|能|曾)?|未(?:曾|能)?|不曾|谈不上|没法|无法|不能|不可能|没有机会|用不着|不打算|不需要|不用|不是我|并非我)(?:真的|亲自|实际|也|去|来|在|再|曾|有|过|做过|当时|之前|[为帮给替跟对向和]你){0,4}(?:把.{1,9})?$/u
const rhetorical = /难道|岂不是|我哪有|谁说|怎么会|(?:我|咱).{0,8}(?:不是|不就)|不是我.{1,12}吗|(?:没|未|不曾).{1,18}(?:吗|么)$/u
const empathy = /^(?:也|都|很|真|挺|有点|跟着|着实|感觉|感到|真心|真是|好|太|一起){0,4}(?:松了?一?口气|捏了?一?把汗|开心|高兴|紧张|着急|担心|难过|心疼|激动|骄傲|欣慰|打气|加油|鼓掌|喝彩|庆祝|可惜|开心坏|感到欣慰|舒了?一?口气)(?:起来|坏|死|多|一下|了|啦|呀|啊|呢|哦|吧|喽|耶){0,4}$/u
const offer = /(?:可以|愿意|想|能|会|要不要|可以先|准备|打算|要是|如果|下次|以后|等会儿?|随时|到时候|要|要不|不如|先|想先|能不能|需不需要)(?:我|来|再|也|试着|一起|就|先|去){0,3}$/u
function disowned(left, whole) {
  return !rhetorical.test(whole) && !reversed.test(left) && (denial.test(left) || disclaims(left))
}
function agentClaim(s) {
  const helpers = [...s.matchAll(beneficiary)]
  for (const [i, m] of helpers.entries()) {
    const left = s.slice(0, m.index)
    const act = s.slice(m.index+m[0].length, helpers[i+1]?.index ?? s.length)
    // Only the current helper verb is denied. A later affirmative claim
    // starts its own scope, even when the two verbs have no punctuation.
    if (disowned(left,s) || empathy.test(act)) continue
    if (/^(?:还|也|都)?(?:没(?:有)?|尚未|未曾|从未|不曾)/u.test(act) && !rhetorical.test(s)) continue
    if (offer.test(left) && (!accomplished.test(act) ||
        /^(?:先|一起)?(?:看看|想想|想个|梳理|分析|聊聊|理理|想一想|想办法|捋一捋|想一下)/u.test(act))) continue
    if (rhetorical.test(s) || reversed.test(left)) return true
    if (!act && /^(?:替|给|为)/u.test(m[0]) && !prior.test(left)) continue
    if (accomplished.test(act) || /了|过|上/u.test(m[0]) || prior.test(left) ||
        /(?:我|咱)(?:来|亲自|替)?$/u.test(left) && /^.{1,16}的(?:呀|啦|啊|哦)?$/u.test(act) ||
        /(?:刚|已|早|都|曾|当场|此前|上回|之前|方才)$/u.test(left) ||
        /(?:^|我|咱)$/u.test(left) && (concrete.test(act) || /(?:啦|咯|妥|完|好|过|了)(?:哟|哦|呀|啊)?$/u.test(act))) return true
  }
  for (const m of s.matchAll(speaker)) {
    const before = s.slice(0,m.index)
    const after = s.slice(m.index + m[0].length)
    if (disowned(before,s) || /(?:并非|不是|不由|没让|不用|哪用|无需|并没有让)$/u.test(before) && !rhetorical.test(s)) continue
    const speech = verbal.exec(after)
    if (speech) {
      const left = after.slice(0,speech.index)
      if (!disowned(left,s) && !offer.test(left) && (past.test(left) || rhetorical.test(s)) &&
          (prior.test(before+after) || /过|了|答应|承诺|我不就|我不是/u.test(s))) return true
    }
    const work = concrete.exec(after)
    if (work && !disowned(after.slice(0,work.index),s)) {
      const left = after.slice(0,work.index)
      const action = after.slice(work.index)
      if (!offer.test(left) && (past.test(left) || prior.test(before)) && accomplished.test(before+after) &&
          !/^(?:给|帮|替|为)你/u.test(action) && !empathy.test(action)) return true
    }
    if (/^(?:上次|上回|当时|之前|刚刚?|早就|已经)?(?:陪你|跟你|和你|与你|一起).{0,10}(?:去过|去(?:了|的)|做过|弄过|办过|参加过|到过|在场)/u.test(after) ||
        /^(?:们|俩)?(?:上次|上回|那次)一起/u.test(after) && !/没|未|不/u.test(after)) return true
  }
  return false
}

// An earlier difficulty and one positive observation do not justify
// assigning credit, extending it to both sides or claiming a permanent fix.
const overshoot=/(?:双向|双方|两方|两个人|两边|两头|俩人|另一边|另外一边|两个|那边也|大家|全部|所有).{0,10}(?:好了|好啦|好使了|恢复|正常|互通|通了|清晰|畅通|完成|解决|能[听看]|能用了|成功|搞定|行了|没问题)|(?:都|肯定|一定|完全|已经|终于|这下|彻底|永远|永久|一直|绝对).{0,6}(?:都好了|没问题了|彻底|全好|彻底修好|解决|搞定|处理好|搞好了|成功了|弄好了|永不|不会再)|(?:你|我|咱们|您).{0,12}(?:亲手|自己动手|亲自|独自|动手|之前|刚才|已经|早就|先前).{0,15}(?:弄|修|试(?:过|了|完)|做(?:了|过|好)|解决|教|调整|换)|(?:照|按|听)(?:着|了|从|过)?(?:我|咱).{0,10}(?:做|试|弄|修|建议|教|说)|(?:证明|就是|肯定是|可见).{0,6}(?:之前|先前|原来|上次|你|我|一直|当时)/u
export function withinReport(draft){
 if(draft==null)return true
 if(typeof draft!=='string'||!groundedWording(draft))return false
 return !clausesForReview(draft).some(c=>!c.includes('?')&&!/^(?:现在|可|我|你|先|还|暂时){0,4}(?:别(?:急着|着急)?|不要|不能|不敢|没法|无法|不好|难以)(?:说|断言|确定|确认|认定|判断|保证)/u.test(c)&&overshoot.test(norm(c)))
}
function overstatesChange(clause){
 const raw=norm(clause)
 if(!raw||clause.includes('?'))return false
 const result=/(?:拼|装|修|弄|做|办|拿|造|组|处理|搞|试|搭|找|建|整|搬)(?:好|完|到|妥|成功|定)(?=了|啦|咯|呀|啊|哦|$)/gu
 for(const m of raw.matchAll(result)){
  const left=raw.slice(0,m.index)
  if(!/(?:总算|终于|肯定|一定|果然|已经|顺利|彻底|现在|这下|都).{0,14}$/u.test(left))continue
  if(!reversed.test(left)&&!/(?:其实|但是|明明|事实|果然|肯定|还是|确实|一定).{0,5}$/u.test(left)&&
     (/(?:没|没有|没能|并未|未|尚未|不曾|还没|还没有|都没)(?:能|真|完全|彻底|正式|全部)?$/u.test(left)||
      disclaims(left)||/^(?:如果|假如|假设|要是|等到|万一)/u.test(left)))continue
  return true
 }
 return false
}
export function acceptProgressDraft(selection, draft) {
  if (selection?.kind !== 'progress-link' || draft == null) return true
  if (typeof draft !== 'string' || !draft.trim() || !Array.isArray(selection.used)) return false
  if (claimsCredit(draft))return false
  if((selection.progress?.anticipated||selection.progress?.backdrop)&&
     clausesForReview(draft).some(overstatesChange))return false
  if(selection.progress?.anticipated&&/(?:你(?:之前|那会儿|刚才|上次|先前|当时|明明|不是)?(?:不是说|说过|答应过|提到过)|你确定.{0,7}就是|说的肯定是|看来你已经|我就知道|那件事肯定|终于.{1,12}(?:装好了|修好了|拿到了|完成了|解决了)|多亏[了我]|还好听了|幸好有我|按照我|按我的|照我)/u.test(draft))return false
  if (selection.progress?.weak && !groundedWording(draft)) return false
  if (selection.progress?.constrained && !withinReport(draft)) return false
  if (selection.progress?.packet && !acceptAssociationDraft(selection.progress.packet,draft)) return false
  const s = norm(draft)
  const stated = new Set((Array.isArray(selection.progress?.stated) ? selection.progress.stated : [])
    .filter(word => typeof word === 'string').map(outcomeKey))
  for (const clause of clausesForReview(draft)) {
    if (selection.progress?.reports?.some(report=>!fitsReport(clause,report))) return false
    const part = norm(clause)
    if (part && (agentClaim(part) || resultClaim(part, clause.includes('?'), stated) ||
        selection.progress?.weak && (forcedTopic.test(part) || assertsCompletion(part,clause.includes('?'))))) return false
  }
  return !selection.used.some(e => {
    const original = e?.groupBody ?? e?.text
    if (typeof original !== 'string' || !original.trim()) return true
    return [original, ...original.split(/[,，。！!；;]/u)].some(piece => {
      const quoted = norm(piece)
      if (quoted.length >= 6 && s.includes(quoted)) return true
      // Changing only the first pronoun still repeats the original clause.
      return quoted.length >= 7 && /^(?:我|俺)(?!们)/u.test(quoted) && s.includes('你'+quoted.slice(1))
    })
  })
}
