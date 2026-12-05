/** Plattformunabhängiger Launcher für tsx-Skripte mit `server-only`-Stub (Windows & Linux/macOS). */
const path = require('node:path')
const { spawn } = require('node:child_process')

const scriptPath = process.argv[2]
if (!scriptPath) {
  console.error('Verwendung: node scripts/run-with-server-only-stub.cjs <script.ts> [args...]')
  process.exit(1)
}

const stubPath = path.resolve(__dirname, 'stub-server-only.cjs').replace(/\\/g, '/')
const prevOpts = process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ''
const env = { ...process.env, NODE_OPTIONS: `${prevOpts}-r "${stubPath}"` }

const tsxCli = path.join(path.dirname(require.resolve('tsx/package.json')), 'dist', 'cli.mjs')
const child = spawn(process.execPath, [tsxCli, scriptPath, ...process.argv.slice(3)], {
  stdio: 'inherit',
  env,
})

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 1)
})
