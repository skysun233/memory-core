import assert from 'node:assert/strict'
import test from 'node:test'
import * as progress from '../src/bridge/progress-link.mjs'
import * as preferences from '../src/bridge/preferences.mjs'
import {inspectProgressContract,poolMutations} from './progress-pool-examples.mjs'
for(const mode of ['group','private'])for(const change of poolMutations){
 test('Rebuild validated source before using a ranked slot '+mode+' '+change,()=>{
  assert.deepEqual(inspectProgressContract(progress,preferences,mode,change).faults,[])
 })
}
