import type { NextConfig } from 'next'

const config: NextConfig = {
	// node:sqlite is a Node builtin; keep it out of the bundle
	serverExternalPackages: ['node:sqlite'],
	images: { unoptimized: true }
}

export default config
