import { UserError } from './mutations'

/** JSON response; a UserError is the owner's mistake (400), anything else a bug (500). */
export async function handle(fn: () => unknown | Promise<unknown>) {
	try {
		return Response.json(await fn())
	} catch (e) {
		if (e instanceof UserError) return Response.json({ error: e.message }, { status: 400 })
		console.error(e)
		return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
	}
}

export async function body<T>(req: Request): Promise<T> {
	try {
		return (await req.json()) as T
	} catch {
		throw new UserError('Тіло запиту не JSON')
	}
}
