// Ships only what is on GitHub: main, clean, and pushed.
import { execSync } from 'node:child_process'
const read = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim()
const run = (cmd) => execSync(cmd, { stdio: 'inherit' })
const stop = (why) => { console.error(`\nNot deployed: ${why}\n`); process.exit(1) }

if (read('git rev-parse --abbrev-ref HEAD') !== 'main') stop('switch to main first.')
if (read('git status --porcelain')) stop('commit your changes first.')
read('git fetch origin main')
if (read('git rev-parse HEAD') !== read('git rev-parse origin/main')) stop('push (or pull) main first.')
run('npm test')
run('npm run build')
run('npx wrangler d1 migrations apply chess --remote')
run('npx wrangler deploy')
