import { handle } from '@/lib/http'
import { meta } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export function GET() {
	return handle(meta)
}
