import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { CACHE_DIR, DB_PATH } from './env'

/**
 * The Prom cache. Everything here can be rebuilt with `yarn sync:*`; decisions live in data/*.json.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
	prom_id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	name_ru TEXT,
	sku TEXT,
	price REAL,
	currency TEXT,
	presence TEXT,
	status TEXT,
	in_stock INTEGER,
	quantity INTEGER,
	category_id INTEGER,
	category_caption TEXT,
	group_id INTEGER,
	group_name TEXT,
	main_image TEXT,
	images TEXT NOT NULL DEFAULT '[]',
	description TEXT,
	keywords TEXT,
	variation_group_id TEXT,
	variation_base_id TEXT,
	date_modified TEXT,
	first_seen TEXT NOT NULL,
	last_seen TEXT NOT NULL,
	gone INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS prom_groups (
	id INTEGER PRIMARY KEY,
	name TEXT NOT NULL,
	parent_id INTEGER,
	last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS attributes (
	prom_id TEXT PRIMARY KEY,
	status TEXT NOT NULL,
	url TEXT,
	attrs TEXT NOT NULL DEFAULT '[]',
	error TEXT,
	fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fillando_status (
	prom_id TEXT PRIMARY KEY,
	product_id TEXT NOT NULL,
	product_name TEXT,
	category_slug TEXT,
	sku TEXT,
	variant_status TEXT,
	published INTEGER,
	base TEXT NOT NULL,
	checked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sync_log (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	kind TEXT NOT NULL,
	started_at TEXT NOT NULL,
	finished_at TEXT,
	note TEXT
);
`

let db: DatabaseSync | null = null

export function openDb(): DatabaseSync {
	if (db) return db
	fs.mkdirSync(CACHE_DIR, { recursive: true })
	db = new DatabaseSync(DB_PATH)
	db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
	db.exec(SCHEMA)
	return db
}

export function now() {
	return new Date().toISOString()
}

export function logStart(kind: string) {
	const r = openDb()
		.prepare('INSERT INTO sync_log (kind, started_at) VALUES (?, ?)')
		.run(kind, now())
	return Number(r.lastInsertRowid)
}

export function logFinish(id: number, note: string) {
	openDb()
		.prepare('UPDATE sync_log SET finished_at = ?, note = ? WHERE id = ?')
		.run(now(), note, id)
}

export function transaction<T>(fn: () => T): T {
	const d = openDb()
	d.exec('BEGIN')
	try {
		const out = fn()
		d.exec('COMMIT')
		return out
	} catch (e) {
		d.exec('ROLLBACK')
		throw e
	}
}
