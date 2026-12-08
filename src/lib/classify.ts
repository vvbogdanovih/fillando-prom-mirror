import {
	splits,
	type Assignment,
	type Assignments,
	type Confidence,
	type Rules,
	type TaxNode
} from './decisions'

export type ClassifyInput = {
	prom_id: string
	name: string
	name_ru: string | null
	category_id: number | null
	group_id: number | null
}

type Signal = { kind: 'слово' | 'портал' | 'група'; node: string; label: string }

export type Verdict = { node: string; confidence: Confidence; note: string }

export function ancestors(nodes: Map<string, TaxNode>, id: string): string[] {
	const out: string[] = []
	for (let p = nodes.get(id)?.parent ?? null; p; p = nodes.get(p)?.parent ?? null) out.push(p)
	return out
}

/** Same branch: one node is the other or sits above it. */
function related(nodes: Map<string, TaxNode>, a: string, b: string) {
	return a === b || ancestors(nodes, a).includes(b) || ancestors(nodes, b).includes(a)
}

export function compileRules(rules: Rules) {
	return rules.keywords.map(k => ({
		...k,
		re: new RegExp(k.pattern, 'iu'),
		scope: k.portals ? new Set(k.portals) : null
	}))
}

/**
 * Product name > portal category > seller group. Signals on the same branch agree and the deepest
 * wins; a signal on another branch makes the verdict `low` so the owner sees it under «Сумнівні».
 */
export function classify(
	p: ClassifyInput,
	rules: Rules,
	keywords: ReturnType<typeof compileRules>,
	nodes: Map<string, TaxNode>
): Verdict | null {
	const signals: Signal[] = []
	const text = `${p.name}\n${p.name_ru ?? ''}`
	const portalId = String(p.category_id)
	const kw = keywords.find(k => (!k.scope || k.scope.has(portalId)) && k.re.test(text))
	if (kw) signals.push({ kind: 'слово', node: kw.node, label: kw.pattern })
	const portal = p.category_id != null ? rules.portal[String(p.category_id)] : undefined
	if (portal) {
		const split = splits(portal).find(sp => new RegExp(sp.pattern, 'iu').test(text))
		signals.push(
			split
				? { kind: 'портал', node: split.node, label: `${portal.label} · ${split.label}` }
				: { kind: 'портал', node: portal.node, label: portal.label }
		)
	}
	const group = p.group_id != null ? rules.groups[String(p.group_id)] : undefined
	if (group) signals.push({ kind: 'група', node: group.node, label: group.label })
	if (!signals.length) return null

	let chosen = signals[0]
	for (const s of signals.slice(1))
		if (related(nodes, chosen.node, s.node) && ancestors(nodes, s.node).includes(chosen.node))
			chosen = s
	const conflicts = signals.filter(s => !related(nodes, chosen.node, s.node))
	const agree = signals.filter(s => related(nodes, chosen.node, s.node))
	const confidence: Confidence = conflicts.length
		? 'low'
		: agree.length >= 2
			? 'high'
			: chosen.kind === 'група' || (chosen.kind === 'портал' && portal?.mixed)
				? 'low'
				: 'medium'
	const note = signals.map(s => `${s.kind}: ${s.label} → ${s.node}`).join('; ')
	return { node: chosen.node, confidence, note }
}

/**
 * Re-apply rules: only to products without a `claude` or `owner` decision. Returns counts.
 * A product the rules no longer cover loses its rule assignment and goes back to «Нерозкладені».
 */
export function applyRules(
	products: ClassifyInput[],
	rules: Rules,
	nodes: TaxNode[],
	current: Assignments,
	at = new Date().toISOString()
) {
	const map = new Map(nodes.map(n => [n.id, n]))
	const keywords = compileRules(rules)
	const next: Assignments = { ...current }
	const counts = { kept: 0, assigned: 0, changed: 0, unassigned: 0, low: 0 }
	for (const p of products) {
		const prev = current[p.prom_id]
		if (prev && prev.source !== 'rule') {
			counts.kept++
			continue
		}
		const v = classify(p, rules, keywords, map)
		if (!v) {
			if (prev) delete next[p.prom_id]
			counts.unassigned++
			continue
		}
		if (v.confidence === 'low') counts.low++
		const same =
			prev && prev.node === v.node && prev.confidence === v.confidence && prev.note === v.note
		if (same) continue
		const a: Assignment = {
			node: v.node,
			source: 'rule',
			confidence: v.confidence,
			note: v.note,
			at
		}
		next[p.prom_id] = a
		if (prev) counts.changed++
		else counts.assigned++
	}
	return { next, counts }
}
