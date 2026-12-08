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
	brand: string
}

export const EMPTY_FILTERS: Filters = {
	q: '',
	display: 'all',
	presence: 'all',
	fillando: 'all',
	source: 'all',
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

export function matches(r: Row, f: Filters, q: string[]): boolean {
	if (f.display === 'on_display' && r.status !== 'on_display') return false
	if (f.display === 'hidden' && r.status === 'on_display') return false
	if (f.presence === 'available' && r.presence !== 'available' && r.presence !== 'order')
		return false
	if (f.presence === 'not_available' && (r.presence === 'available' || r.presence === 'order'))
		return false
	if (f.fillando === 'on' && !r.fillando) return false
	if (f.fillando === 'off' && r.fillando) return false
	if (f.source !== 'all' && r.source !== f.source) return false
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
