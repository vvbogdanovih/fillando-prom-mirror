/**
 * yarn classify:import <map.json> [...] [--dry-run]
 * Turns Claude's portal-category mapping into data/: creates proposed leaves and writes rules.
 *
 * File format: {"map": [{"portal": 30807, "target": "<node id> | new:<parent id>/<Name>", "mixed"?: bool, "note"?: str}],
 *               "keywords"?: [{"pattern": "<regex>", "target": "...", "note"?: str}]}
 * The same "new:parent/Name" (case-insensitive) is one leaf across all files. Existing portal rules are
 * replaced only for the portals in the files; keyword rules are appended unless the pattern exists and are
 * scoped to the file's mixed portals unless they carry `portals` or `global: true`.
 */
import fs from 'node:fs'
import { openDb } from '../lib/db'
import {
	loadAssignments,
	loadRules,
	loadTaxonomy,
	saveRules,
	saveTaxonomy,
	validate,
	type TaxNode
} from '../lib/decisions'
import { slugify } from '../lib/mutations'
import { args } from './args'

type MapFile = {
	map: { portal: number | null; target: string | null; mixed?: boolean; note?: string }[]
	keywords?: {
		pattern: string
		target: string
		note?: string
		portals?: (string | number)[]
		global?: boolean
	}[]
}

const cli = args()
if (!cli.rest.length) {
	console.error('Використання: yarn classify:import <map.json> [...] [--dry-run]')
	process.exit(1)
}
const files = cli.rest.map(f => JSON.parse(fs.readFileSync(f, 'utf8')) as MapFile)
const tax = loadTaxonomy()
const rules = loadRules()
const ids = new Set(tax.nodes.map(n => n.id))
const created = new Map<string, TaxNode>()
const problems: string[] = []

const norm = (s: string) => s.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ')

function resolve(target: string | null): string | null {
	if (!target) return null
	if (!target.startsWith('new:')) {
		if (!ids.has(target)) problems.push(`немає вузла ${target}`)
		return target
	}
	const body = target.slice(4)
	const slash = body.indexOf('/')
	const parent = body.slice(0, slash)
	const name = body.slice(slash + 1).trim()
	if (slash < 1 || !name) {
		problems.push(`не розібрати ${target}`)
		return null
	}
	if (!ids.has(parent)) {
		problems.push(`${target}: немає батька ${parent}`)
		return null
	}
	const key = `${parent}/${norm(name)}`
	const have =
		created.get(key) ?? tax.nodes.find(n => n.parent === parent && norm(n.name) === norm(name))
	if (have) return have.id
	let id = slugify(name)
	for (let i = 2; ids.has(id); i++) id = `${slugify(name)}-${i}`
	const node: TaxNode = {
		id,
		name: name[0].toUpperCase() + name.slice(1),
		parent,
		fillando_slug: null,
		planned: true,
		prom_group_id: null
	}
	tax.nodes.push(node)
	ids.add(id)
	created.set(key, node)
	return id
}

const captions = new Map(
	(
		openDb().prepare('SELECT DISTINCT category_id, category_caption FROM products').all() as {
			category_id: number | null
			category_caption: string | null
		}[]
	).map(r => [String(r.category_id), r.category_caption ?? ''])
)
let portals = 0
let mixed = 0
for (const f of files) {
	for (const m of f.map) {
		const node = resolve(m.target)
		if (!node || m.portal == null) continue
		rules.portal[String(m.portal)] = {
			node,
			label: captions.get(String(m.portal)) ?? '',
			...(m.mixed ? { mixed: true } : {}),
			...(m.note ? { note: m.note } : {})
		}
		portals++
		if (m.mixed) mixed++
	}
	// A file's keyword rules are written for its mixed categories: scope them there unless the rule says otherwise
	const mixedPortals = f.map.filter(m => m.mixed && m.portal != null).map(m => String(m.portal))
	for (const k of f.keywords ?? []) {
		if (rules.keywords.some(x => x.pattern === k.pattern)) continue
		const node = resolve(k.target)
		const portals = k.portals ?? (k.global ? undefined : mixedPortals)
		if (node)
			rules.keywords.push({
				pattern: k.pattern,
				node,
				...(portals ? { portals: portals.map(String) } : {}),
				...(k.note ? { note: k.note } : {})
			})
	}
}
problems.push(...validate(tax, rules, loadAssignments()))
if (problems.length) {
	console.error('Помилки, нічого не записано:\n  ' + [...new Set(problems)].join('\n  '))
	process.exit(1)
}
if (!cli.has('dry-run')) {
	saveTaxonomy(tax)
	saveRules(rules)
}
console.log(
	`${cli.has('dry-run') ? '(без запису) ' : ''}правил порталу: ${portals} (змішаних ${mixed}); нових листків: ${created.size}; слів: ${rules.keywords.length}`
)
for (const n of created.values()) console.log(`  + ${n.parent} / ${n.name}  [${n.id}]`)
