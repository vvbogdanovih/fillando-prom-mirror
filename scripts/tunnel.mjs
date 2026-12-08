// `yarn dev:t`: the mirror on 127.0.0.1:9101 plus a Cloudflare quick tunnel (a random *.trycloudflare.com
// address). No login: anyone with the address can open the mirror and use its API.
import { spawn } from 'node:child_process'

const PORT = 9101

const next = spawn('node_modules/.bin/next', ['dev', '-H', '127.0.0.1', '-p', String(PORT)], {
	stdio: 'inherit'
})
const tunnel = spawn(
	'cloudflared',
	['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PORT}`],
	{
		stdio: ['ignore', 'pipe', 'pipe']
	}
)
tunnel.on('error', () => {
	console.error('cloudflared не знайдено: brew install cloudflared')
	stop(1)
})

let shown = false
const watch = chunk => {
	const url = !shown && String(chunk).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)
	if (url) {
		shown = true
		console.log(`
  Тунель: ${url[0]}
`)
	}
	if (process.env.TUNNEL_VERBOSE) process.stderr.write(chunk)
}
tunnel.stdout.on('data', watch)
tunnel.stderr.on('data', watch)

let stopping = false
function stop(code = 0) {
	if (stopping) return
	stopping = true
	for (const child of [tunnel, next]) if (child.exitCode === null) child.kill('SIGTERM')
	setTimeout(() => process.exit(code), 500)
}
next.on('exit', code => stop(code ?? 0))
tunnel.on('exit', code => {
	if (!stopping)
		console.error(
			`cloudflared завершився (код ${code}); для подробиць — TUNNEL_VERBOSE=1 yarn dev:t`
		)
	stop(code ?? 0)
})
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))
