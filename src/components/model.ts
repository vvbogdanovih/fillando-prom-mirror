import type { Row } from '@/lib/queries'
import type { TaxNode } from '@/lib/decisions'

export type { Row, TaxNode }
export type Group = { id: number; name: string; parent: number | null }
export type Meta = {
	taxonomy: TaxNode[]
	groups: Group[]
	syncs: { kind: string; at: string; note: string }[]
	attrs: { status: string; n: number }[]
}

export const SPECIAL = {
	all: '__all',
	unassigned: '__unassigned',
	doubtful: '__doubtful',
	gone: '__gone',
	selected: '__selected'
} as const

export type Filters = {
	q: string
	display: 'all' | 'on_display' | 'hidden'
	presence: 'all' | 'available' | 'not_available'
	fillando: 'all' | 'on' | 'off'
	source: 'all' | 'rule' | 'claude' | 'owner'
	/** pending: in a category already on Fillando, not there yet and not marked «не виставляти» */
	decision: 'all' | 'pending' | 'skip'
	brand: string
}

export const EMPTY_FILTERS: Filters = {
	q: '',
	display: 'all',
	presence: 'all',
	fillando: 'all',
	source: 'all',
	decision: 'all',
	brand: ''
}

export const STATUS: Record<string, string> = {
	on_display: 'на вітрині',
	not_on_display: 'прихований',
	draft: 'чернетка',
	deleted: 'видалений',
	editing_required: 'потребує правок',
	approval_pending: 'на модерації'
}

export const PRESENCE: Record<string, string> = {
	available: 'в наявності',
	not_available: 'немає',
	order: 'під замовлення',
	service: 'послуга',
	waiting: 'очікується'
}

export const FILLANDO: Record<string, string> = {
	active: 'на Fillando',
	draft: 'чернетка Fillando',
	archived: 'архів Fillando',
	created: 'є на Fillando'
}

export function decode(keys: readonly string[], rows: unknown[][]): Row[] {
	return rows.map(r => Object.fromEntries(keys.map((k, i) => [k, r[i]])) as Row)
}

/** Tree nodes that already hold a product on Fillando: the categories the shop already sells. */
export function listedNodes(rows: Row[]): Set<string> {
	const out = new Set<string>()
	for (const r of rows) if (r.node && r.fillando) out.add(r.node)
	return out
}

/**
 * Waits for the owner's decision: still on Prom, not on Fillando, not marked «не виставляти», and in a
 * category the shop already sells — a new product in a group that is already listed, or one left over.
 */
export const isPending = (r: Row, listed: Set<string>) =>
	!r.gone && !r.fillando && r.skip === null && !!r.node && listed.has(r.node)

/**
 * The mirror's first full sync stamped every product with the same first_seen; anything seen later
 * than a day after the earliest stamp appeared on Prom since — «нове».
 */
export function newSince(rows: Row[]): number {
	let min = Infinity
	for (const r of rows) min = Math.min(min, Date.parse(r.firstSeen))
	return min + 24 * 3600 * 1000
}

export function matches(r: Row, f: Filters, q: string[], listed: Set<string>): boolean {
	if (f.display === 'on_display' && r.status !== 'on_display') return false
	if (f.display === 'hidden' && r.status === 'on_display') return false
	if (f.presence === 'available' && r.presence !== 'available' && r.presence !== 'order')
		return false
	if (f.presence === 'not_available' && (r.presence === 'available' || r.presence === 'order'))
		return false
	if (f.fillando === 'on' && !r.fillando) return false
	if (f.fillando === 'off' && r.fillando) return false
	if (f.source !== 'all' && r.source !== f.source) return false
	if (f.decision === 'pending' && !isPending(r, listed)) return false
	if (f.decision === 'skip' && r.skip === null) return false
	if (f.brand && r.brand !== f.brand) return false
	if (q.length) {
		const hay = `${r.name} ${r.sku ?? ''} ${r.id} ${r.brand ?? ''}`.toLowerCase()
		if (!q.every(w => hay.includes(w))) return false
	}
	return true
}

export const uah = (n: number | null) =>
	n == null ? '—' : n.toLocaleString('uk-UA', { maximumFractionDigits: 2 }) + ' ₴'

export const thumb = (url: string | null, size = 200) =>
	url ? url.replace(/_w\d+_h\d+_/, `_w${size}_h${size}_`) : null

export async function api<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
	const res = await fetch(url, {
		method: init?.method ?? 'GET',
		headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
		body: init?.body !== undefined ? JSON.stringify(init.body) : undefined
	})
	const data = await res.json()
	if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
	return data as T
}
