import { handle } from '@/lib/http'
import { UserError } from '@/lib/mutations'
import { productDetail } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
	const { id } = await ctx.params
	return handle(() => {
		const p = productDetail(id)
		if (!p) throw new UserError(`Немає товару ${id}`)
		return p
	})
}
