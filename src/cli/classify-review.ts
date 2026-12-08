/**
 * yarn classify:review [--what low|unassigned|both] [--portal <id>] [--limit N] [--offset N] [--out file]
 * Products that need a look from Claude: low-confidence rule verdicts and/or products no rule covers.
 * Owner and Claude decisions are never listed. Output: JSON array for review agents.
 */
import fs from 'node:fs'
import { loadAssignments } from '../lib/decisions'
import { args } from './args'
import { allProducts } from './products'

const { str, num } = args()
const what = str('what') ?? 'both'
const portal = str('portal')
const a = loadAssignments()
const list = allProducts().filter(p => {
	if (p.gone) return false
	if (portal && String(p.category_id) !== portal) return false
	const x = a[p.prom_id]
	if (x && x.source !== 'rule') return false
	if (what === 'low') return x?.confidence === 'low'
	if (what === 'unassigned') return !x
	return !x || x.confidence === 'low'
})
const offset = num('offset', 0)
const slice = list.slice(offset, offset + num('limit', list.length)).map(p => ({
	prom_id: p.prom_id,
	name: p.name,
	sku: p.sku,
	portal: p.category_caption,
	portal_id: p.category_id,
	seller_group: p.group_name,
	now: a[p.prom_id]?.node ?? null,
	why: a[p.prom_id]?.note ?? null
}))
const text = JSON.stringify(slice, null, 1)
const out = str('out')
if (out) {
	fs.writeFileSync(out, text)
	console.log(`${slice.length} з ${list.length} → ${out}`)
} else console.log(text)
