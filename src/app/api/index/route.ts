import { handle } from '@/lib/http'
import { indexRows, ROW_KEYS } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export function GET() {
	return handle(() => ({ keys: ROW_KEYS, rows: indexRows() }))
}
