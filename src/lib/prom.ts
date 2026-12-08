import { env } from './env'

/**
 * Prom: the seller API (my.prom.ua, Bearer key) for products and groups, and the public product page
 * for attributes, which the API does not return. Read-only: this repo never writes to Prom.
 * Ported from fillando-meta .claude/skills/prom-import/scripts/fetch_prom.py.
 */
const API = 'https://my.prom.ua/api/v1'
const PAGE_UA = 'Mozilla/5.0'

export type PromProduct = {
	id: number | string
	name: string
	name_multilang?: { uk?: string; ru?: string }
	description?: string
	description_multilang?: { uk?: string; ru?: string }
	sku?: string | null
	price?: number | null
	currency?: string
	presence?: string
	status?: string
	in_stock?: boolean
	quantity_in_stock?: number | null
	category?: { id: number; caption: string } | null
	group?: { id: number; name: string; name_multilang?: { uk?: string } } | null
	main_image?: string | null
	images?: { id: number; url: string; thumbnail_url?: string }[]
	keywords?: string | null
	variation_group_id?: number | string | null
	variation_base_id?: number | string | null
	date_modified?: string
}

export type PromGroup = {
	id: number
	name: string
	name_multilang?: { uk?: string }
	parent_group_id: number | null
}

export type PromAttribute = { group: string | null; name: string; value: string }

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

class PromAnswer extends Error {}

async function api<T>(path: string): Promise<T> {
	const key = env('PROM_API_KEY')
	let last: unknown
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			const res = await fetch(API + path, {
				headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
				signal: AbortSignal.timeout(60_000)
			})
			if (res.ok) return (await res.json()) as T
			// A 4xx is Prom's answer, not a hiccup: no retry. Messages never carry the key.
			if (res.status < 500 && res.status !== 429)
				throw new PromAnswer(`Prom ${path} → ${res.status}`)
			last = new Error(`Prom ${path} → ${res.status}`)
		} catch (e) {
			if (e instanceof PromAnswer) throw e
			last = e
		}
		await sleep(2000 * (attempt + 1))
	}
	throw last
}

/**
 * All seller products, newest first; Prom pages by `last_id` (ids below it). A page can hold fewer
 * than `limit` products in the middle of the list, so only an empty page means the end.
 */
export async function* listProducts(limit = Infinity): AsyncGenerator<PromProduct[]> {
	let lastId: bigint | null = null
	let seen = 0
	while (seen < limit) {
		const q: string = `?limit=100${lastId ? `&last_id=${lastId}` : ''}`
		const page: { products: PromProduct[] } = await api(`/products/list${q}`)
		if (!page.products.length) return
		const min = page.products.reduce(
			(m, p) => (BigInt(p.id) < m ? BigInt(p.id) : m),
			BigInt(page.products[0].id)
		)
		if (lastId !== null && min >= lastId)
			throw new Error(`Prom: last_id ${lastId} не зменшується`)
		const products = page.products.slice(0, limit - seen)
		yield products
		seen += products.length
		lastId = min
		await sleep(300)
	}
}

export async function listGroups(): Promise<PromGroup[]> {
	const out: PromGroup[] = []
	let lastId: number | null = null
	for (;;) {
		const page: { groups: PromGroup[] } = await api(
			`/groups/list?limit=100${lastId ? `&last_id=${lastId}` : ''}`
		)
		if (!page.groups.length) return out
		const min = Math.min(...page.groups.map(g => g.id))
		if (lastId !== null && min >= lastId)
			throw new Error(`Prom: last_id груп ${lastId} не зменшується`)
		out.push(...page.groups)
		lastId = min
		await sleep(300)
	}
}

/** Prom CDN serves the largest available size for any `_wN_hN_` token. */
export function imageSize(url: string, size: number) {
	return url.replace(/_w\d+_h\d+_/, `_w${size}_h${size}_`)
}

/**
 * Parse a JSON value starting at `start`, tolerating raw control characters inside strings
 * (Apollo state on Prom pages has them; Python used JSONDecoder(strict=False)).
 */
export function decodeJsonAt(text: string, start: number): unknown {
	let depth = 0
	let inString = false
	let out = ''
	for (let i = start; i < text.length; i++) {
		const ch = text[i]
		if (inString) {
			if (ch === '\\') {
				out += ch + text[i + 1]
				i++
				continue
			}
			if (ch === '"') inString = false
			const code = ch.charCodeAt(0)
			out += code < 0x20 ? '\\u' + code.toString(16).padStart(4, '0') : ch
			continue
		}
		out += ch
		if (ch === '"') inString = true
		else if (ch === '{' || ch === '[') depth++
		else if (ch === '}' || ch === ']') {
			depth--
			if (depth === 0) return JSON.parse(out)
		}
	}
	throw new Error('unterminated JSON')
}

type Ref = { __ref: string }
type ApolloState = Record<string, Record<string, unknown>> & { ROOT_QUERY: Record<string, unknown> }

/** Attributes from a product page's Apollo state. Several `product({"id":…})` keys exist; only one has `attributes`. */
export function parseAttributes(html: string, promId: string): PromAttribute[] {
	const i = html.indexOf('window.ApolloCacheState')
	if (i < 0) throw new Error('no ApolloCacheState')
	const state = decodeJsonAt(html, html.indexOf('{', i)) as ApolloState
	const rq = state.ROOT_QUERY
	const key = Object.keys(rq).find(
		k =>
			k.startsWith('product(') &&
			k.includes(`"id":${promId}`) &&
			typeof rq[k] === 'object' &&
			rq[k] !== null &&
			'attributes' in (rq[k] as object)
	)
	if (!key) return []
	const product = rq[key] as {
		attributes?: { group?: string; name: string; values?: unknown[] }[]
	}
	return (product.attributes ?? []).map(a => {
		const texts = (a.values ?? []).map(v => {
			const obj = (
				v && typeof v === 'object' && '__ref' in v ? state[(v as Ref).__ref] : v
			) as Record<string, unknown> | string | null
			if (obj && typeof obj === 'object')
				return String(obj.value ?? obj.name ?? obj.title ?? '')
			return obj == null ? '' : String(obj)
		})
		return { group: a.group ?? null, name: a.name, value: texts.filter(Boolean).join(', ') }
	})
}

export type PageResult =
	| { status: 'ok'; url: string; attrs: PromAttribute[] }
	| { status: 'not_found'; url: string | null }
	| { status: 'failed'; error: string }

/** `prom.ua/p{ID}.html` is 404; `/ua/p{ID}-x.html` redirects to the canonical page. */
export async function fetchPageAttributes(promId: string): Promise<PageResult> {
	try {
		const res = await fetch(`https://prom.ua/ua/p${promId}-x.html`, {
			headers: { 'User-Agent': PAGE_UA, 'Accept-Language': 'uk' },
			redirect: 'follow',
			signal: AbortSignal.timeout(45_000)
		})
		if (res.status === 404) return { status: 'not_found', url: res.url }
		if (!res.ok) return { status: 'failed', error: `HTTP ${res.status}` }
		return { status: 'ok', url: res.url, attrs: parseAttributes(await res.text(), promId) }
	} catch (e) {
		return { status: 'failed', error: e instanceof Error ? e.message : String(e) }
	}
}
