import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, name, inject } from '../dist/index.js'
import { resolve } from 'node:path'

const root = resolve('demo')
function harness() {
  let saved, listener
  apply({
    on(event, callback) {
      assert.equal(event,'tools/result')
      listener = callback
    },
    commands: {register(spec){ saved = spec }}
  })
  function client(cwd = root) {
    const agent = {session:{header:{cwd}}}
    const send = (name, args, result) => listener({name,agent,arguments:args},result)
    const command = (rawInput = '') => saved.handler({rawInput,agent})
    return {
      command, send,
      view(input = '') {
        const result = command(input)
        assert.equal(result.kind,'success',result.text)
        return result.text
      },
      test(pass, total, command = 'npm test', dir = cwd, patch = {}) {
        const text = 'private debug text\n# tests ' + total + '\n# pass ' + pass + '\n# fail ' + (total-pass)
        send('bash',{command},{isError:false,value:{
          kind:'foreground',exitCode:pass===total?0:1,cwd:dir,stdout:{text},stderr:{text:''},...patch
        }})
      },
      edit(path, isError = false, name = 'edit') {
        send(name,{file_path:path, new_string:'private source text'},{isError,value:{path}})
      }
    }
  }
  return {client, saved, listener}
}

test('host registers one human command with a live session', () => {
  const { saved, client } = harness()
  assert.deepEqual([name,inject],['dsh-fixnote',['commands','tools']])
  assert.equal(saved.name,'fixnote')
  assert.equal(saved.recordInput,false)
  assert.match(client().view(),/还没有测试记录/u)
  assert.match(client().view('help'),/export/u)
})

