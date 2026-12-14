import { openDb } from './db'
import {
	loadAssignments,
	loadSkips,
	loadTaxonomy,
	saveAssignments,
	saveSkips,
	saveTaxonomy,
	type TaxNode
} from './decisions'

export class UserError extends Error {}

const TRANSLIT: Record<string, string> = {
	а: 'a',
	б: 'b',
	в: 'v',
	г: 'h',
	ґ: 'g',
	д: 'd',
	е: 'e',
	є: 'ie',
	ж: 'zh',
	з: 'z',
	и: 'y',
	і: 'i',
	ї: 'i',
	й: 'i',
	к: 'k',
	л: 'l',
	м: 'm',
	н: 'n',
	о: 'o',
	п: 'p',
	р: 'r',
	с: 's',
	т: 't',
	у: 'u',
	ф: 'f',
	х: 'kh',
	ц: 'ts',
	ч: 'ch',
	ш: 'sh',
	щ: 'shch',
	ь: '',
	ю: 'iu',
	я: 'ia',
	ы: 'y',
	э: 'e',
	ё: 'io',
	ъ: ''
}

export function slugify(name: string) {
	return (
		name
			.toLowerCase()
			.split('')
			.map(c => TRANSLIT[c] ?? c)
			.join('')
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 60) || 'node'
	)
}

/** Owner moves products: always `source: owner`, rules and Claude never override it. */
export function assign(promIds: string[], node: string | null) {
	const tax = loadTaxonomy()
	if (node && !tax.nodes.some(n => n.id === node)) throw new UserError(`Немає вузла ${node}`)
	const a = loadAssignments()
	const at = new Date().toISOString()
	for (const id of promIds) {
		if (node === null) delete a[id]
		else a[id] = { node, source: 'owner', confidence: 'high', at }
	}
	saveAssignments(a)
	return { updated: promIds.length }
}

/** Owner marks products «не виставляти» (skip) or takes the mark back; the layout is untouched. */
export function setSkip(promIds: string[], skip: boolean, note?: string) {
	const s = loadSkips()
	const at = new Date().toISOString()
	const text = note?.trim()
	for (const id of promIds) {
		if (!skip) delete s[id]
		else s[id] = text ? { note: text, at } : { at }
	}
	saveSkips(s)
	return { updated: promIds.length }
}

export function createNode(input: {
	name: string
	parent: string | null
	fillando_slug?: string | null
	planned?: boolean
}) {
	const name = input.name.trim()
	if (!name) throw new UserError('Порожня назва')
	const tax = loadTaxonomy()
	if (input.parent && !tax.nodes.some(n => n.id === input.parent))
		throw new UserError('Немає батьківського вузла')
	let id = input.fillando_slug || slugify(name)
	for (let i = 2; tax.nodes.some(n => n.id === id); i++) id = `${slugify(name)}-${i}`
	const node: TaxNode = {
		id,
		name,
		parent: input.parent,
		fillando_slug: input.fillando_slug ?? null,
		planned: input.planned ?? !input.fillando_slug,
		prom_group_id: null
	}
	tax.nodes.push(node)
	saveTaxonomy(tax)
	return node
}

export function updateNode(
	id: string,
	patch: { name?: string; parent?: string | null; planned?: boolean }
) {
	const tax = loadTaxonomy()
	const node = tax.nodes.find(n => n.id === id)
	if (!node) throw new UserError(`Немає вузла ${id}`)
	if (patch.name !== undefined) {
		if (!patch.name.trim()) throw new UserError('Порожня назва')
		node.name = patch.name.trim()
	}
	if (patch.parent !== undefined) {
		if (patch.parent && !tax.nodes.some(n => n.id === patch.parent))
			throw new UserError('Немає батьківського вузла')
		for (let p = patch.parent; p; p = tax.nodes.find(n => n.id === p)?.parent ?? null)
			if (p === id) throw new UserError('Вузол не можна перенести всередину самого себе')
		node.parent = patch.parent
	}
	if (patch.planned !== undefined) node.planned = patch.planned
	saveTaxonomy(tax)
	return node
}

export function deleteNode(id: string) {
	const tax = loadTaxonomy()
	if (tax.nodes.some(n => n.parent === id)) throw new UserError('У вузла є підкатегорії')
	const used = Object.values(loadAssignments()).filter(a => a.node === id).length
	if (used) throw new UserError(`У вузлі ${used} товарів — спершу перенесіть їх`)
	tax.nodes = tax.nodes.filter(n => n.id !== id)
	saveTaxonomy(tax)
	return { deleted: id }
}
