import { body, handle } from '@/lib/http'
import { createBatch, UserError } from '@/lib/mutations'

export async function POST(req: Request) {
	return handle(async () => {
		const b = await body<{ name?: unknown; prom_ids?: unknown }>(req)
		if (typeof b.name !== 'string') throw new UserError('name: рядок')
		if (!Array.isArray(b.prom_ids) || !b.prom_ids.every(x => typeof x === 'string'))
			throw new UserError('prom_ids: масив рядків')
		return createBatch(b.name, b.prom_ids as string[])
	})
}
