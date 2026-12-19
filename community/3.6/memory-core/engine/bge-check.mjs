import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

const modelDigest='fa3e2d5215eaf6652c39bb2ff3e0790a12c81d6a7eaf648c79e71c3dc68cd88f'
const vocabDigest='76b290e6afb176150e93f5ba338ec0a5f458df32d2e3d3a2c16ee077364f8649'
const eosNotice='load: special_eos_id is not in special_eog_ids - the tokenizer config may be incorrect'
const spaceNotice=file=>'Using this model ("'+file+'") to tokenize text and then detokenize it resulted in a different text. There might be an issue with the model or the tokenizer implementation. Using this model may not work as intended'

export async function knownEncoder(file,entry){
  try{
    if(path.basename(file)!=='bge-large-zh-v1.5-q8_0.gguf'||fs.statSync(file).size!==347707712)return false
    const pkg=JSON.parse(fs.readFileSync(path.resolve(path.dirname(entry),'../package.json'),'utf8'))
    if(pkg.name!=='node-llama-cpp'||pkg.version!=='3.22.4')return false
    const digest=createHash('sha256')
    for await(const chunk of fs.createReadStream(file,{highWaterMark:4*1024*1024}))digest.update(chunk)
    return digest.digest('hex')===modelDigest
  }catch{return false}
}

export function encoderLog(file,forward){
  const pending=[],legacy=spaceNotice(file)
  let done=false
  return {
    logger(level,message){
      if(!done&&level==='warn'&&(message===eosNotice||message===legacy)){
        pending.push(message)
        return
      }
      forward(level,message)
    },
    finish(verified=false){
      if(done)return null
      done=true
      const eos=pending.filter(s=>s===eosNotice).length
      const space=pending.length-eos
      const exact=verified===true&&eos<=1&&space<=1
      if(!exact)for(const s of pending)forward('warn',s)
      return {verified:exact,eos,space}
    }
  }
}

export function checkEncoder(model,context,dims){
  const meta=model.fileInfo.metadata.tokenizer.ggml,words=meta.tokens
  const encode=text=>model.tokenize(text,false,'trimLeadingSpace')
  const probe='some test text here',ids=encode(probe)

  const zh=encode('我喜欢吃苹果。')
  const mixed=encode('test. text 中')
  const literal=encode('[CLS]测试[SEP]')
  const frame=[101,...zh,102]
  if(model.vocabularyType!=='wpm'||meta.model!=='bert'||words[0]!=='[PAD]'||words[100]!=='[UNK]'||
     words[101]!=='[CLS]'||words[102]!=='[SEP]'||model.tokens.bos!==101||model.tokens.sep!==102||
     model.tokens.eos!==102||!model.isEogToken(102)||model.isEogToken(101)||
     context.calculateInputLength(frame)!==frame.length||context.calculateInputLength(zh)!==frame.length||
     context.calculateInputLength([101,...Array(509).fill(2769),102])!==511||
     zh.join(',')!=='2769,1599,3614,1391,5741,3362,511'||mixed.join(',')!=='10060,119,10539,704'||
     literal.join(',')!=='138,12847,8118,140,3844,6407,138,9463,140'||
     ids.join(',')!=='13048,10060,10539,10815'||dims!==1024){
    throw new Error('BGE 分词校验失败，拒用无法确认的向量')
  }
  const vocab=createHash('sha256').update(JSON.stringify(words)).digest('hex')
  if(vocab!==vocabDigest)throw new Error('BGE 词表已变，不能与现有索引混用')
  const decoded=model.detokenize(ids,false)
  const expected=decoded===' '+probe&&encode(decoded).join(',')===ids.join(',')

  const han=words.filter(t=>/^▁?\p{Script=Han}$/u.test(t)).map(t=>t.replace(/^▁/u,'')).join('')
  if(!han.includes('中')||!han.includes('文')||han.includes('龘')||encode('龘')[0]!==100)
    throw new Error('BGE 生僻字校验失败')
  return {expected,han,count:words.length}
}
