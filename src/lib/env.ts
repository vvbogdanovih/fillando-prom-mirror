import fs from 'node:fs'
import path from 'node:path'

/** Repository root: CLI runs from it via yarn, Next runs with cwd = root as well. */
export const ROOT = process.cwd()
/** fillando-meta root: this repo lives in <meta>/repos/fillando-prom-mirror */
export const META = path.resolve(ROOT, '..', '..')
export const DATA_DIR = path.join(ROOT, 'data')
export const CACHE_DIR = path.join(ROOT, '.cache')
export const DB_PATH = path.join(CACHE_DIR, 'mirror.sqlite')
/** Where prom-import batches start: <meta>/tmp/products/_raw/<batch>/rows.json */
export const RAW_DIR = path.join(META, 'tmp', 'products', '_raw')

let loaded: Record<string, string | undefined> | null = null

export function readEnvFile(file: string): Record<string, string> {
	const out: Record<string, string> = {}
	if (!fs.existsSync(file)) return out
	for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
		const trimmed = line.trim()
		if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue
		const i = trimmed.indexOf('=')
		out[trimmed.slice(0, i).trim()] = trimmed
			.slice(i + 1)
			.trim()
			.replace(/^["']|["']$/g, '')
	}
	return out
}

/**
 * process.env, then <root>/.env (written by meta scripts/sync-env.sh), then fillando-be/.env —
 * where prom-import's fetch_prom.py reads PROM_API_KEY too. Values are never printed.
 */
export function env(name: string, fallback?: string): string {
	loaded ??= {
		PROM_API_KEY: readEnvFile(path.join(META, 'repos', 'fillando-be', '.env')).PROM_API_KEY,
		...readEnvFile(path.join(ROOT, '.env'))
	}
	const value = process.env[name] || loaded[name] || fallback
	if (value === undefined)
		throw new Error(`${name} не задано: запустіть bash scripts/sync-env.sh у fillando-meta`)
	return value
}
