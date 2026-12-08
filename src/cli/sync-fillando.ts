/**
 * yarn sync:fillando [--base http://localhost:9001]
 * Which Prom products are already on Fillando: every v2 product category → its products → each
 * product's SKUs with their prom_id and status. GET only. Replaces this base's rows in the cache.
 *
 * yarn sync:fillando --from-batches
 * No network: products that prom-import recorded as created on production
 * (<meta>/tmp/products/_upload/api.fillando.com.json + each product.json). Status stays unknown
 * («created»); a later API pass replaces these rows with the real status.
 */
import fs from 'node:fs'
import path from 'node:path'
import { logFinish, logStart, now, openDb, transaction } from '../lib/db'
import { META } from '../lib/env'
import {
	ApiError,
	categoryProducts,
	categoryTree,
	FillandoClient,
	readProduct
} from '../lib/fillando'
import { args } from './args'

const cli = args()
if (cli.has('from-batches')) {
	const products = path.join(META, 'tmp', 'products')
	const state = JSON.parse(
		fs.readFileSync(path.join(products, '_upload', 'api.fillando.com.json'), 'utf8')
	) as Record<string, string>
	const db = openDb()
	const at = now()
	let n = 0
	transaction(() => {
		db.prepare(`DELETE FROM fillando_status WHERE base = 'batches'`).run()
		const ins = db.prepare(
			`INSERT INTO fillando_status (prom_id, product_id, product_name, category_slug, sku, variant_status, published, base, checked_at)
			VALUES (?, ?, ?, ?, ?, 'created', NULL, 'batches', ?) ON CONFLICT (prom_id) DO NOTHING`
		)
		for (const [rel, id] of Object.entries(state)) {
			const file = path.join(products, rel, 'product.json')
			if (!fs.existsSync(file)) continue
			const p = JSON.parse(fs.readFileSync(file, 'utf8')) as {
				name: string
				fillando?: { category?: string }
				variants: { prom_id?: string; vendor_product_sku?: string }[]
			}
			for (const v of p.variants)
				if (v.prom_id)
					n += Number(
						ins.run(
							String(v.prom_id),
							id,
							p.name,
							p.fillando?.category ?? null,
							v.vendor_product_sku ?? null,
							at
						).changes
					)
		}
	})
	console.log(`з партій prom-import: ${Object.keys(state).length} товарів, позначено SKU: ${n}`)
	process.exit(0)
}

const client = new FillandoClient(cli.str('base'))
await client.login()
const log = logStart(`fillando ${client.base}`)
const tree = await categoryTree(client)
const products = tree.filter(c => c.kind === 'product')
const rows: {
	prom_id: string
	product_id: string
	name: string
	slug: string
	sku: string
	status: string
	published: boolean
}[] = []
let skipped = 0
let failed = 0
for (const [i, cat] of products.entries()) {
	process.stdout.write(`\r${i + 1}/${products.length} ${cat.slug.padEnd(40).slice(0, 40)}`)
	let items: { id: string; name: string }[]
	try {
		items = await categoryProducts(client, cat._id)
	} catch (e) {
		// legacy (v1) categories and archived ones have no typed products
		if (
			e instanceof ApiError &&
			/CATALOG_CONTRACT_UPGRADE_REQUIRED|PRODUCT_EDIT_REQUIRES_DRAFT/.test(e.message)
		) {
			skipped++
			continue
		}
		throw e
	}
	for (const item of items) {
		try {
			const p = await readProduct(client, item.id)
			for (const v of p.variants)
				if (v.prom_id)
					rows.push({
						prom_id: String(v.prom_id),
						product_id: item.id,
						name: item.name,
						slug: cat.slug,
						sku: v.vendor_product_sku ?? v.sku,
						status: v.status,
						published: p.published
					})
		} catch (e) {
			failed++
			console.error(`\n${item.id} ${item.name}: ${e instanceof Error ? e.message : e}`)
		}
	}
}
process.stdout.write('\n')

const db = openDb()
const at = now()
transaction(() => {
	db.prepare('DELETE FROM fillando_status WHERE base = ?').run(client.base)
	const ins = db.prepare(
		`INSERT INTO fillando_status (prom_id, product_id, product_name, category_slug, sku, variant_status, published, base, checked_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (prom_id) DO UPDATE SET product_id = excluded.product_id, product_name = excluded.product_name,
			category_slug = excluded.category_slug, sku = excluded.sku, variant_status = excluded.variant_status,
			published = excluded.published, base = excluded.base, checked_at = excluded.checked_at`
	)
	for (const r of rows)
		ins.run(
			r.prom_id,
			r.product_id,
			r.name,
			r.slug,
			r.sku,
			r.status,
			r.published ? 1 : 0,
			client.base,
			at
		)
})
const active = rows.filter(r => r.status === 'active').length
const note = `${client.base}: SKU з prom_id ${rows.length} (активних ${active}); категорій ${products.length}, пропущено v1 ${skipped}; помилок читання ${failed}`
logFinish(log, note)
console.log(note)
