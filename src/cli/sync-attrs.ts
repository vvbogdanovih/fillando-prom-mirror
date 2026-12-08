/**
 * yarn sync:attrs [--limit N] [--delay ms] [--retry-failed] [--ids id,id]
 * Attributes from public Prom product pages (the API has none). Resumable: products that already
 * have a row are skipped, so an interrupted pass continues where it stopped. Products on display go
 * first. Stops after a run of failures (Prom throttling or blocking) instead of hammering the site.
 */
import { logFinish, logStart, now, openDb } from '../lib/db'
import { fetchPageAttributes } from '../lib/prom'
import { args } from './args'

const { num, has, str } = args()
const delay = num('delay', 1000)
const limit = num('limit', Infinity)
const MAX_FAILURES = 8
const db = openDb()

const ids: string[] = str('ids')
	? str('ids')!.split(',')
	: (
			db
				.prepare(
					`SELECT p.prom_id FROM products p LEFT JOIN attributes a ON a.prom_id = p.prom_id
					WHERE p.gone = 0 AND (a.prom_id IS NULL ${has('retry-failed') ? `OR a.status = 'failed'` : ''})
					ORDER BY p.status = 'on_display' DESC, CAST(p.prom_id AS INTEGER) DESC`
				)
				.all() as { prom_id: string }[]
		).map(r => r.prom_id)

const todo = ids.slice(0, limit)
const save = db.prepare(
	`INSERT INTO attributes (prom_id, status, url, attrs, error, fetched_at) VALUES (?, ?, ?, ?, ?, ?)
	ON CONFLICT (prom_id) DO UPDATE SET status = excluded.status, url = excluded.url, attrs = excluded.attrs,
		error = excluded.error, fetched_at = excluded.fetched_at`
)
const log = logStart('attrs')
const counts = { ok: 0, not_found: 0, failed: 0 }
let streak = 0
let stopped = false
const started = Date.now()
console.log(`до збору: ${todo.length} (пауза ${delay} мс)`)

for (const [i, id] of todo.entries()) {
	const r = await fetchPageAttributes(id)
	counts[r.status]++
	if (r.status === 'ok') save.run(id, 'ok', r.url, JSON.stringify(r.attrs), null, now())
	else if (r.status === 'not_found') save.run(id, 'not_found', r.url, '[]', null, now())
	else save.run(id, 'failed', null, '[]', r.error, now())
	streak = r.status === 'failed' ? streak + 1 : 0
	if (streak >= MAX_FAILURES) {
		console.error(
			`\n${MAX_FAILURES} відмов поспіль (${r.status === 'failed' ? r.error : ''}) — зупинка. Повторіть пізніше.`
		)
		stopped = true
		break
	}
	if ((i + 1) % 25 === 0 || i + 1 === todo.length) {
		const rate = (i + 1) / ((Date.now() - started) / 1000)
		const left = Math.round((todo.length - i - 1) / rate / 60)
		process.stdout.write(
			`\r${i + 1}/${todo.length} · ok ${counts.ok} · немає ${counts.not_found} · помилок ${counts.failed} · ~${left} хв`
		)
	}
	await new Promise(res => setTimeout(res, delay))
}
process.stdout.write('\n')
const note = `ok ${counts.ok}, немає ${counts.not_found}, помилок ${counts.failed}${stopped ? ', зупинено' : ''}`
logFinish(log, note)
console.log(note)
if (stopped) process.exit(2)
