/** Small stroke icons (16×16, currentColor) so the page needs no icon package. */
type P = { className?: string }

const svg = (d: React.ReactNode) =>
	function Icon({ className = 'h-4 w-4' }: P) {
		return (
			<svg
				viewBox='0 0 16 16'
				fill='none'
				stroke='currentColor'
				strokeWidth={1.5}
				strokeLinecap='round'
				strokeLinejoin='round'
				className={className}
				aria-hidden
			>
				{d}
			</svg>
		)
	}

export const Chevron = svg(<path d='M6 4l4 4-4 4' />)
export const Search = svg(
	<>
		<circle cx='7' cy='7' r='4.5' />
		<path d='M10.5 10.5L14 14' />
	</>
)
export const Plus = svg(<path d='M8 3v10M3 8h10' />)
export const Pencil = svg(<path d='M10.5 2.5l3 3L6 13H3v-3z' />)
export const Trash = svg(
	<>
		<path d='M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5' />
	</>
)
export const Close = svg(<path d='M4 4l8 8M12 4l-8 8' />)
export const Collapse = svg(<path d='M4 6.5L8 3l4 3.5M4 13l4-3.5 4 3.5' />)
export const Grid = svg(
	<>
		<rect x='2.5' y='2.5' width='4.5' height='4.5' rx='1' />
		<rect x='9' y='2.5' width='4.5' height='4.5' rx='1' />
		<rect x='2.5' y='9' width='4.5' height='4.5' rx='1' />
		<rect x='9' y='9' width='4.5' height='4.5' rx='1' />
	</>
)
export const Inbox = svg(
	<>
		<path d='M2.5 9l1.8-5.5h7.4L13.5 9v3.5h-11z' />
		<path d='M2.5 9h3l1 1.5h3l1-1.5h3' />
	</>
)
export const Question = svg(
	<>
		<circle cx='8' cy='8' r='5.5' />
		<path d='M6.5 6.5a1.5 1.5 0 1 1 2 1.4c-.4.2-.5.5-.5.9v.4' />
		<path d='M8 11.2v.1' />
	</>
)
export const Archive = svg(
	<>
		<rect x='2.5' y='3' width='11' height='3' rx='.8' />
		<path d='M3.5 6v6.5h9V6M6.5 8.5h3' />
	</>
)
export const Folder = svg(<path d='M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z' />)
export const Copy = svg(
	<>
		<rect x='5.5' y='5.5' width='8' height='8' rx='1.2' />
		<path d='M10.5 5.5V3.2c0-.4-.3-.7-.7-.7H3.2c-.4 0-.7.3-.7.7v6.6c0 .4.3.7.7.7h2.3' />
	</>
)
export const Check = svg(<path d='M3.5 8.5l3 3 6-7' />)
export const Move = svg(<path d='M2.5 8h10M9.5 4.5L13 8l-3.5 3.5' />)
export const Ban = svg(
	<>
		<circle cx='8' cy='8' r='5.5' />
		<path d='M4.2 11.8l7.6-7.6' />
	</>
)
export const Sparkle = svg(
	<path d='M8 2.5l1.3 4.2L13.5 8l-4.2 1.3L8 13.5l-1.3-4.2L2.5 8l4.2-1.3z' />
)
