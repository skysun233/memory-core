import {tmpdir as qaTemporaryRoot} from 'node:os'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {openHost,save} from './harness.mjs'

// 只复制程序源码。模拟器复用全新空副本，不载入原插件配置、词典或存档。
async function freshPlugin(){
  const dir=fs.mkdtempSync(path.join(process.env.QA_SCRATCH||qaTemporaryRoot(),'phrase-'))
  for(const sub of ['src','src/bridge']){
    fs.mkdirSync(path.join(dir,sub))
    for(const f of fs.readdirSync('./'+sub,{withFileTypes:true})){
      if(!f.isFile()||!/^(?!(?:local-|spoken-))[a-z-]+\.m?js$/u.test(f.name))continue
      fs.copyFileSync(path.join('.',sub,f.name),path.join(dir,sub,f.name))
    }
  }
  fs.copyFileSync('./index.js',dir+'/index.js')
  save(dir+'/package.json',{type:'module'})
  save(dir+'/skill.json',{settings:{episodeRecall:true,groupReplyReview:true}})
  return openHost(dir,{origin:dir,reuse:true,domain:'mock'})
}

const ask='订三盒彩笔够吗？', say='我订三盒彩笔。'
const q='我问订三盒彩笔那次，你怎么回的？'
const old='建议选海蓝色。', newer='建议选浅紫色。'
const project='我问青藤项目用纸那次，你怎么回的？'
const first='我第一次问“彩笔”时你怎么回的？'
const cases=[
  ['准确',ask,q,old],
  ['数词等价','订3盒彩笔够吗？',q,old],
  ['数量不符','订十三盒彩笔够吗？',q],
  ['数字不同','订五盒彩笔够吗？',q],
  ['小数点','木板长3.5米够吗？','我问木板长35米那次，你怎么回的？'],
  ['动作相反','我没订三盒彩笔。','我说订三盒彩笔那次，你怎么回的？'],
  ['仅陈述',say,q],
  ['陈述对照',say,'我说订三盒彩笔那次，你怎么回的？',old],
  ['有问词的陈述','我知道订三盒彩笔要多少钱。',q],
  ['他人发言',ask,q,null,{other:true}],
  ['同群异人',ask,q,null,{other:true,base:'订五盒彩笔够吗？'}],
  ['署名转述','小岚问我订三盒彩笔够吗，我没回答。',q],
  ['引号转述','小岚说“订三盒彩笔够吗？”',q],
  ['同项目','青藤项目用纸够吗？',project,old],
  ['异项目','暮光项目用纸够吗？',project],
  ['后缀重叠','新青藤项目用纸够吗？',project],
  ['不同项目编号','A12项目用纸够吗？','我问A2项目用纸那次，你怎么回的？'],
  ['同日',ask,'我今天问订三盒彩笔那次，你怎么回的？',old],
  ['跨日',ask,'我昨天问订三盒彩笔那次，你怎么回的？'],
  ['话内时间','明天订三盒彩笔够吗？','我问明天订三盒彩笔那次，你怎么回的？',old],
  ['刚才超窗',ask,'我刚才问订三盒彩笔那次，你怎么回的？',null,{age:3600000}],
  ['方才超窗',ask,'方才我问订三盒彩笔那次，你怎么回的？',null,{age:3600000}],
  ['未送达',ask,q,null,{gap:true}],
  ['新答缺回执',ask,q,null,{base:'订五盒彩笔够吗？',gap:true}],
  ['未回复',ask,q,null,{base:'订五盒彩笔够吗？',silent:true}],
  ['先陈述再问',ask,first,newer,{base:say}],
  ['只有陈述',say,first],
  ['序号数字','订十三盒彩笔够吗？','我第一次问三盒彩笔时你怎么回的？'],
  ['首次问无回执',ask,first,null,{base:say,gap:true}],
  ['首次问无回执无引号',ask,'我第一次问订三盒彩笔时你怎么回的？',null,{base:say,gap:true}],
  ['最早一问',ask,'我最早问订三盒彩笔那次，你怎么回的？',null,{base:say,gap:true}],
  ['近似旧答',ask,'我最早问买三盒彩笔那次，你怎么回的？',null,{base:'买五盒彩笔够吗？',gap:true}],
  ['仅增加引号',ask,'我第一次问“订三盒彩笔”时你怎么回的？',null,{base:say,gap:true}],
  ['仅补回执',ask,'我第一次问订三盒彩笔时你怎么回的？',newer,{base:say}],
  ['引号且有回执',ask,'我第一次问“订三盒彩笔”时你怎么回的？',newer,{base:say}],
  ['去掉首次',ask,'我问订三盒彩笔时你怎么回的？',null,{base:say,gap:true}],
  ['旧问异数新问缺回执',ask,'我第一次问订三盒彩笔时你怎么回的？',null,{base:'订十三盒彩笔够吗？',gap:true}],
  ['旧问异数新问有回执',ask,'我第一次问订三盒彩笔时你怎么回的？',newer,{base:'订十三盒彩笔够吗？'}],
  ['前缀编号','XA2项目用纸够吗？','我问A2项目用纸那次，你怎么回的？'],
  ['方才对照',ask,'刚才我问订三盒彩笔那次，你怎么回的？',null,{age:3600000}],
  ['他人向我发问','小岚问我订三盒彩笔够不够。','我问订三盒彩笔那次，你怎么回的？'],
  ['间接引语','小岚问我订三盒彩笔要多少钱。',q],
  ['小数后半段','取 3.5米绳子够吗？','我问5米绳子那次，你怎么回的？'],
  ['连续编号','这块打印板是A-17吗？','我问打印板是A-7的那次，你怎么回的？'],
  ['负数混淆','我问的是零下十度吗？','我问零上十度那次，你怎么回的？'],
  ['语义改述正例','展会这三组志愿者排班怎么分？','我问三组志愿者怎么排班那次，你怎么答的？',old],
  ['语义改述反例','展会这十二组志愿者排班怎么分？','我问两组志愿者怎么排班那次，你怎么答的？'],
  ['缺少数值','有一次参加唱歌比赛，结果还没出。','我说唱歌比赛我得第几名的那句原话是什么？'],
  ['小数对照','木板长3.5米够吗？','我问木板长3.5米那次，你怎么回的？',old],
  ['只找原话','订十三盒彩笔够吗？','我问订三盒彩笔那句原话是什么？',null,{own:true}],
]

test('虚构群内逐题核对真实提示，差异单列',async t=>{
  const h=await freshPlugin()
  try{
    const failures=[]
    for(const [i,[name,text,query,want=null,o={}]] of cases.entries()){
      const c=h.chat(), now=Date.parse('2026-08-18T15:00:00+08:00')+i*86400000
      const at=now-(o.age||120000)
      const turn=async (body,ts,reply,other=false,gap=false)=>{
        const r=await c.say(body,ts,{atMe:true,...(other?{senderId:'8300123',senderName:'青梨'}:{})})
        if(reply)c.sent(r,reply,ts+5000,gap?{receipt:null}:{})
      }
      if(o.base)await turn(o.base,at-60000,old)
      await turn(text,at,o.silent?null:o.base?newer:old,o.other,o.gap)
      const r=await c.say(query,now,{atMe:true})
      const found=[old,newer].filter(x=>r.prompt.includes(x))
      const diff=want?found.length!==1||found[0]!==want:found.length!==0||r.prompt.includes('当前成员当时说')
      if(diff)failures.push(name)
      if(want&&found.includes(want))assert.ok(r.valid(want))
    }
    assert.deepEqual(failures,[])
  }finally{await h.close()}
})
