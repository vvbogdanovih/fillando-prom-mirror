import { openDb } from './db'
import { loadAssignments, loadSkips, loadTaxonomy, type Assignment } from './decisions'
import type { PromAttribute } from './prom'

/** Attribute names that carry the brand on Prom pages. */
export const BRAND_ATTRS = ['Виробник', 'Бренд', 'Торгова марка', 'Производитель']

/**
 * One product in the page index. Positional to keep ~17 000 rows small; `Row` names the slots.
 */
export type Row = {
	id: string
	name: string
	sku: string | null
	price: number | null
	presence: string | null
	status: string | null
	image: string | null
	categoryId: number | null
	category: string | null
	groupId: number | null
	variationGroup: string | null
	gone: boolean
	node: string | null
	source: Assignment['source'] | null
	confidence: Assignment['confidence'] | null
	/** 'active' | 'draft' | 'archived' on Fillando, null when absent */
	fillando: string | null
	brand: string | null
	/** the owner's «не виставляти»: the reason, '' without one; null when not marked */
	skip: string | null
	/** when the mirror first saw the product on Prom (ISO) */
	firstSeen: string
}

export const ROW_KEYS = [
	'id',
	'name',
	'sku',
	'price',
	'presence',
	'status',
	'image',
	'categoryId',
	'category',
	'groupId',
	'variationGroup',
	'gone',
	'node',
	'source',
	'confidence',
	'fillando',
	'brand',
	'skip',
	'firstSeen'
] as const satisfies readonly (keyof Row)[]

type ProductRow = {
	prom_id: string
	name: string
	sku: string | null
	price: number | null
	presence: string | null
	status: string | null
	main_image: string | null
	category_id: number | null
	category_caption: string | null
	group_id: number | null
	variation_group_id: string | null
	gone: number
	first_seen: string
}

function brands(): Map<string, string> {
	const out = new Map<string, string>()
	const rows = openDb()
		.prepare(`SELECT prom_id, attrs FROM attributes WHERE status = 'ok'`)
		.all() as {
		prom_id: string
		attrs: string
	}[]
	for (const r of rows) {
		const a = (JSON.parse(r.attrs) as PromAttribute[]).find(x => BRAND_ATTRS.includes(x.name))
		if (a?.value) out.set(r.prom_id, a.value)
	}
	return out
}

/** SKU status on Fillando; a published product with an active SKU reads «active». */
function fillando(): Map<string, string> {
	const rows = openDb().prepare('SELECT prom_id, variant_status FROM fillando_status').all() as {
		prom_id: string
		variant_status: string | null
	}[]
	return new Map(rows.map(r => [r.prom_id, r.variant_status ?? 'draft']))
}

export function indexRows(): unknown[][] {
	const products = openDb()
		.prepare(
			`SELECT prom_id, name, sku, price, presence, status, main_image, category_id, category_caption,
				group_id, variation_group_id, gone, first_seen FROM products ORDER BY CAST(prom_id AS INTEGER) DESC`
		)
		.all() as ProductRow[]
	const assignments = loadAssignments()
	const skips = loadSkips()
	const brand = brands()
	const shop = fillando()
	return products.map(p => {
		const a = assignments[p.prom_id]
		const row: Row = {
			id: p.prom_id,
			name: p.name,
			sku: p.sku,
			price: p.price,
			presence: p.presence,
			status: p.status,
			image: p.main_image,
			categoryId: p.category_id,
			category: p.category_caption,
			groupId: p.group_id,
			variationGroup: p.variation_group_id,
			gone: !!p.gone,
			node: a?.node ?? null,
			source: a?.source ?? null,
			confidence: a?.confidence ?? null,
			fillando: shop.get(p.prom_id) ?? null,
			brand: brand.get(p.prom_id) ?? null,
			skip: skips[p.prom_id] ? (skips[p.prom_id].note ?? '') : null,
			firstSeen: p.first_seen
		}
		return ROW_KEYS.map(k => row[k])
	})
}

export function meta() {
	const db = openDb()
	return {
		taxonomy: loadTaxonomy().nodes,
		groups: db.prepare('SELECT id, name, parent_id AS parent FROM prom_groups').all() as {
			id: number
			name: string
			parent: number | null
		}[],
		syncs: db
			.prepare(
				`SELECT kind, max(finished_at) AS at, note FROM sync_log WHERE finished_at IS NOT NULL GROUP BY kind`
			)
			.all() as { kind: string; at: string; note: string }[],
		attrs: db.prepare(`SELECT status, count(*) AS n FROM attributes GROUP BY status`).all() as {
			status: string
			n: number
		}[]
	}
}

export function productDetail(promId: string) {
	const db = openDb()
	const p = db.prepare('SELECT * FROM products WHERE prom_id = ?').get(promId) as
		(ProductRow & Record<string, unknown> & { images: string }) | undefined
	if (!p) return null
	const attrs = db
		.prepare('SELECT status, url, attrs, fetched_at FROM attributes WHERE prom_id = ?')
		.get(promId) as
		{ status: string; url: string | null; attrs: string; fetched_at: string } | undefined
	const shop = db.prepare('SELECT * FROM fillando_status WHERE prom_id = ?').get(promId)
	const siblings = p.variation_group_id
		? (db
				.prepare(
					'SELECT prom_id, name, sku FROM products WHERE variation_group_id = ? AND prom_id != ?'
				)
				.all(p.variation_group_id, promId) as {
				prom_id: string
				name: string
				sku: string | null
			}[])
		: []
	return {
		...p,
		images: JSON.parse(p.images) as string[],
		attributes: attrs ? { ...attrs, attrs: JSON.parse(attrs.attrs) as PromAttribute[] } : null,
		fillando: shop ?? null,
		assignment: loadAssignments()[promId] ?? null,
		skip: loadSkips()[promId] ?? null,
		siblings
	}
}
