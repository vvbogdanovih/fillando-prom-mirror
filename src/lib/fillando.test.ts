import { describe, expect, it } from 'vitest'
import { mergeVariants } from './fillando'

describe('mergeVariants', () => {
	it('takes prom_id from details.variants by variant id', () => {
		const p = mergeVariants({
			product_id: 'p1',
			published: true,
			variants: [
				{ id: 'a', sku: 'FIL-1', status: 'active' },
				{ id: 'b', sku: 'FIL-2', status: 'draft' }
			],
			details: {
				variants: [
					{ id: 'b', prom_id: '222', vendor_product_sku: 'NPLA-2' },
					{ id: 'a', prom_id: '111', vendor_product_sku: null }
				]
			}
		})
		expect(p.variants).toEqual([
			{ sku: 'FIL-1', status: 'active', prom_id: '111', vendor_product_sku: null },
			{ sku: 'FIL-2', status: 'draft', prom_id: '222', vendor_product_sku: 'NPLA-2' }
		])
	})
})
