import {spawnSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
mkdirSync('packages',{recursive:true})
for(const n of ['radar','retro','fixnote']){
  const r=spawnSync('npm pack --pack-destination ../packages --silent --ignore-scripts',{cwd:'dsh-'+n,shell:true,stdio:'inherit'})
  if(r.status!==0)process.exit(1)
}
