/**
 * yarn classify:apply [--dry-run]
 * Applies data/rules.json to every product without a `claude` or `owner` decision.
 */
import { applyRules } from '../lib/classify'
import {
	loadAssignments,
	loadRules,
	loadTaxonomy,
	saveAssignments,
	validate
} from '../lib/decisions'
import { args } from './args'
import { allProducts } from './products'

const { has } = args()
const tax = loadTaxonomy()
const rules = loadRules()
const current = loadAssignments()
const problems = validate(tax, rules, current)
if (problems.length) {
	console.error('data/ не узгоджене:\n  ' + problems.join('\n  '))
	process.exit(1)
}
const products = allProducts()
const { next, counts } = applyRules(products, rules, tax.nodes, current)
if (!has('dry-run')) saveAssignments(next)
const assigned = Object.keys(next).length
console.log(
	`${has('dry-run') ? '(без запису) ' : ''}товарів ${products.length}: розкладено ${assigned}, нерозкладених ${products.length - assigned}; ` +
		`нових ${counts.assigned}, змінено ${counts.changed}, без правила ${counts.unassigned}, сумнівних ${counts.low}, рішень Claude/власника збережено ${counts.kept}`
)
