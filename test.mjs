import {spawnSync} from 'node:child_process'
for(const [cwd,files] of [['dsh-radar','src/test.cjs'],['dsh-retro','src/test.cjs']]){
  console.log('==',cwd)
  const r=spawnSync(process.execPath,['--test',files],{cwd,stdio:'inherit'})
  if(r.status!==0)process.exit(r.status||1)
}
