/**
 * yarn sync:prom [--limit N]
 * Seller products and groups → .cache/mirror.sqlite. Prices, presence and status are refreshed;
 * products missing from a full pass are marked `gone`, never deleted. data/*.json is not touched.
 */
import { logFinish, logStart, now, openDb, transaction } from '../lib/db'
import { listGroups, listProducts, type PromProduct } from '../lib/prom'
import { args } from './args'

const { num, has } = args()
const limit = has('limit') ? num('limit', 200) : Infinity
const db = openDb()
const log = logStart(limit === Infinity ? 'prom' : `prom --limit ${limit}`)
const started = now()

const upsert = db.prepare(`
INSERT INTO products (prom_id, name, name_ru, sku, price, currency, presence, status, in_stock, quantity,
	category_id, category_caption, group_id, group_name, main_image, images, description, keywords,
	variation_group_id, variation_base_id, date_modified, first_seen, last_seen, gone)
VALUES (:prom_id, :name, :name_ru, :sku, :price, :currency, :presence, :status, :in_stock, :quantity,
	:category_id, :category_caption, :group_id, :group_name, :main_image, :images, :description, :keywords,
	:variation_group_id, :variation_base_id, :date_modified, :seen, :seen, 0)
ON CONFLICT (prom_id) DO UPDATE SET
	name = excluded.name, name_ru = excluded.name_ru, sku = excluded.sku, price = excluded.price,
	currency = excluded.currency, presence = excluded.presence, status = excluded.status,
	in_stock = excluded.in_stock, quantity = excluded.quantity, category_id = excluded.category_id,
	category_caption = excluded.category_caption, group_id = excluded.group_id, group_name = excluded.group_name,
	main_image = excluded.main_image, images = excluded.images, description = excluded.description,
	keywords = excluded.keywords, variation_group_id = excluded.variation_group_id,
	variation_base_id = excluded.variation_base_id, date_modified = excluded.date_modified,
	last_seen = excluded.last_seen, gone = 0
`)

const str = (v: unknown) => (v == null ? null : String(v))

function row(p: PromProduct, seen: string) {
	return {
		prom_id: String(p.id),
		name: p.name_multilang?.uk || p.name,
		name_ru: p.name_multilang?.ru ?? null,
		sku: p.sku ?? null,
		price: p.price == null ? null : Number(p.price),
		currency: p.currency ?? null,
		presence: p.presence ?? null,
		status: p.status ?? null,
		in_stock: p.in_stock == null ? null : p.in_stock ? 1 : 0,
		quantity: p.quantity_in_stock ?? null,
		category_id: p.category?.id ?? null,
		category_caption: p.category?.caption ?? null,
		group_id: p.group?.id ?? null,
		group_name: p.group?.name_multilang?.uk || p.group?.name || null,
		main_image: p.main_image ?? p.images?.[0]?.url ?? null,
		images: JSON.stringify((p.images ?? []).map(i => i.url)),
		description: p.description_multilang?.uk || p.description || null,
		keywords: p.keywords ?? null,
		variation_group_id: str(p.variation_group_id),
		variation_base_id: str(p.variation_base_id),
		date_modified: p.date_modified ?? null,
		seen
	}
}

let total = 0
let fresh = 0
const known = new Set(
	(db.prepare('SELECT prom_id FROM products').all() as { prom_id: string }[]).map(r => r.prom_id)
)
for await (const page of listProducts(limit)) {
	transaction(() => {
		for (const p of page) {
			if (!known.has(String(p.id))) fresh++
			upsert.run(row(p, started))
		}
	})
	total += page.length
	process.stdout.write(`\rтоварів: ${total}`)
}
process.stdout.write('\n')

const groups = await listGroups()
transaction(() => {
	const g = db.prepare(
		`INSERT INTO prom_groups (id, name, parent_id, last_seen) VALUES (?, ?, ?, ?)
		ON CONFLICT (id) DO UPDATE SET name = excluded.name, parent_id = excluded.parent_id, last_seen = excluded.last_seen`
	)
	for (const x of groups)
		g.run(x.id, x.name_multilang?.uk || x.name, x.parent_group_id ?? null, started)
})

let gone = 0
if (limit === Infinity) {
	// Only a full pass may say a product left Prom
	gone = Number(
		db.prepare('UPDATE products SET gone = 1 WHERE last_seen < ? AND gone = 0').run(started)
			.changes
	)
}
const note = `товарів ${total}, нових ${fresh}, зникли ${gone}, груп ${groups.length}`
logFinish(log, note)
console.log(note)
