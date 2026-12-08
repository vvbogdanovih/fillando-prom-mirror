import fs from 'node:fs'
import path from 'node:path'
import { env, META, readEnvFile, ROOT } from './env'

/**
 * Read-only client of the Fillando admin API, ported from fillando-meta
 * .claude/skills/prom-import/scripts/fillando_api.py (Client.login / call / save_cookie).
 * Production: the admin's browser Cookie (FILLANDO_COOKIE); the refresh token is single-use, so a
 * rotated pair is written back to the same login file, exactly like the Python client does.
 * Local backend: FILLANDO_EMAIL / FILLANDO_PASSWORD with a reused session file.
 * Only GET requests plus /auth/refresh and /auth/login. Values are never printed.
 */

// Cloudflare in front of api.fillando.com rejects default agents (error 1010)
const USER_AGENT = 'fillando-prom-mirror/1.0'
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1']

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code?: string
	) {
		super(message)
	}
}

export class FillandoClient {
	readonly base: string
	private jar = new Map<string, string>()
	private cookieLogin = false
	private credentials: string

	constructor(base?: string) {
		this.base = (base ?? env('FILLANDO_API_BASE', 'https://api.fillando.com')).replace(
			/\/$/,
			''
		)
		this.credentials = path.resolve(
			ROOT,
			env('FILLANDO_ADMIN_ENV', path.join(META, 'tmp', '.fillando-admin.env'))
		)
	}

	get host() {
		return new URL(this.base).hostname
	}

	private absorb(res: Response) {
		for (const line of res.headers.getSetCookie()) {
			const [pair, ...attrs] = line.split(';')
			const i = pair.indexOf('=')
			if (i < 0) continue
			const name = pair.slice(0, i).trim()
			const value = pair.slice(i + 1).trim()
			const expired = attrs.some(a => {
				const [k, v] = a.trim().split('=')
				if (k.toLowerCase() === 'max-age') return Number(v) <= 0
				if (k.toLowerCase() === 'expires') return new Date(v).getTime() < Date.now()
				return false
			})
			if (expired || !value) this.jar.delete(name)
			else this.jar.set(name, value)
		}
	}

	private cookieHeader() {
		return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ')
	}

	async call<T>(method: 'GET' | 'POST', p: string, body?: unknown, retry = true): Promise<T> {
		const res = await fetch(this.base + p, {
			method,
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
				'User-Agent': USER_AGENT,
				...(this.jar.size ? { Cookie: this.cookieHeader() } : {})
			},
			body: body === undefined ? undefined : JSON.stringify(body),
			signal: AbortSignal.timeout(60_000)
		})
		this.absorb(res)
		if (res.status === 401 && retry && p !== '/auth/login' && p !== '/auth/refresh') {
			try {
				await this.call('POST', '/auth/refresh', undefined, false)
			} catch (e) {
				if (this.cookieLogin && e instanceof ApiError && e.status === 401)
					throw new Error(
						'FILLANDO_COOKIE у tmp/.fillando-admin.env застарів: його refresh-токен уже використано ' +
							'(сесію оновив браузер чи інший скрипт). Скопіюйте свіжий заголовок Cookie з адмінки ' +
							'(DevTools → Network → запит до api.fillando.com) у рядок FILLANDO_COOKIE і одразу запустіть знову.'
					)
				throw e
			}
			this.saveCookie()
			return this.call(method, p, body, false)
		}
		const text = await res.text()
		const data = text ? (JSON.parse(text) as unknown) : null
		if (!res.ok) {
			const code =
				(data as { code?: string; error?: { code?: string } } | null)?.code ??
				(data as { error?: { code?: string } } | null)?.error?.code
			throw new ApiError(
				`${method} ${p} → ${res.status} ${code ?? JSON.stringify(data).slice(0, 300)}`,
				res.status,
				code
			)
		}
		return data as T
	}

	/** Keep the rotated refresh pair for the next run (prom-import scripts read the same line). */
	private saveCookie() {
		if (!this.cookieLogin) return
		const lines = fs.readFileSync(this.credentials, 'utf8').split('\n')
		const value = this.cookieHeader()
		const next = lines.map(l =>
			l.startsWith('FILLANDO_COOKIE=') ? `FILLANDO_COOKIE=${value}` : l
		)
		fs.writeFileSync(this.credentials, next.join('\n').replace(/\n*$/, '\n'))
	}

	private sessionFile() {
		return path.join(
			META,
			'tmp',
			`.fillando-session.${new URL(this.base).host.replace(':', '_')}.json`
		)
	}

	async login() {
		if (!fs.existsSync(this.credentials))
			throw new Error(`Немає файлу логіну ${this.credentials}`)
		const creds = readEnvFile(this.credentials)
		const local = LOCAL_HOSTS.includes(this.host)
		if (!local && creds.FILLANDO_COOKIE) {
			this.cookieLogin = true
			for (const part of creds.FILLANDO_COOKIE.split(';')) {
				const i = part.indexOf('=')
				if (i > 0) this.jar.set(part.slice(0, i).trim(), part.slice(i + 1).trim())
			}
			const me = await this.call<{ user?: { role?: string } }>('GET', '/auth/me')
			if (me?.user?.role !== 'ADMIN')
				throw new Error(`Cookie не дає прав адміністратора (role=${me?.user?.role})`)
			return
		}
		if (!creds.FILLANDO_EMAIL || !creds.FILLANDO_PASSWORD)
			throw new Error(
				'У файлі логіну немає FILLANDO_EMAIL / FILLANDO_PASSWORD (або FILLANDO_COOKIE для проду)'
			)
		const session = this.sessionFile()
		if (fs.existsSync(session)) {
			for (const [k, v] of Object.entries(
				JSON.parse(fs.readFileSync(session, 'utf8')) as Record<string, string>
			))
				this.jar.set(k, v)
			try {
				const me = await this.call<{ user?: { role?: string } }>('GET', '/auth/me')
				if (me?.user?.role === 'ADMIN') return this.keep(session)
			} catch {
				// stale session: log in again
			}
			this.jar.clear()
		}
		const user = await this.call<{ user?: { role?: string } }>('POST', '/auth/login', {
			email: creds.FILLANDO_EMAIL,
			password: creds.FILLANDO_PASSWORD
		})
		if (user?.user?.role && user.user.role !== 'ADMIN')
			throw new Error(`Акаунт не адміністратор (role=${user.user.role})`)
		this.keep(session)
	}

	private keep(session: string) {
		fs.writeFileSync(session, JSON.stringify(Object.fromEntries(this.jar)), { mode: 0o600 })
	}
}

