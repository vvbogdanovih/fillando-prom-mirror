import fs from 'node:fs'
import path from 'node:path'
import { openDb } from './db'
import {
	loadAssignments,
	loadTaxonomy,
	saveAssignments,
	saveTaxonomy,
	type TaxNode
} from './decisions'
import { RAW_DIR } from './env'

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

/**
 * A prom-import batch: <meta>/tmp/products/_raw/<name>/rows.json ([n, name, sku, prom_id]) plus
 * mirror_hints.json (the node and its Fillando category for batch_table.py init). Never overwrites.
 */
export function createBatch(name: string, promIds: string[]) {
	const clean = name.trim()
	if (
		!clean ||
		/[/\\]/.test(clean) ||
		clean.startsWith('.') ||
		clean.startsWith('_') ||
		clean.length > 80
	)
		throw new UserError('Назва партії: без «/», не з «.» чи «_», до 80 символів')
	if (!promIds.length) throw new UserError('Не вибрано товарів')
	const dir = path.join(RAW_DIR, clean)
	if (fs.existsSync(dir)) throw new UserError(`Партія «${clean}» вже є: ${dir}`)
	const db = openDb()
	const get = db.prepare('SELECT prom_id, name, sku FROM products WHERE prom_id = ?')
	const tax = new Map(loadTaxonomy().nodes.map(n => [n.id, n]))
	const assignments = loadAssignments()
	const onShop = new Set(
		(db.prepare('SELECT prom_id FROM fillando_status').all() as { prom_id: string }[]).map(
			r => r.prom_id
		)
	)
	const rows: [number, string, string, string][] = []
	const hints: Record<
		string,
		{
			node: string | null
			node_name: string | null
			fillando_slug: string | null
			planned: boolean
		}
	> = {}
	const warnings: string[] = []
	for (const id of [...new Set(promIds)]) {
		const p = get.get(id) as { prom_id: string; name: string; sku: string | null } | undefined
		if (!p) throw new UserError(`Немає товару ${id} у кеші`)
		rows.push([rows.length + 1, p.name, p.sku ?? '', p.prom_id])
		const node = assignments[id] ? tax.get(assignments[id].node) : undefined
		hints[id] = {
			node: node?.id ?? null,
			node_name: node?.name ?? null,
			fillando_slug: node?.fillando_slug ?? null,
			planned: node?.planned ?? false
		}
		if (onShop.has(id)) warnings.push(`${p.sku || id}: уже є на Fillando`)
	}
	fs.mkdirSync(dir, { recursive: true })
	fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify(rows, null, 1) + '\n')
	fs.writeFileSync(path.join(dir, 'mirror_hints.json'), JSON.stringify(hints, null, 1) + '\n')
	return { dir, count: rows.length, warnings }
}
