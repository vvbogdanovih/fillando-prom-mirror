/**
 * yarn classify:claude <file.json>
 * Records Claude's per-product decisions: [{prom_id, node, note?, confidence?}] → source `claude`.
 * Owner decisions are never overwritten. Unknown nodes or products stop the whole file.
 */
import fs from 'node:fs'
import { loadAssignments, loadTaxonomy, saveAssignments, type Confidence } from '../lib/decisions'
import { openDb } from '../lib/db'
import { args } from './args'

const file = args().rest[0]
if (!file) {
	console.error('Використання: yarn classify:claude <file.json>')
	process.exit(1)
}
const items = JSON.parse(fs.readFileSync(file, 'utf8')) as {
	prom_id: string
	node: string
	note?: string
	confidence?: Confidence
}[]
const nodes = new Set(loadTaxonomy().nodes.map(n => n.id))
const exists = openDb().prepare('SELECT 1 FROM products WHERE prom_id = ?')
const bad = items.filter(i => !nodes.has(i.node) || !exists.get(String(i.prom_id)))
if (bad.length) {
	console.error(
		`Невідомі вузли чи товари (${bad.length}):\n  ` +
			bad
				.slice(0, 20)
				.map(b => `${b.prom_id} → ${b.node}`)
				.join('\n  ')
	)
	process.exit(1)
}
const a = loadAssignments()
const at = new Date().toISOString()
let written = 0
let owner = 0
for (const i of items) {
	const id = String(i.prom_id)
	if (a[id]?.source === 'owner') {
		owner++
		continue
	}
	a[id] = {
		node: i.node,
		source: 'claude',
		confidence: i.confidence ?? 'medium',
		note: i.note,
		at
	}
	written++
}
saveAssignments(a)
console.log(`записано ${written}; рішень власника не чіпали: ${owner}`)
