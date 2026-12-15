import test from 'node:test'
import assert from 'node:assert/strict'
import { NodeTestParser } from '../dist/NodeTestParser.js'

const parser = new NodeTestParser()
const summary = 'ℹ tests 3\nℹ pass 3\nℹ fail 0\nℹ skipped 0\nℹ todo 0\nℹ cancelled 0\n'
const base = { kind:'foreground', exitCode:0, stdout:{text:summary,truncated:false}, stderr:{text:'',truncated:false} }
function parse(patch, command = 'npm test', isError = false) {
  return parser.parse(command, { ...base, ...patch }, isError)
}

test('isError=false cannot override exit 1', () => {
  const r = parse({ exitCode: 1, stdout:{text:'ℹ tests 3\nℹ pass 2\nℹ fail 1\n'} })
  assert.deepEqual([r.outcome,r.passed,r.total,r.exit,r.scope], ['fail',2,3,1,'full'])
})

test('accepts Node TAP, CRLF, prefixed npm output and terminal color', () => {
  const text = '> test\r\nTAP version 13\r\n\x1b[32m# tests 3\x1b[0m\r\n# pass 3\r\n# fail 0\r\n'
  assert.equal(parse({stdout:{text}}).outcome,'pass')
})

test('only the designated npm test command counts as full', () => {
  assert.equal(parse({},'  npm   test  ').scope,'full')
  for (const name of ['node --test','node --test tests/line.test.mjs','node --import tsx --test tests/*.test.ts','npm run test','npm test -- tests/line.test.mjs','node --test ./tests/直线.test.mjs tests/b.spec.js']) {
    assert.equal(parse({},name).scope,'partial')
  }
  for (const name of ['echo npm test', 'npm test:unit', 'npm run build', 'node --testing', undefined]) {
    assert.equal(parser.parse(name,base,false),undefined)
  }
})

for (const [name,patch] of Object.entries({
  'missing exit code':{exitCode:null},
  'interrupted':{signal:'SIGINT'},
  'aborted':{aborted:true},
  'timed out':{timedOut:true},
  'stopped':{stopped:'cancelled'},
  'blocked by sandbox':{sandbox:{denied:true}},
  'runner failure':{sandbox:{runnerFailed:true}},
  'still in background':{kind:'background'},
  'stdout truncated':{stdout:{text:summary,truncated:true}},
  'stderr truncated':{stderr:{text:'log',truncated:true}},
  'stderr omitted and no stdout':{stdout:null},
  'inconsistent nonzero exit code':{exitCode:1},
  'failure counter but exit zero':{stdout:{text:'# tests 1\n# pass 0\n# fail 1\n'}},
  'multiple test summaries':{stdout:{text:summary+summary}},
  'unrecognized reporter':{stdout:{text:'All tests passed'}},
  'no test cases':{stdout:{text:'# tests 0\n# pass 0\n# fail 0\n'}},
  'skipped tests':{stdout:{text:'# tests 4\n# pass 3\n# fail 0\n# skipped 1\n'}},
  'inconsistent totals':{stdout:{text:'# tests 6\n# pass 3\n# fail 0\n'}},
  'todo tests':{stdout:{text:'# tests 3\n# pass 2\n# fail 0\n# todo 1\n'}},
  'cancelled tests':{stdout:{text:'# tests 2\n# pass 1\n# fail 0\n# cancelled 1\n'}},
})) {
  test(name + ' needs review', () => assert.equal(parse(patch).outcome,'review'))
}

test('tool rejection cannot create a pass from stale output', () => {
  assert.equal(parse({}, 'npm test', true).outcome, 'review')
})

test('complex shell commands cannot leak arguments or disguise a failure', () => {
  for (const cmd of [
    'npm test | tail -n 1', 'npm test || true', 'npm test && echo ok', 'npm test; echo value',
    'npm test\nprintf secret', 'npm test -- --token secret', 'node --test /outside/secret.test.js',
    'node --test ../secret.test.js'
  ]) {
    const r = parse({},cmd)
    assert.equal(r.outcome,'review',cmd)
    assert.doesNotMatch(JSON.stringify(r),/secret/u)
  }
})

test('paths and selectors are removed before a run enters the journal', () => {
  for (const [command, suite, summary] of [
    ['pytest -q /Users/sample-user/work/test_fee.py', 'pytest', '3 passed in 0.01s'],
    [String.raw`py -m pytest C:\Users\sample-user\test_fee.py`, 'pytest', '3 passed'],
    [String.raw`pytest \\files\sample-user\test_fee.py`, 'pytest', '3 passed'],
    ['python3 -m unittest discover -s /home/sample-user/tests', 'unittest', 'Ran 3 tests in 0.001s\nOK'],
    ['vitest run /tmp/sample-user/fee.ts', 'vitest', 'Tests 3 passed (3)'],
    ['mvn test -f /home/sample-user/pom.xml', 'maven', 'Tests run: 3, Failures: 0, Errors: 0, Skipped: 0'],
    ['./gradlew test --tests sample-user.FeeTest', 'gradle', '3 tests completed']
  ]) {
    const r = parse({ stdout: { text: '' }, stderr: { text: summary } }, command)
    assert.deepEqual([r.suite, r.scope, r.outcome, r.total], [suite, 'partial', 'pass', 3])
    assert.doesNotMatch(JSON.stringify(r), /sample-user|Users|home|files|FeeTest/)
    assert.match(r.command, /已隐藏参数/u)
  }
})

test('JUnit hides the launcher path, class path and class selector, including on errors', () => {
  const jar = 'java -jar local-pytest/junit-platform-console-standalone-1.jar execute '
  const text = '[ 2 tests found ]\n[ 0 tests skipped ]\n[ 2 tests started ]\n[ 0 tests aborted ]\n[ 2 tests successful ]\n[ 0 tests failed ]'
  for (const [args, scope] of [
    ['--class-path /Users/sampleuser/classes --scan-class-path', 'full'],
    ['--select-class sampleuser.FeeTest', 'partial']
  ]) {
    const run = parse({ stdout: { text } }, jar + args)
    assert.deepEqual([run.suite, run.scope, run.outcome], ['junit', scope, 'pass'])
    const interrupted = parse({ timedOut: true }, jar + args)
    assert.equal(interrupted.outcome, 'review')
    assert.doesNotMatch(JSON.stringify([run, interrupted]), /local-pytest|sampleuser|Users|FeeTest/)
  }
})

test('private arguments and sensitive Node file names cannot be stored verbatim', () => {
  for (const command of [
    'pytest --api-key=sample-value', 'pytest --password sample-value',
    'pytest -k sample-value', 'vitest run "C:/Users/sample-value/my test.ts"',
    'node --test tests/sample-value@example.org.js', 'node --test node_modules/sample-value.test.js'
  ]) {
    const run = parse({}, command)
    assert.ok(run)
    assert.doesNotMatch(JSON.stringify(run), /sample-value|example\.org/)
  }
})
