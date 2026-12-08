/**
 * yarn taxonomy:seed [--registry <meta>/tmp/products/categories.json]
 * Adds the Fillando categories of the prom-import registry to data/taxonomy.json as real nodes
 * (fillando_slug = id, planned = false). Never removes or renames; a planned node whose id matches
 * a Fillando slug becomes real.
 */
import fs from 'node:fs'
import path from 'node:path'
import { loadTaxonomy, saveTaxonomy, type TaxNode } from '../lib/decisions'
import { META } from '../lib/env'
import { args } from './args'

const { str } = args()
const file = str('registry') ?? path.join(META, 'tmp', 'products', 'categories.json')
const registry = JSON.parse(fs.readFileSync(file, 'utf8')) as {
	categories: { slug: string; name: string; parent: string | null }[]
}
const tax = loadTaxonomy()
const byId = new Map(tax.nodes.map(n => [n.id, n]))
let added = 0
let promoted = 0
for (const c of registry.categories) {
	const n = byId.get(c.slug)
	if (n) {
		if (n.planned || !n.fillando_slug) {
			n.planned = false
			n.fillando_slug = c.slug
			promoted++
		}
		continue
	}
	const node: TaxNode = {
		id: c.slug,
		name: c.name,
		parent: c.parent ?? null,
		fillando_slug: c.slug,
		planned: false,
		prom_group_id: null
	}
	tax.nodes.push(node)
	byId.set(node.id, node)
	added++
}
saveTaxonomy(tax)
console.log(
	`з реєстру: ${registry.categories.length}; додано ${added}; стали справжніми ${promoted}; вузлів у дереві ${tax.nodes.length}`
)
