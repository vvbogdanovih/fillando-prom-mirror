import { body, handle } from '@/lib/http'
import { assign, UserError } from '@/lib/mutations'

export async function POST(req: Request) {
	return handle(async () => {
		const b = await body<{ prom_ids?: unknown; node?: unknown }>(req)
		if (!Array.isArray(b.prom_ids) || !b.prom_ids.every(x => typeof x === 'string'))
			throw new UserError('prom_ids: масив рядків')
		if (b.node !== null && typeof b.node !== 'string')
			throw new UserError('node: рядок або null')
		return assign(b.prom_ids as string[], b.node)
	})
}
