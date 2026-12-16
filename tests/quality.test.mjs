import {test} from 'node:test'
import assert from 'node:assert/strict'
import {NodeTestParser} from '../dsh-fixnote/dist/NodeTestParser.js'
import {FixnotePlugin} from '../dsh-fixnote/dist/FixnotePlugin.js'
import radar from '../dsh-radar/src/core.cjs'
const parse=(command,text,exitCode=0)=>new NodeTestParser().parse(command,{exitCode,kind:'foreground',stdout:{text},stderr:{}},false)
const tap=(n,ok=n,skip=0)=>'# tests '+n+'\n# pass '+ok+'\n# fail '+(n-ok-skip)+'\n# skipped '+skip
const junit='[ 3 tests found ]\n[ 0 tests skipped ]\n[ 3 tests started ]\n[ 0 tests aborted ]\n[ 3 tests successful ]\n[ 0 tests failed ]'
for(const [command,output] of [
  ['python -m pytest -q','...    [100%]\n3 passed in 0.03s'],
  ['pytest','============= 3 passed, 2 warnings in 0.05s ============='],
  ['py -m unittest discover','Ran 3 tests in 0.010s\n\nOK'],
  ['mvn test','[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0'],
  ['.\\gradlew.bat test','3 tests completed'],
  ['java -jar junit-platform-console-standalone-1.10.2.jar execute --scan-class-path',junit],
  ['pnpm test',tap(3)],['npm.cmd test',tap(3)],['pnpm exec vitest run','Tests  3 passed (3)'],['npx vitest run','Tests  3 passed (3)']
])test(command+' accepts full evidence',()=>{const x=parse(command,output);assert.deepEqual([x.scope,x.outcome,x.total],['full','pass',3])})
test('no green for skipped, ambiguous or conflicting evidence',()=>{
  for(const [c,s] of [
    ['pytest','2 passed, 1 skipped in 0.05s'],['pytest','1 passed, 2 deselected in 2.2s'],
    ['pytest','3 passed in 2s\n3 passed in 3s'],['python -m unittest','Ran 3 tests in 0.03s\nOK (skipped=1)'],
    ['mvn test','Tests run: 3, Failures: 0, Errors: 0, Skipped: 1'],['gradle test','BUILD SUCCESSFUL'],
    ['vitest run','Tests  2 passed | 1 skipped (3)'],['vitest run','Tests  2 passed (3)'],
    ['pnpm test && echo done',tap(3)],['pytest','2 passed, 1 failed in 2s']
  ])assert.equal(parse(c,s).outcome,'review',c+' '+s)
})
test('test selectors are partial',()=>{
  for(const c of ['pytest foo.py','python -m unittest example.Test','vitest run a.test.ts','gradle test --tests xyz','pnpm test -- a.test.js'])assert.equal(parse(c,'').scope,'partial',c)
})
test('mixed projects and frameworks keep separate baselines including stderr-only unittest',()=>{
  const session={header:{cwd:process.cwd()}}
  let send
  const p=new FixnotePlugin()
  p.activate({on:(_,fn)=>send=fn,commands:{register(){}}})
  function run(command,text,exitCode=0){
    send({agent:{session},arguments:{command},name:'pwsh'},{isError:false,value:{cwd:process.cwd(),kind:'foreground',exitCode,stdout:{text:''},stderr:{text}}})
  }
  run('npm test',tap(3,2),1);run('python -m unittest','Ran 3 tests in 0.001s\nOK')
  assert.deepEqual(p.snapshot(session).map(r=>r.status),['全量通过','待全量复测'])
  run('node --test a.test.js',tap(1));assert.equal(p.snapshot(session)[0].status,'待全量复测')
  run('npm test',tap(2));assert.equal(p.snapshot(session)[0].status,'待复核')
  run('npm test',tap(3,2,1));assert.equal(p.snapshot(session)[0].status,'待复核')
  run('npm test',tap(3));assert.equal(p.snapshot(session)[0].status,'全量通过')
})
function trace(){
  const entries=[]
  function emit(type,data){const seq=entries.length+1;entries.push({type:'event',event:{type,data,seq,time:seq*1000}})}
  function run(command,text,cwd='root'){
    const callId=entries.length+1
    emit('tool/call',{callId,name:'pwsh',arguments:JSON.stringify({command})})
    emit('tool/result',{meta:{cwd},message:{source:{callId},isError:false,content:[{type:'text',text}]}})
  }
  const check=()=>radar.analyse(entries,false).repairs
  return {entries,emit,run,check}
}
test('Radar keeps a failed group open for partial, reduced, skipped and truncated reruns',()=>{
  const {run,check}=trace()
  run('npm test',tap(3,2)+'\n[exit code: 1]')
  assert.equal(check().total,1)
  run('node --test tests/s.test.js',tap(1));assert.equal(check().closed,0)
  run('npm test',tap(2));assert.equal(check().closed,0)
  run('npm test',tap(3,2,1));assert.equal(check().closed,0)
  run('npm test',tap(3)+'\n[output truncated; full output: file]');assert.equal(check().closed,0)
  run('npm test',tap(3));assert.equal(check().closed,1)
  assert.equal(check().reruns,5)
})
test('A full passing run in another directory cannot close a repair',()=>{
  const {run,check}=trace()
  run('npm test',tap(3,2)+'\n[exit code: 1]');run('npm test',tap(4),'other')
  assert.equal(check().closed,0)
  run('npm test',tap(3));assert.equal(check().closed,1)
})
test('Radar merges overlapping intervals, counts exit failures, excludes outside usage',()=>{
  const {entries,run,emit}=trace()
  const usage=()=>emit('assistant/message',{usage:{inputTokens:34,outputTokens:2,totalTokens:36}})
  usage();run('npm test',tap(3,2)+'\n[exit code: 1]');run('pytest','1 failed, 2 passed in 2.1s\n[exit code: 1]')
  usage();run('npm test',tap(2));run('npm test',tap(3));run('pytest','3 passed in 1.2s');usage()
  const a=radar.analyse(entries,false)
  assert.equal(a.errors,2)
  assert.deepEqual(a.repairs,{total:2,closed:2,tokens:36,reruns:3,duration:9000})
})
