'use client'

import { useMemo, useState } from 'react'

export type TreeItem = {
	id: string
	name: string
	parent: string | null
	/** badge after the name: «план», «Fillando» */
	tag?: 'planned' | 'fillando' | null
}

type Props = {
	items: TreeItem[]
	/** own products per id; the tree adds descendants */
	counts: Map<string, number>
	selected: string
	onSelect: (id: string) => void
	editable?: boolean
	onAdd?: (parent: string | null) => void
	onRename?: (id: string) => void
	onDelete?: (id: string) => void
	onDrop?: (node: string) => void
}

export function Tree({
	items,
	counts,
	selected,
	onSelect,
	editable,
	onAdd,
	onRename,
	onDelete,
	onDrop
}: Props) {
	const { children, totals } = useMemo(() => {
		const children = new Map<string | null, TreeItem[]>()
		const ids = new Set(items.map(i => i.id))
		for (const i of items) {
			const p = i.parent && ids.has(i.parent) ? i.parent : null
			if (!children.has(p)) children.set(p, [])
			children.get(p)!.push(i)
		}
		for (const list of children.values())
			list.sort((a, b) => a.name.localeCompare(b.name, 'uk'))
		const totals = new Map<string, number>()
		const total = (id: string): number => {
			if (totals.has(id)) return totals.get(id)!
			const t =
				(counts.get(id) ?? 0) +
				(children.get(id) ?? []).reduce((s, c) => s + total(c.id), 0)
			totals.set(id, t)
			return t
		}
		items.forEach(i => total(i.id))
		return { children, totals }
	}, [items, counts])

	// a single root (Prom's «Коренева група») is opened right away
	const [open, setOpen] = useState<Set<string>>(() => {
		const roots = items.filter(i => !i.parent || !items.some(x => x.id === i.parent))
		return new Set(roots.length === 1 ? [roots[0].id] : [])
	})
	const [over, setOver] = useState<string | null>(null)
	const toggle = (id: string) =>
		setOpen(s => {
			const n = new Set(s)
			if (n.has(id)) n.delete(id)
			else n.add(id)
			return n
		})

	const render = (parent: string | null, depth: number): React.ReactNode =>
		(children.get(parent) ?? []).map(item => {
			const kids = children.get(item.id)
			const isOpen = open.has(item.id)
			const total = totals.get(item.id) ?? 0
			return (
				<div key={item.id}>
					<div
						className={`group flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-sm ${
							selected === item.id
								? 'bg-blue-600 text-white'
								: over === item.id
									? 'bg-blue-100'
									: 'hover:bg-zinc-200'
						} ${total === 0 && selected !== item.id ? 'text-zinc-400' : ''}`}
						style={{ paddingLeft: depth * 14 + 4 }}
						onClick={() => onSelect(item.id)}
						onDragOver={
							onDrop
								? e => {
										e.preventDefault()
										setOver(item.id)
									}
								: undefined
						}
						onDragLeave={() => setOver(o => (o === item.id ? null : o))}
						onDrop={
							onDrop
								? e => {
										e.preventDefault()
										setOver(null)
										onDrop(item.id)
									}
								: undefined
						}
					>
						<button
							className='w-4 shrink-0 text-xs opacity-70'
							onClick={e => {
								e.stopPropagation()
								if (kids) toggle(item.id)
							}}
						>
							{kids ? (isOpen ? '▾' : '▸') : ''}
						</button>
						<span className='truncate'>{item.name}</span>
						{item.tag === 'planned' && (
							<span
								title='Запланована категорія: на Fillando її ще немає'
								className={`rounded px-1 text-[10px] ${selected === item.id ? 'bg-white/20' : 'bg-amber-100 text-amber-800'}`}
							>
								план
							</span>
						)}
						<span className='ml-auto pl-1 text-xs tabular-nums opacity-70'>
							{total || ''}
						</span>
						{editable && (
							<span className='hidden gap-0.5 group-hover:flex'>
								<button
									title='Додати підкатегорію'
									className='px-0.5'
									onClick={e => (e.stopPropagation(), onAdd?.(item.id))}
								>
									＋
								</button>
								<button
									title='Перейменувати'
									className='px-0.5'
									onClick={e => (e.stopPropagation(), onRename?.(item.id))}
								>
									✎
								</button>
								<button
									title='Видалити порожній вузол'
									className='px-0.5'
									onClick={e => (e.stopPropagation(), onDelete?.(item.id))}
								>
									×
								</button>
							</span>
						)}
					</div>
					{kids && isOpen && render(item.id, depth + 1)}
				</div>
			)
		})

	return <div>{render(null, 0)}</div>
}
