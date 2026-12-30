// Keep values atomic when people reword a previous message. A day named
// inside the original content is different from a date for the lookup.
const glyphs='零一二三四五六七八九'
function value(t){
 if(/^\d/u.test(t))return t
 const n=t.replace(/两|俩/gu,'二').replace(/仨/gu,'三')
 if(n.includes('十')){
  const [a,b]=n.split('十')
  return String(10*(a?glyphs.indexOf(a):1)+(b?glyphs.indexOf(b):0))
 }
 const d=glyphs.indexOf(n)
 return d>=0?String(d):n
}
const spaced=t=>String(t??'').normalize('NFKC').toLowerCase()
 .replace(/[\s\u200b]+/gu,'').replace(/今儿(?:个)?/gu,'今天').replace(/昨儿(?:个)?/gu,'昨天').replace(/明儿(?:个)?/gu,'明天')
 .replace(/(?<![0-9:])([01]?\d|2[0-3]):00(?![:\d])/gu,(_,n)=>Number(n)+'点')
 .replace(/俺/gu,'我')
export const spokenForm=t=>spaced(t).replace(/[^\p{L}\p{N}+#.:]/gu,'').replace(/[.:](?!\d)|(?<!\d)[.:]/gu,'')
const quantity=/(?<![零一二两俩仨三四五六七八九十百千万\d.])(?:[零一二两俩仨三四五六七八九]|[一二两三四五六七八九]?十[一二三四五六七八九]?|[零一二两三四五六七八九十百千万]{2,12}|\d+(?:[.:]\d+)*)(?=[个张台件组人页条位段层本只支份米套点分时秒天盒包次瓶把碗卷班块箱度克袋斤元角场号辆公里升杯对双颗首串封副幅间版款束轮趟粒家扇])/gu
const western=/[a-z0-9]+(?:[-_.:][a-z0-9]+)*[+#]*/gu
const units=/⟨([\p{N}零一二两三四五六七八九十百千万.:]+)⟩([\p{Script=Han}])/gu
// Mark all numeric characters in a value in one pass so that 3.5 is
// neither 35 nor 5. Do not drop hyphens in an alphanumeric model code.
export const content=t=>spaced(t)
 .replace(/[⟨⟩]/gu,'')
 .replace(quantity,v=>'⟨'+value(v)+'⟩')
 .replace(/[^\p{L}\p{N}+#⟨⟩_.:\-]/gu,'')
 .replace(/的/gu,'')
const keys=t=>{
 const words=new Set()
 for(const m of t.matchAll(units))words.add(m[0])
 const rest=t.replace(units,' ')
 for(const m of rest.matchAll(western))words.add(m[0])
 return [...words]
}
export const anchors=t=>keys(content(t))
export const hasAnchors=(text,expected)=>{
 if(!expected?.length)return true
 const given=new Set(anchors(text))
 return expected.every(x=>given.has(x))
}
export function sameQuantities(t,q){
 const expected=anchors(q)
 return hasAnchors(t,expected)
}
export function typedLiteral(t,cue){
 if(!cue)return true
 if(!content(t).includes(content(cue)))return false
 return sameQuantities(t,cue)
}
