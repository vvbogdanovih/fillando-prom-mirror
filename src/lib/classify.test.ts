import { describe, expect, it } from 'vitest'
import { applyRules, classify, compileRules, type ClassifyInput } from './classify'
import type { Rules, TaxNode } from './decisions'

const node = (id: string, parent: string | null = null): TaxNode => ({
	id,
	name: id,
	parent,
	fillando_slug: null,
	planned: true,
	prom_group_id: null
})
const nodes = [
	node('home'),
	node('kitchen', 'home'),
	node('sinks', 'kitchen'),
	node('auto'),
	node('tesla', 'auto')
]
const map = new Map(nodes.map(n => [n.id, n]))
const rules: Rules = {
	keywords: [{ pattern: 'мийк', node: 'sinks' }],
	portal: {
		'1302': { node: 'kitchen', label: 'Кухонные мойки' },
		'9': { node: 'tesla', label: 'Крылья' }
	},
	groups: { '77': { node: 'home', label: 'Все для кухні' } }
}
const p = (over: Partial<ClassifyInput>): ClassifyInput => ({
	prom_id: '1',
	name: 'x',
	name_ru: null,
	category_id: null,
	group_id: null,
	...over
})

describe('classify', () => {
	const kw = compileRules(rules)
	it('agreeing signals on one branch: deepest wins, high', () => {
		const v = classify(
			p({ name: 'Кухонна мийка', category_id: 1302, group_id: 77 }),
			rules,
			kw,
			map
		)
		expect(v).toMatchObject({ node: 'sinks', confidence: 'high' })
	})
	it('portal alone is medium', () => {
		expect(classify(p({ category_id: 1302 }), rules, kw, map)).toMatchObject({
			node: 'kitchen',
			confidence: 'medium'
		})
	})
	it('seller group alone is low', () => {
		expect(classify(p({ group_id: 77 }), rules, kw, map)).toMatchObject({
			node: 'home',
			confidence: 'low'
		})
	})
	it('conflicting branches are low and keep the name signal', () => {
		const v = classify(p({ name: 'Мийка для авто', category_id: 9 }), rules, kw, map)
		expect(v).toMatchObject({ node: 'sinks', confidence: 'low' })
		expect(v?.note).toContain('портал')
	})
	it('a scoped keyword works only inside its portal categories', () => {
		const scoped: Rules = {
			...rules,
			keywords: [{ pattern: 'мийк', node: 'sinks', portals: ['9'] }]
		}
		const k = compileRules(scoped)
		expect(classify(p({ name: 'Мийка', category_id: 1302 }), scoped, k, map)).toMatchObject({
			node: 'kitchen'
		})
		expect(classify(p({ name: 'Мийка', category_id: 9 }), scoped, k, map)?.node).toBe('sinks')
	})
	it('a mixed portal category alone is low', () => {
		const mixed: Rules = {
			...rules,
			portal: { '1302': { node: 'kitchen', label: '', mixed: true } }
		}
		expect(classify(p({ category_id: 1302 }), mixed, kw, map)).toMatchObject({
			node: 'kitchen',
			confidence: 'low'
		})
	})
	it('a split portal rule sends matching names elsewhere', () => {
		const split: Rules = {
			keywords: [],
			groups: {},
			portal: {
				'9': {
					node: 'auto',
					label: 'Бамперы',
					split: { pattern: 'tesla', node: 'tesla', label: 'Tesla' }
				}
			}
		}
		const k = compileRules(split)
		expect(
			classify(p({ name: 'Бампер Tesla Model 3', category_id: 9 }), split, k, map)
		).toMatchObject({ node: 'tesla', confidence: 'medium' })
		expect(
			classify(p({ name: 'Бампер Mercedes W167', category_id: 9 }), split, k, map)
		).toMatchObject({ node: 'auto', confidence: 'medium' })
	})
	it('a list of splits: the first match wins, no match keeps the default', () => {
		const split: Rules = {
			keywords: [],
			groups: {},
			portal: {
				'9': {
					node: 'auto',
					label: 'Кабели',
					split: [
						{ pattern: 'hdmi', node: 'tesla', label: 'відео' },
						{ pattern: 'jack|hdmi', node: 'kitchen', label: 'аудіо' }
					]
				}
			}
		}
		const k = compileRules(split)
		const at = (name: string) => classify(p({ name, category_id: 9 }), split, k, map)?.node
		expect(at('Кабель HDMI - jack')).toBe('tesla')
		expect(at('Кабель jack 3.5')).toBe('kitchen')
		expect(at('Кабель Type-C')).toBe('auto')
	})
	it('no signal → null', () => {
		expect(classify(p({ category_id: 5 }), rules, kw, map)).toBeNull()
	})
})

describe('applyRules', () => {
	it('never touches owner or claude decisions and drops stale rule ones', () => {
		const current = {
			a: { node: 'auto', source: 'owner' as const, confidence: 'high' as const, at: 't' },
			b: { node: 'auto', source: 'claude' as const, confidence: 'medium' as const, at: 't' },
			c: { node: 'auto', source: 'rule' as const, confidence: 'medium' as const, at: 't' }
		}
		const products = [
			p({ prom_id: 'a', category_id: 1302 }),
			p({ prom_id: 'b', category_id: 1302 }),
			p({ prom_id: 'c' }),
			p({ prom_id: 'd', category_id: 1302 })
		]
		const { next, counts } = applyRules(products, rules, nodes, current, 'now')
		expect(next.a.node).toBe('auto')
		expect(next.b.node).toBe('auto')
		expect(next.c).toBeUndefined()
		expect(next.d).toMatchObject({ node: 'kitchen', source: 'rule' })
		expect(counts).toMatchObject({ kept: 2, assigned: 1, unassigned: 1 })
	})
})
