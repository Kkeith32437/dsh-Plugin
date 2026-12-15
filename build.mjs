import {spawnSync} from 'node:child_process'
for (const cwd of ['dsh-radar','dsh-retro']) {
  const result = spawnSync(process.execPath,['build.mjs'],{cwd,stdio:'inherit'})
  if (result.status !== 0) process.exit(result.status ?? 1)
}
