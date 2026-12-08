/** Tiny flag parser: --name value, --name=value, --flag, positional rest. */
export function args(argv = process.argv.slice(2)) {
	const flags: Record<string, string | true> = {}
	const rest: string[] = []
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]
		if (!a.startsWith('--')) {
			rest.push(a)
			continue
		}
		const [k, v] = a.slice(2).split('=', 2)
		if (v !== undefined) flags[k] = v
		else if (argv[i + 1] && !argv[i + 1].startsWith('--')) flags[k] = argv[++i]
		else flags[k] = true
	}
	const num = (k: string, d: number) => (typeof flags[k] === 'string' ? Number(flags[k]) : d)
	const str = (k: string) => (typeof flags[k] === 'string' ? (flags[k] as string) : undefined)
	return { flags, rest, num, str, has: (k: string) => k in flags }
}