export type TreeItem = {
	_id: string
	slug: string
	name: string
	kind: 'product' | 'group'
	status: string
	parent_id: string | null
}

export async function categoryTree(client: FillandoClient): Promise<TreeItem[]> {
	const items: TreeItem[] = []
	let cursor: string | null = null
	do {
		const q: string = '?limit=1000' + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '')
		const page: { items: TreeItem[]; next_cursor?: string | null } = await client.call(
			'GET',
			'/categories/admin/tree' + q
		)
		items.push(...page.items)
		cursor = page.next_cursor ?? null
	} while (cursor)
	return items
}

export async function categoryProducts(client: FillandoClient, categoryId: string) {
	const out: { id: string; name: string }[] = []
	let cursor: string | null = null
	do {
		const q: string =
			`?category_id=${categoryId}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '')
		const page: { items: { id: string; name: string }[]; next_cursor: string | null } =
			await client.call('GET', '/products/admin/typed-drafts' + q)
		out.push(...page.items)
		cursor = page.next_cursor
	} while (cursor)
	return out
}

/** GET /products/:id/admin/typed-draft: SKU and status sit in `variants`, the supplier ids in `details.variants`. */
type TypedDraft = {
	product_id: string
	published: boolean
	variants: { id: string; sku: string; status: 'draft' | 'active' | 'archived' }[]
	details: {
		variants: { id: string; prom_id: string | null; vendor_product_sku: string | null }[]
	}
}

export type TypedProduct = {
	product_id: string
	published: boolean
	variants: {
		prom_id: string | null
		sku: string
		vendor_product_sku: string | null
		status: 'draft' | 'active' | 'archived'
	}[]
}

export async function readProduct(client: FillandoClient, id: string): Promise<TypedProduct> {
	const d = await client.call<TypedDraft>('GET', `/products/${id}/admin/typed-draft`)
	return mergeVariants(d)
}

export function mergeVariants(d: TypedDraft): TypedProduct {
	const supplier = new Map((d.details?.variants ?? []).map(v => [v.id, v]))
	return {
		product_id: d.product_id,
		published: d.published,
		variants: d.variants.map(v => ({
			sku: v.sku,
			status: v.status,
			prom_id: supplier.get(v.id)?.prom_id ?? null,
			vendor_product_sku: supplier.get(v.id)?.vendor_product_sku ?? null
		}))
	}
}
