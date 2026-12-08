import { body, handle } from '@/lib/http'
import { createNode, UserError } from '@/lib/mutations'

export async function POST(req: Request) {
	return handle(async () => {
		const b = await body<{ name?: unknown; parent?: unknown; planned?: unknown }>(req)
		if (typeof b.name !== 'string') throw new UserError('name: рядок')
		if (b.parent !== null && typeof b.parent !== 'string')
			throw new UserError('parent: рядок або null')
		return createNode({ name: b.name, parent: b.parent, planned: b.planned !== false })
	})
}
