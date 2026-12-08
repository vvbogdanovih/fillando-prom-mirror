/**
 * yarn classify:stats [--out .cache/stats.json]
 * Raw material for the tree and rules.json: products grouped by Prom portal category, with counts,
 * the seller groups they sit in, sample names and how many are already assigned.
 * Decisions happen per portal category (≈1 200), not per product (≈17 000).
 */
import fs from 'node:fs'
import path from 'node:path'
import { openDb } from '../lib/db'
import { loadAssignments, loadRules } from '../lib/decisions'
import { CACHE_DIR } from '../lib/env'
import { args } from './args'

const { str } = args()
const out = str('out') ?? path.join(CACHE_DIR, 'stats.json')
const rows = openDb()
	.prepare(
		`SELECT prom_id, name, category_id, category_caption, group_name, status FROM products WHERE gone = 0`
	)
	.all() as {
	prom_id: string
	name: string
	category_id: number | null
	category_caption: string | null
	group_name: string | null
	status: string
}[]
const assignments = loadAssignments()
const rules = loadRules()

type Stat = {
	id: number | null
	caption: string | null
	count: number
	on_display: number
	assigned: number
	rule: string | null
	groups: Record<string, number>
	samples: string[]
}
const byPortal = new Map<string, Stat>()
for (const r of rows) {
	const key = String(r.category_id)
	let s = byPortal.get(key)
	if (!s) {
		s = {
			id: r.category_id,
			caption: r.category_caption,
			count: 0,
			on_display: 0,
			assigned: 0,
			rule: rules.portal[key]?.node ?? null,
			groups: {},
			samples: []
		}
		byPortal.set(key, s)
	}
	s.count++
	if (r.status === 'on_display') s.on_display++
	if (assignments[r.prom_id]) s.assigned++
	const g = r.group_name ?? '—'
	s.groups[g] = (s.groups[g] ?? 0) + 1
	if (s.samples.length < 5) s.samples.push(r.name)
}
const list = [...byPortal.values()].sort((a, b) => b.count - a.count)
for (const s of list)
	s.groups = Object.fromEntries(
		Object.entries(s.groups)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 4)
	)
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, JSON.stringify(list, null, 1))
const covered = list.filter(s => s.rule).reduce((n, s) => n + s.count, 0)
console.log(
	`категорій порталу: ${list.length}; товарів: ${rows.length}; під правилами порталу: ${covered}; розкладено: ${Object.keys(assignments).length}`
)
console.log(`→ ${out}`)
