// Reusing a pair of salient nouns says little about their relationship.
// Test the words outside them for a second cue, keeping offsets local to
// this decision. These signatures are never persisted, quoted or embedded.
import {compact} from './progress-safety.mjs'
const han=/\p{Script=Han}/u
const useful=c=>c&&han.test(c)&&!noise.has(c)
const noise=new Set('我俺他你她它的了啦呀啊哦嘛呢吧唉着过得是也又才真还就都没并和与在把比被一二俩两些只那里这到外上对给顺便后来前天今昨明次时之吗好想打算准备终于现刚有再总正用拿试从下边附近新旧大小需要会已经让可以个张片颗几块袋种条点事面第特别自己看听感觉发很多接干什么怎哪够不差如果本回所原结倒应该能完成候去做')
const ref=/^(?:这招|这法子|这办法|照着|按那个|果然好使|还真管用)/u
const generic=new Set(['一个','刚才','已经','我刚','刚刚','这次','现在','前面','旁边','今天','自己','时候','一下','打算','准备','里面','之前','后来','那个','刚好','完全','半天','终于','原来','还是','感觉','发现','刚才','那种','起来','出来','之后','结果','手里','好像'])
// Longest spans that occur in both. Overlapping spans represent the same
// material. A shared object broken up by a tokenizer counts once.
function anchors(a,b,names){
 const fragments=[]
 for(const term of new Set(names)){
  const word=term.replace(/^[我你他她它的和在把就那这对跟]+|[的了和着就也都啊呀]+$/gu,'')
  if(word.length<2||generic.has(word)||![...word].some(useful))continue
  const x=a.indexOf(word),y=b.indexOf(word)
  if(x<0||y<0)continue
  fragments.push({x,y,length:word.length,word})
 }
 const out=[]
 for(const item of fragments.sort((x,y)=>y.length-x.length||x.x-y.x)){
  if(out.some(t=>['x','y'].some(k=>item[k]<t[k]+t.length&&t[k]<item[k]+item.length)))continue
  out.push(item)
 }
 return out.sort((x,y)=>x.x-y.x)
}
function separated(parts,role){
 const order=[...parts].sort((a,b)=>a[role]-b[role])
 return order.some((t,i)=>i&&t[role]>order[i-1][role]+order[i-1].length)
}
function remainder(text,parts,key){
 const masked=text.split('')
 for(const t of parts)for(let i=0;i<t.length;i++)masked[t[key]+i]='·'
 return masked.join('')
}
const linkVerb=/[收拆分换做修抹印装改放贴磨洗晒画捡拼配买摆藏盖试学剪折缝挑拿带包卷捏玩穿练写织捧打吹系种播挂拍清趴套搬擦压挪晾养摘剩转搭盛吃捞开拧切煮刻烧煎翻蒸骑刷跑读倒戴查敲取扫冲晃弹接绣拉坐涂提推插绑叠找浇寄订]/gu
const completion=/^.{0,1}(?:了|过|完|上|住|掉|起来|成|到|下|一下|出来|好|得|的|进|回|起|出去|开|着|一|在|[·])/u
const operation=s=>{
 const result=new Set()
 for(const m of s.matchAll(linkVerb)){
  const before=s.slice(0,m.index),after=s.slice(m.index+1),c=m[0]
  if(/(?:我|刚|再|要|在|用|试着|先|忙着|准备|打算|想|亲自|才|都|还|刚才|又|已经|顺手|一起|去|来|正|一直|试|好不容易|·|得|就)$/u.test(before)||completion.test(after))result.add(c)
 }
 return result
}
function outcomeObject(text,parts,key,verbs){
 if(!verbs.length)return
 const marker=/(?:照着|参照|模仿|按照|比着|参考|以|学着|仿照)/u.exec(text)
 if(!marker)return
 const first=[...parts].sort((x,y)=>x[key]-y[key]).find(p=>p[key]>=marker.index+marker[0].length)
 if(!first)return
 const next=text.slice(first[key]+first.length)
 return verbs.some(v=>next.includes(v))?first.word:undefined
}
export function associationSupport(raw,now,shared){
 const old=compact(raw),q=compact(now)
 const pair=anchors(old,q,shared.names)
 const sparse=shared.roots.size>=3&&pair.length<2&&shared.n<3
 const mixed=sparse||pair.length>1&&(separated(pair,'x')||separated(pair,'y'))
 if(!mixed)return {mixed:false,extra:false}
 const a=remainder(old,pair,'x'),b=remainder(q,pair,'y')
 const av=operation(a),bv=operation(b)
 const same=[...av].filter(c=>bv.has(c))
 const before=outcomeObject(old,pair,'x',same),after=outcomeObject(q,pair,'y',same)
 const reversed=!!before&&!!after&&before!==after
 const extension=[...a.matchAll(/[\p{Script=Han}]{2,}/gu)].some(m=>{
   for(let i=1;i<m[0].length;i++){
    const w=m[0].slice(i-1,i+1)
    if(!generic.has(w)&&[...w].every(useful)&&b.includes(w))return true
   }
   return false
 })
 // A common action and a common role give independent support even when
 // syntax changes. A reminder or an explicit reference may do so as well.
 // A repeated operation can itself be a shared word, as in an
 // action followed by a result complement. It must not get erased just
 // because the segmenter recognized it in both descriptions.
 const process=pair.some(t=>{
    const k=t.word
    if(!/^[\p{Script=Han}]{2,4}$/u.test(k))return false
    const prev=old[t.x-1]||'',later=q[t.y-1]||''
    const endOld=old[t.x+t.length]||'',endNow=q[t.y+t.length]||''
    const verbal=s=>/^[过了完掉着进成好到开走上起下回出]/u.test(s)
    return verbal(endOld)&&verbal(endNow)||/^.[进到成上开去下出回过住好掉着]$/u.test(k)&&
      (!!prev&&!!later&&/[把又才刚就了给在正]|我/u.test(old.slice(0,t.x)+q.slice(0,t.y)))
 })
 const state=[...shared.roots].some(c=>{
    if(!useful(c)||pair.some(t=>t.word.includes(c)))return false
    const i=old.lastIndexOf(c),j=q.lastIndexOf(c)
    return i>0&&j>0&&/(?:老|总|会|还|是|容易|经常|有点|一直|又|不|没|很|太|常常|总要)$/u.test(old.slice(0,i))&&
      /(?:没|没有|不|不再|没再|不会|没那么|终于|再也不|还是|依然|就)$/u.test(q.slice(0,j))
 })
 const distributed=pair.length>=3||pair.some(t=>t.length>=4&&[...t.word].every(useful))&&pair.length>1&&
   pair.filter(t=>t.length>=3).length>=2
 const extra=!!same.length||extension||ref.test(q)||process||state||distributed
 return {mixed,extra,reversed}
}
