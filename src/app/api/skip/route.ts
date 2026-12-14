import { body, handle } from '@/lib/http'
import { setSkip, UserError } from '@/lib/mutations'

export async function POST(req: Request) {
	return handle(async () => {
		const b = await body<{ prom_ids?: unknown; skip?: unknown; note?: unknown }>(req)
		if (!Array.isArray(b.prom_ids) || !b.prom_ids.every(x => typeof x === 'string'))
			throw new UserError('prom_ids: масив рядків')
		if (typeof b.skip !== 'boolean') throw new UserError('skip: true або false')
		if (b.note !== undefined && typeof b.note !== 'string') throw new UserError('note: рядок')
		return setSkip(b.prom_ids as string[], b.skip, b.note as string | undefined)
	})
}
