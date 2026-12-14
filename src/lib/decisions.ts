import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from './env'

/**
 * Decisions: the tree, the rules and where each product goes. Committed to git (data/), so every
 * change has history. Prom syncs never touch these files.
 */

export type TaxNode = {
	id: string
	name: string
	parent: string | null
	/** an existing Fillando category; null for a planned one or a pure grouping node */
	fillando_slug: string | null
	/** proposed category the shop does not have yet; becomes real through prom-import step 4 */
	planned: boolean
	/** task 1 (later): the Prom group this node maps to */
	prom_group_id: number | null
	note?: string
}

export type Taxonomy = { nodes: TaxNode[] }

export type KeywordRule = {
	pattern: string
	node: string
	/** only for products of these portal categories (a mixed category); absent = every product */
	portals?: string[]
	note?: string
}
export type Split = { pattern: string; node: string; label: string }

export function splits(m: MapRule): Split[] {
	return m.split ? (Array.isArray(m.split) ? m.split : [m.split]) : []
}

export type MapRule = {
	node: string
	label: string
	/** the portal category holds several product types: a verdict from it alone is doubtful */
	mixed?: boolean
	/**
	 * products whose name matches go to split.node instead (e.g. Tesla parts in a generic car category);
	 * a list is tried in order, the first match wins
	 */
	split?: Split | Split[]
	note?: string
}

export type Rules = {
	/** checked in order against the product name (uk and ru), case-insensitive regex */
	keywords: KeywordRule[]
	/** Prom portal category id → node */
	portal: Record<string, MapRule>
	/** seller group id → node; only groups that mean something («Новинки» does not) */
	groups: Record<string, MapRule>
}

export type Source = 'rule' | 'claude' | 'owner'
export type Confidence = 'high' | 'medium' | 'low'
export type Assignment = {
	node: string
	source: Source
	confidence: Confidence
	note?: string
	at: string
}
export type Assignments = Record<string, Assignment>

/**
 * Products the owner decided not to list on Fillando (owner, 2026-12-14), with an optional reason.
 * Separate from the layout: a skipped product keeps its node, so the tree still tells what it is.
 */
export type Skip = { note?: string; at: string }
export type Skips = Record<string, Skip>

const FILES = {
	taxonomy: path.join(DATA_DIR, 'taxonomy.json'),
	rules: path.join(DATA_DIR, 'rules.json'),
	assignments: path.join(DATA_DIR, 'assignments.json'),
	skips: path.join(DATA_DIR, 'skips.json')
}

const EMPTY = {
	taxonomy: (): Taxonomy => ({ nodes: [] }),
	rules: (): Rules => ({ keywords: [], portal: {}, groups: {} }),
	assignments: (): Assignments => ({}),
	skips: (): Skips => ({})
}

function read<T>(file: string, empty: () => T): T {
	if (!fs.existsSync(file)) return empty()
	return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

/** Write to a temp file and rename: a crash never leaves half a file. */
function write(file: string, text: string) {
	fs.mkdirSync(path.dirname(file), { recursive: true })
	const tmp = `${file}.${process.pid}.tmp`
	fs.writeFileSync(tmp, text)
	fs.renameSync(tmp, file)
}

/** One entry per line, keys sorted: small, readable git diffs for a 10 000-entry map. */
export function lineMap(map: Record<string, unknown>): string {
	const keys = Object.keys(map).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
	if (!keys.length) return '{}'
	return (
		'{\n' +
		keys.map(k => `\t${JSON.stringify(k)}: ${JSON.stringify(map[k])}`).join(',\n') +
		'\n}'
	)
}

export const loadTaxonomy = () => read(FILES.taxonomy, EMPTY.taxonomy)
export const loadRules = () => read(FILES.rules, EMPTY.rules)
export const loadAssignments = () => read(FILES.assignments, EMPTY.assignments)
export const loadSkips = () => read(FILES.skips, EMPTY.skips)

export function saveTaxonomy(t: Taxonomy) {
	write(
		FILES.taxonomy,
		'{\n\t"nodes": [\n' +
			t.nodes.map(n => '\t\t' + JSON.stringify(n)).join(',\n') +
			'\n\t]\n}\n'
	)
}

export function saveRules(r: Rules) {
	const indent = (s: string) => s.replace(/\n/g, '\n\t')
	write(
		FILES.rules,
		'{\n\t"keywords": [\n' +
			r.keywords.map(k => '\t\t' + JSON.stringify(k)).join(',\n') +
			'\n\t],\n\t"portal": ' +
			indent(lineMap(r.portal)) +
			',\n\t"groups": ' +
			indent(lineMap(r.groups)) +
			'\n}\n'
	)
}

export function saveAssignments(a: Assignments) {
	write(FILES.assignments, lineMap(a) + '\n')
}

export function saveSkips(s: Skips) {
	write(FILES.skips, lineMap(s) + '\n')
}

/** Problems that make the files inconsistent; empty when all is well. */
export function validate(t: Taxonomy, r: Rules, a: Assignments): string[] {
	const ids = new Set<string>()
	const out: string[] = []
	for (const n of t.nodes) {
		if (ids.has(n.id)) out.push(`вузол ${n.id} повторюється`)
		ids.add(n.id)
	}
	for (const n of t.nodes)
		if (n.parent && !ids.has(n.parent)) out.push(`вузол ${n.id}: немає батька ${n.parent}`)
	for (const n of t.nodes) {
		const seen = new Set<string>()
		for (let p: string | null = n.id; p; p = t.nodes.find(x => x.id === p)?.parent ?? null) {
			if (seen.has(p)) {
				out.push(`вузол ${n.id}: цикл у дереві`)
				break
			}
			seen.add(p)
		}
	}
	const check = (where: string, node: string) =>
		!ids.has(node) && out.push(`${where}: немає вузла ${node}`)
	r.keywords.forEach(k => {
		check(`правило «${k.pattern}»`, k.node)
		try {
			new RegExp(k.pattern, 'iu')
		} catch {
			out.push(`правило «${k.pattern}»: неправильний regex`)
		}
	})
	Object.entries(r.portal).forEach(([id, m]) => {
		check(`портал ${id}`, m.node)
		for (const sp of splits(m)) {
			check(`портал ${id} (${sp.label})`, sp.node)
			try {
				new RegExp(sp.pattern, 'iu')
			} catch {
				out.push(`портал ${id} (${sp.label}): неправильний regex розгалуження`)
			}
		}
	})
	Object.entries(r.groups).forEach(([id, m]) => check(`група ${id}`, m.node))
	Object.entries(a).forEach(([id, m]) => check(`товар ${id}`, m.node))
	return out
}
