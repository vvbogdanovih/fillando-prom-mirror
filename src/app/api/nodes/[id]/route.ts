import { body, handle } from '@/lib/http'
import { deleteNode, updateNode, UserError } from '@/lib/mutations'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(req: Request, ctx: Ctx) {
	const { id } = await ctx.params
	return handle(async () => {
		const b = await body<{ name?: unknown; parent?: unknown; planned?: unknown }>(req)
		if (b.name !== undefined && typeof b.name !== 'string') throw new UserError('name: рядок')
		if (b.parent !== undefined && b.parent !== null && typeof b.parent !== 'string')
			throw new UserError('parent: рядок або null')
		if (b.planned !== undefined && typeof b.planned !== 'boolean')
			throw new UserError('planned: так/ні')
		return updateNode(id, {
			name: b.name as string | undefined,
			parent: b.parent as string | null | undefined,
			planned: b.planned as boolean | undefined
		})
	})
}

export async function DELETE(_: Request, ctx: Ctx) {
	const { id } = await ctx.params
	return handle(() => deleteNode(id))
}
