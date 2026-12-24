// Starts the Worker (API, database, friend games) and Vite together.
import { execSync, spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
mkdirSync('dist', { recursive: true })
execSync('npx wrangler d1 migrations apply chess --local', { stdio: 'inherit', env: { ...process.env, CI: '1' } })
const run = (cmd) => spawn(cmd, { stdio: 'inherit', shell: true })
const all = [run('npx wrangler dev --port 8787 --show-interactive-dev-session=false'), run('npx vite')]
for (const p of all) p.on('exit', (code) => { for (const q of all) q.kill(); process.exit(code ?? 0) })
