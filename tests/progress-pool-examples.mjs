// Offline development contract only. The caller supplies the two staged module
// namespaces. All data below is freshly invented and kept in local arrays.
// Calling this helper is optional. Nothing runs on import.
export const poolMutations = ['next-turn','edit-live','edit-store','withdraw','hidden','drop','slot-slide',
  'correction','gap-text','gap-missing','duplicate','join-reply','newer','switch-off','renamed-room','new-session']

export function inspectProgressContract(progress, preferences, mode, mutation) {
  if (!['group','private'].includes(mode) || !poolMutations.includes(mutation)) throw Error('Unknown example')
  const now = Date.now()-1000, author = '7500601', other = '7500602'
  const key = mode === 'private' ? 'private:'+author : 'group:7500603'
  const who = mode === 'private' ? 'private' : 'open'
  const row = (id,text,senderId=author) => ({id,mid:'story-'+id,text,senderId,senderName:'虚构发言人',
    ts:now-(6-id)*60000,chatKey:key})
  const first = row(1,'我在收拾一箱彩纸')
  const source = row(2,'我在调一台旧收音机')
  const foreign = row(3,'我在折一只小兔子',other)
  const bot = {...row(4,'我还要练习插花','self'),self:true}
  const noise = row(5,'哈哈，谢谢你')
  const current = row(6,'这回有声音了')
  const history = [first,source,foreign,bot,noise,current]
  const persist = r => ({id:'event-'+r.id,kind:'statement',text:r.text,at:r.ts,speakerId:r.senderId,
    tags:[],sourceId:'in:'+r.senderId+':'+r.mid,episodeSource:true,
    ...(mode === 'group' ? {sourceOrder:r.id} : {})})
  const events = [first,source,foreign,noise,current].map(persist)
  const witness = events[1]
  const store = {
    db:{chats:{[key]:{events}}},
    eventBySource:(k,id) => k===key ? events.find(e => e.sourceId===id) : undefined,
    privateOffset:()=>0
  }
  const ctx = {chatKey:key,sessionId:'example-A',triggerEntries:[current],assistantNames:['助手'],
    store:{recent:k => k===key ? history : []}}
  const flags = {daily:true,course:true}
  const scope = preferences.policy(store,key,author)
  const args = () => [store,key,current,current.text,scope,ctx,flags,who]
  const pool = progress.progressPool(...args())
  const faults = []
  if (!pool) return {mode,mutation,faults:['no-pool']}
  const v = pool.view
  if (!Object.isFrozen(v) || !Object.isFrozen(v.rows) || v.rows.some(r => !Object.isFrozen(r)))
    faults.push('mutable-view')
  if (v.rows.length !== 2 || v.rows[0].text !== source.text || v.rows[1].text !== first.text)
    faults.push('wrong-candidate-set')
  if ([foreign.text,bot.text,noise.text,key,author,source.mid,witness.id,ctx.sessionId].some(x =>
      JSON.stringify({...v,token:undefined}).includes(x))) faults.push('extraneous-data')
  const pick = {token:v.token,slot:0}
  const check = choice => progress.recheckProgressChoice(...args(),choice)
  const good = check(pick)
  if (good?.used?.length !== 1 || good.used[0] !== witness || !good.proof) faults.push('valid-choice')
  if (check({...pick,token:'different'}) || check({...pick,slot:12}) || check({...pick,slot:'0'}) ||
      check({...pick,slot:-1}) || pool.bind(v.token,[0,0])) faults.push('unbound-choice')
  switch (mutation) {
    case 'next-turn': current.mid = 'changed-trigger'; break
    case 'edit-live': source.text = '原来是收纳盒'; break
    case 'edit-store': witness.text = '原来是收纳盒'; break
    case 'withdraw': source.recalled = true; break
    case 'hidden': scope.visible = e => e !== witness; break
    case 'drop': history.splice(history.indexOf(source),1); break
    case 'slot-slide':
      history.splice(history.indexOf(source),1)
      events.splice(events.indexOf(witness),1)
      break
    case 'correction': noise.text = '说错了，改天再做'; events[3].text = noise.text; break
    case 'gap-text': noise.text = '收到啦'; events[3].text = noise.text; break
    case 'gap-missing': history.splice(history.indexOf(noise),1); break
    case 'duplicate': history.push({...source}); break
    case 'join-reply': source.replyMessageId = foreign.mid; break
    case 'newer': history.push(row(7,'还是算了')); break
    case 'switch-off': flags.daily = false; break
    case 'renamed-room': ctx.chatKey = mode+':7500699'; break
    case 'new-session': ctx.sessionId = 'example-B'; break
  }
  if (check(pick)) faults.push('stale-choice')
  return {mode,mutation,faults}
}
