import type { NextConfig } from 'next'

const config: NextConfig = {
	// node:sqlite is a Node builtin; keep it out of the bundle
	serverExternalPackages: ['node:sqlite'],
	images: { unoptimized: true },
	// the floating «N» badge covers the tree's corner
	devIndicators: false,
	// `yarn dev:t` serves the dev server through a Cloudflare quick tunnel
	allowedDevOrigins: ['*.trycloudflare.com']
}

export default config
