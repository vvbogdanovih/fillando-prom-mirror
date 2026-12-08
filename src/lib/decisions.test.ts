import { describe, expect, it } from 'vitest'
import { lineMap, validate, type TaxNode } from './decisions'

const n = (id: string, parent: string | null): TaxNode => ({
	id,
	name: id,
	parent,
	fillando_slug: null,
	planned: true,
	prom_group_id: null
})

describe('lineMap', () => {
	it('one sorted entry per line and parses back', () => {
		const text = lineMap({ '10': { a: 1 }, '9': { a: 2 } })
		expect(text.split('\n')[1]).toContain('"9"')
		expect(JSON.parse(text)).toEqual({ '9': { a: 2 }, '10': { a: 1 } })
	})
})

describe('validate', () => {
	it('finds missing parents, cycles, unknown nodes and bad regex', () => {
		const out = validate(
			{ nodes: [n('a', 'b'), n('b', 'a'), n('c', 'zzz')] },
			{
				keywords: [{ pattern: '(', node: 'a' }],
				portal: { '1': { node: 'nope', label: '' } },
				groups: {}
			},
			{ '5': { node: 'gone', source: 'rule', confidence: 'low', at: '' } }
		)
		expect(out.join('\n')).toMatch(/немає батька zzz/)
		expect(out.join('\n')).toMatch(/цикл/)
		expect(out.join('\n')).toMatch(/неправильний regex/)
		expect(out.join('\n')).toMatch(/портал 1: немає вузла nope/)
		expect(out.join('\n')).toMatch(/товар 5: немає вузла gone/)
	})
})
