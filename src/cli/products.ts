import { openDb } from '../lib/db'
import type { ClassifyInput } from '../lib/classify'

export type ProductLite = ClassifyInput & {
	sku: string | null
	category_caption: string | null
	group_name: string | null
	status: string | null
	gone: number
}

export function allProducts(): ProductLite[] {
	return openDb()
		.prepare(
			`SELECT prom_id, name, name_ru, sku, category_id, category_caption, group_id, group_name, status, gone
			FROM products ORDER BY CAST(prom_id AS INTEGER) DESC`
		)
		.all() as ProductLite[]
}
