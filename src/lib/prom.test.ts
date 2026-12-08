import { describe, expect, it } from 'vitest'
import { decodeJsonAt, imageSize, parseAttributes } from './prom'

describe('decodeJsonAt', () => {
	it('tolerates raw control characters inside strings and stops at the end of the value', () => {
		const text = 'x = {"a": "line\tone\nline two", "b": [1, {"c": "}"}]}; trailing { junk'
		expect(decodeJsonAt(text, text.indexOf('{'))).toEqual({
			a: 'line\tone\nline two',
			b: [1, { c: '}' }]
		})
	})
})

describe('parseAttributes', () => {
	it('reads the product key that has attributes and resolves refs', () => {
		const state = {
			ROOT_QUERY: {
				'product({"id":42,"short":true})': { name: 'no attrs' },
				'product({"id":42})': {
					attributes: [
						{ group: 'Основні', name: 'Виробник', values: [{ __ref: 'V:1' }] },
						{
							group: null,
							name: 'Колір',
							values: [{ value: 'Білий' }, { value: 'Сірий' }]
						}
					]
				}
			},
			'V:1': { name: 'TOMZN' }
		}
		const html = `<script>window.ApolloCacheState = ${JSON.stringify(state)};</script>`
		expect(parseAttributes(html, '42')).toEqual([
			{ group: 'Основні', name: 'Виробник', value: 'TOMZN' },
			{ group: null, name: 'Колір', value: 'Білий, Сірий' }
		])
	})
})

describe('imageSize', () => {
	it('rewrites the CDN size token', () => {
		expect(imageSize('https://images.prom.ua/1_w200_h200_x.jpg', 640)).toBe(
			'https://images.prom.ua/1_w640_h640_x.jpg'
		)
	})
})
