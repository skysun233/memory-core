import test from 'node:test'
import assert from 'node:assert/strict'
import {selectionCases,reviewCases} from './division-cases.mjs'
import {selectDuties,recheckDutyClaims} from '../src/bridge/division-evidence.mjs'
function phrase(v,p){
 if(!p)return ''
 const text=v.rows[p.slot]?.text
 assert.ok(text&&p.start>=0&&p.start<p.end&&p.end<=text.length)
 return text.slice(p.start,p.end)
}
for(const {id,view,query,expect}of selectionCases)test('directed commitments '+id,()=>{
 const issued=selectDuties(view,query)
 assert.equal(issued?.status??'invalid',expect.status)
 for(const item of issued?.hits||[]){
  assert.ok(phrase(view,item.source))
  assert.equal(view.rows[item.source.slot].by,item.source.by)
  assert.ok(phrase(view,item.object))
  if(item.via)assert.ok(phrase(view,item.via))
 }
 if(expect.status!=='one')return
 assert.equal(issued.hits.length,1)
 const [h]=issued.hits
 assert.deepEqual({status:issued.status,actor:h.actor,by:h.source.by,slot:h.source.slot,object:phrase(view,h.object),verb:phrase(view,h.verb),via:h.via?.slot??null},expect)
})
for(const {id,view,fresh,query,claims,expect}of reviewCases)test('review commitment '+id,()=>{
 const issued=selectDuties(view,query)
 assert.equal(recheckDutyClaims(fresh,issued,claims),expect)
})
