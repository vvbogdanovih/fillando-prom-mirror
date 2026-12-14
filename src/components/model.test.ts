import { describe, expect, it } from 'vitest'
import { EMPTY_FILTERS, isPending, listedNodes, matches, newSince, type Row } from './model'

const row = (o: Partial<Row>): Row => ({
	id: '1',
	name: 'Товар',
	sku: null,
	price: 100,
	presence: 'available',
	status: 'on_display',
	image: null,
	categoryId: null,
	category: null,
	groupId: null,
	variationGroup: null,
	gone: false,
	node: 'avr',
	source: 'rule',
	confidence: 'high',
	fillando: null,
	brand: null,
	skip: null,
	firstSeen: '2026-12-08T08:37:26.041Z',
	...o
})

describe('pending', () => {
	const rows = [
		row({ id: 'on', fillando: 'active' }),
		row({ id: 'new' }),
		row({ id: 'skipped', skip: 'не моє' }),
		row({ id: 'skipped-no-note', skip: '' }),
		row({ id: 'gone', gone: true }),
		row({ id: 'other-node', node: 'tents' }),
		row({ id: 'unassigned', node: null })
	]
	const listed = listedNodes(rows)

	it('a category is listed once one of its products is on Fillando', () => {
		expect([...listed]).toEqual(['avr'])
	})

	it('waits: not on Fillando, not skipped, not gone, in a listed category', () => {
		expect(rows.filter(r => isPending(r, listed)).map(r => r.id)).toEqual(['new'])
	})

	it('the decision filter shows pending or skipped products', () => {
		const ids = (decision: 'pending' | 'skip') =>
			rows.filter(r => matches(r, { ...EMPTY_FILTERS, decision }, [], listed)).map(r => r.id)
		expect(ids('pending')).toEqual(['new'])
		expect(ids('skip')).toEqual(['skipped', 'skipped-no-note'])
	})
})

describe('newSince', () => {
	it('is a day after the first sync stamp', () => {
		const at = newSince([
			row({ firstSeen: '2026-12-08T08:37:26.041Z' }),
			row({ firstSeen: '2026-12-15T10:00:00.000Z' })
		])
		expect(new Date(at).toISOString()).toBe('2026-12-09T08:37:26.041Z')
	})
})
