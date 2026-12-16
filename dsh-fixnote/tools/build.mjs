import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const envRoot = [resolve(root, '../.venv'), join(root, '.venv'), process.env.VIRTUAL_ENV]
  .find(p => p && existsSync(join(p, 'pyvenv.cfg'))) ?? join(root, '.venv')
const compiler = join(envRoot, 'dsh-fixnote')
const modules = join(compiler, 'node_modules')

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {
    cwd, stdio: 'inherit',
    env: { ...process.env, npm_config_cache: join(envRoot, '.npm-cache') }
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

if (process.argv.includes('--setup')) {
  mkdirSync(compiler, { recursive: true })
  for (const file of ['package.json', 'package-lock.json']) {
    copyFileSync(join(root, 'tools', file), join(compiler, file))
  }
  run(process.execPath, [process.env.npm_execpath, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], compiler)
}

const tsc = join(modules, 'typescript/bin/tsc')
if (!existsSync(tsc)) {
  console.error('请先运行 npm run setup，在项目的 .venv 中安装编译工具。')
  process.exit(1)
}
for (const config of ['tsconfig.json', 'tsconfig.client.json']) {
  run(process.execPath, [tsc, '-p', config, '--typeRoots', join(modules, '@types')], root)
}
const source = p => readFileSync(join(root,p),'utf8')
writeFileSync(join(root,'dist/client.js'),'(()=>{\nconst qualityCSS='+JSON.stringify(source('client/quality.css'))+'\n'+source('client/quality.js')+'\n'+source('dist/client.js')+'\n})()\n')