test('same record through a failed full run, changed expectations, partial pass and full pass', () => {
  const c = harness().client()
  c.test(71,72)
  c.edit(resolve(root,'tests/editing.test.ts'))
  c.edit('tests/editing.test.ts')
  c.test(38,38,'node --import tsx --test tests/editing.test.ts')
  const pending = c.view()
  assert.match(pending,/待全量复测/u)
  assert.doesNotMatch(pending,/全量通过/u)
  assert.match(pending,/测试文件有改动/u)
  assert.match(pending,/请说明修改依据/u)
  assert.equal(pending.match(/tests\/editing.test.ts/gu).length,2)
  c.view(' note 1 假设只显示起点 | 保留两端坐标断言 ')
  c.test(72,72)
  const md = c.view('export')
  assert.match(md,/#1 · 全量通过/u)
  assert.match(md,/71\/72.*退出码 1[\s\S]*局部 38\/38[\s\S]*全量 72\/72/u)
  assert.match(md,/假设只显示起点/u)
  assert.match(md,/保留两端坐标断言/u)
  assert.doesNotMatch(md,/\/fixnote|private|\/Users\/|\.venv/u)
  assert.equal(md,c.view('export 1'))
  assert.match(c.view('1'),/\/fixnote export 1/u)
})

test('narrower test counts need review until the original total is met', () => {
  const c = harness().client()
  c.test(5,6)
  c.test(4,4)
  assert.match(c.view(),/用例数从 6 减少到 4/u)
  c.test(5,5)
  assert.match(c.view(),/待复核/u)
  c.test(6,6)
  assert.match(c.view(),/全量通过/u)
  c.test(1,1)
  assert.match(c.view(),/待复核/u)
})

test('a later edit cannot be covered by an earlier pass', () => {
  const c = harness().client()
  c.test(3,3)
  c.edit('src/Line.ts')
  assert.match(c.view(),/#2 · 待全量复测/u)
  assert.match(c.view('1'),/#1 · 全量通过/u)
  c.test(1,1,'node --test tests/line.test.ts')
  assert.doesNotMatch(c.view(),/全量通过/u)
  c.test(3,3)
  assert.match(c.view(),/#2 · 全量通过/u)
})

test('no mixing across sessions, activations, or directories', () => {
  const h = harness()
  const a = h.client()
  const b = h.client()
  a.test(1,2,'npm test',root+'/a')
  a.test(2,2,'npm test',root+'/b')
  a.edit('a/src/Line.js')
  assert.match(a.view(),/#1 · 待全量复测/u)
  assert.doesNotMatch(a.view('2'),/Line.js/u)
  assert.match(a.view('list'),/#2.*全量通过/u)
  assert.match(b.view(),/还没有测试记录/u)
  assert.match(harness().client().view(),/还没有测试记录/u)
  a.test(2,2,'npm test',root+'/a')
  assert.match(a.view('1'),/全量通过/u)
})

test('out-of-project, secret, failed and non-mutating events leave no traces', () => {
  const h = harness()
  const c = h.client()
  c.test(0,1)
  const before = c.view()
  c.test(2,2,'npm test',root+'-other')
  for (const f of ['../outside.ts','.env','.env.production','dir/.env','.git/config','a\nb.js','node_modules/x.ts']) c.edit(f)
  c.edit('read.ts',false,'read')
  c.edit('bad.ts',true)
  c.send('str_replace_editor',{path:'view.ts',command:'view'},{value:{},isError:false})
  h.listener({name:'bash',arguments:{command:'npm test'}},{isError:false})
  c.send('bash',undefined,{isError:true})
  c.send('bash',{command:'echo secret'},{isError:false,value:null})
  assert.equal(c.view(),before)
})

test('successful write and str_replace_editor edits are project relative', () => {
  const c = harness().client()
  c.test(0,1)
  c.edit('src/main.ts',false,'write')
  c.send('str_replace_editor',{path:'lib/unit.spec.ts',command:'str_replace'},{isError:false,value:{}})
  const text = c.view()
  assert.match(text,/src\/main.ts/u)
  assert.match(text,/lib\/unit.spec.ts/u)
  assert.match(text,/测试文件有改动/u)
  assert.doesNotMatch(text,/private source text/u)
})

test('an edit before the first test is retained as an observation', () => {
  const c = harness().client()
  c.edit('tests/changed.mjs')
  c.test(2,2)
  assert.match(c.view(),/测试文件有改动/u)
})

test('edits before initial runs attach only to matching directories', () => {
  const c = harness().client()
  c.edit('server/tests/first.test.js')
  c.edit('client/src/second.ts')
  c.test(1,2,'npm test',root+'/client')
  assert.match(c.view(),/second\.ts/u)
  assert.doesNotMatch(c.view(),/first|测试文件有改动/u)
  c.test(1,2,'npm test',root+'/server')
  assert.match(c.view(),/first\.test\.js/u)
  assert.doesNotMatch(c.view(),/second/u)
  c.test(2,2,'npm test',root)
  assert.doesNotMatch(c.view(),/first|second/u)
})

test('a test without its actual directory cannot close a record', () => {
  const c = harness().client()
  c.test(1,2)
  c.test(2,2,'npm test',root,{cwd:undefined})
  assert.match(c.view(),/待复核（未确认实际工作目录）/u)
  assert.doesNotMatch(c.view(),/全量通过/u)
})

test('suppressed arguments stay out of preview and export', () => {
  const c = harness().client()
  c.test(1,1,'npm test -- --token secret')
  assert.match(c.view(),/范围未知.*待复核/u)
  assert.doesNotMatch(c.view('export'),/secret|token/u)
})

test('bash and pwsh redact paths in previews and exports without losing the test result', () => {
  for (const tool of ['bash', 'pwsh']) {
    const c = harness().client()
    const command = tool === 'bash' ? 'pytest -q /Users/sample-user/code/test_fee.py'
      : 'pytest C:\\Users\\sample-user\\code\\test_fee.py'
    c.send(tool, {command}, {isError:false, value:{
      kind:'foreground', exitCode:0, cwd:root,
      stdout:{text:'private debug text\n3 passed in 0.03s'}, stderr:{text:''}
    }})
    c.edit(resolve(root, 'src', 'shipping.py'))
    for (const input of ['', '1', 'export', 'export 1']) {
      const text = c.view(input)
      assert.match(text, /局部 3\/3 · 通过/u)
      assert.match(text, /src\/shipping\.py/u)
      assert.doesNotMatch(text, /sample-user|Users|test_fee|private debug text/)
      assert.ok(!text.includes(root))
    }
  }
})

test('sensitive working directories and files do not appear in the journal', () => {
  const c = harness().client()
  c.test(0,1)
  const before = c.view()
  for (const file of [
    'C:\\Users\\sample-user\\test.py', '\\\\host\\share\\test.py', 'C:/Users/sample-user/test.py',
    '.aws/credentials', '.venv/config', 'config/.npmrc', '.gnupg/key', 'certs/client.pem',
    'secrets/private.key', 'id_ed25519', 'credentials.json', 'logs/dev@example.org.txt'
  ]) c.edit(file)
  c.test(1,1,'npm test',resolve(root, '.ssh'))
  assert.equal(c.view(), before)
  assert.equal(c.view('list').split('\n').length, 1)
})

test('reject private notes without echoing their contents or overwriting the previous note', () => {
  const c = harness().client()
  c.test(1,1)
  c.view('note 1 修复 src/home/运费.ts | tests/task-processing-invoice.test.ts 已通过 1/1，见 https://example.org/help')
  const before = c.view('export')
  for (const value of [
    '/Users/sample-user/project', '路径为/home/sample-user/test.py', 'C:\\Users\\sample-user\\project',
    '\\\\files\\sample-user', '//files/sample-user', 'dev@example.org', 'API_KEY=sample-value', 'Bearer sample-value',
    '密码：sample-value', 'file:///tmp/sample-user', '~/sample-user', 'token: sample-value'
  ]) {
    for (const fields of [value + ' | 检查', '建议 | ' + value]) {
      const reply = c.command('note 1 ' + fields)
      assert.equal(reply.kind, 'error')
      assert.doesNotMatch(reply.text, /sample-user|example\.org|sample-value/)
      assert.equal(c.view('export'), before)
    }
  }
})

test('truncation stays visible after a successful partial rerun', () => {
  const c = harness().client()
  c.test(2,3)
  c.test(3,3,'npm test',root,{stderr:{truncated:true}})
  c.test(1,1,'node --test tests/line.test.mjs')
  assert.match(c.view(),/#1 · 待复核/u)
  c.test(3,3)
  assert.match(c.view(),/#1 · 全量通过/u)
  assert.match(c.view(),/输出被截断/u)
})

test('an export never invents a suggestion or includes the preview commands', () => {
  const c = harness().client()
  c.test(0,1)
  const md = c.view('export')
  assert.match(md,/\*\*原建议\*\*\n\n\*\*检查与修正依据\*\*$/u)
  assert.doesNotMatch(md,/\/fixnote| +$/mu)
  c.view('note 1 先看几何断言 | 端点 x | y 均已校验')
  assert.match(c.view('export'),/端点 x \\\| y/u)
})

test('a user must supply both fields, invalid input leaves evidence unchanged', () => {
  const c = harness().client()
  c.test(1,3)
  const before = c.view()
  for (const raw of ['note','note 1 missing separator','note 1    | b','note 1 a | b\nc','note 1 ' + 'a'.repeat(301) + ' | b','note 99 a | b','export 0','0','other','export 9']) {
    assert.equal(c.command(raw).kind,'error',raw)
    assert.equal(before,c.view())
  }
  const updated = c.view('note 1 <script> | **bold**')
  assert.doesNotMatch(updated,/<script>|\*\*bold\*\*/u)
  assert.match(c.view('list'),/已填依据/u)
})

test('long sessions stay bounded, preserve first and last evidence, and never reuse ids', () => {
  const c = harness().client()
  for (let i=0;i<25;i++) c.test(1,1)
  assert.equal(c.view('list').split('\n').length,20)
  assert.equal(c.command('1').kind,'error')
  c.test(0,3)
  for (let i=0;i<35;i++) c.edit('src/file'+i+'.ts')
  for (let i=0;i<30;i++) c.test(1,1,'node --test tests/partial.mjs')
  c.test(3,3)
  const md = c.view()
  assert.match(md,/#26 · 全量通过/u)
  assert.match(md,/全量 0\/3/u)
  assert.match(md,/省略中间 16 次/u)
  assert.match(md,/全量 3\/3/u)
  assert.match(md,/仅列前 30 个/u)
})
