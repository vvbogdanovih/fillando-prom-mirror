'use client'

import { useEffect, useMemo, useState } from 'react'
import { Chevron, Close, Collapse, Pencil, Plus, Search, Trash } from './icons'

export type TreeItem = {
	id: string
	name: string
	parent: string | null
	/** «fillando» — the category exists on the site; «planned» — only proposed */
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
	const { children, totals, byId } = useMemo(() => {
		const byId = new Map(items.map(i => [i.id, i]))
		const children = new Map<string | null, TreeItem[]>()
		for (const i of items) {
			const p = i.parent && byId.has(i.parent) ? i.parent : null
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
		return { children, totals, byId }
	}, [items, counts])

	const ancestors = (id: string) => {
		const out: string[] = []
		for (
			let p = byId.get(id)?.parent ?? null;
			p && byId.has(p);
			p = byId.get(p)?.parent ?? null
		)
			out.push(p)
		return out
	}

	// a single root (Prom's «Коренева група») is opened right away
	const [open, setOpen] = useState<Set<string>>(() => {
		const roots = items.filter(i => !i.parent || !items.some(x => x.id === i.parent))
		return new Set(roots.length === 1 ? [roots[0].id] : [])
	})
	// the selected node is always visible: open the branch it sits in
	useEffect(() => {
		const up = ancestors(selected)
		if (up.some(a => !open.has(a))) setOpen(s => new Set([...s, ...up]))
	}, [selected, byId])
	const [over, setOver] = useState<string | null>(null)
	const [q, setQ] = useState('')
	const toggle = (id: string) =>
		setOpen(s => {
			const n = new Set(s)
			if (n.has(id)) n.delete(id)
			else n.add(id)
			return n
		})

	// search: matching nodes plus the branches leading to them, all opened
	const words = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q])
	const shown = useMemo(() => {
		if (!words.length) return null
		const s = new Set<string>()
		for (const i of items)
			if (words.every(w => i.name.toLowerCase().includes(w))) {
				s.add(i.id)
				ancestors(i.id).forEach(a => s.add(a))
			}
		return s
	}, [words, items, byId])

	const render = (parent: string | null, depth: number): React.ReactNode =>
		(children.get(parent) ?? [])
			.filter(item => !shown || shown.has(item.id))
			.map(item => {
				const kids = (children.get(item.id) ?? []).length > 0
				const isOpen = shown ? true : open.has(item.id)
				const total = totals.get(item.id) ?? 0
				const active = selected === item.id
				return (
					<div key={item.id}>
						<div
							className={`group relative flex h-7 cursor-pointer items-center gap-1 rounded-md pr-1.5 text-[13px] transition-colors ${
								active
									? 'bg-blue-50 font-medium text-blue-800 shadow-[inset_2px_0_0_var(--color-blue-600)]'
									: over === item.id
										? 'bg-blue-50 outline-1 outline-blue-400 outline-dashed'
										: 'hover:bg-zinc-100'
							} ${!active && total === 0 ? 'text-zinc-400' : depth === 0 && !active ? 'font-medium text-zinc-800' : !active ? 'text-zinc-700' : ''}`}
							onClick={() => {
								if (kids && (active || !open.has(item.id))) toggle(item.id)
								onSelect(item.id)
							}}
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
								tabIndex={-1}
								className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 ${kids ? 'hover:bg-zinc-200 hover:text-zinc-700' : ''}`}
								onClick={e => {
									e.stopPropagation()
									if (kids) toggle(item.id)
									else onSelect(item.id)
								}}
							>
								{kids ? (
									<Chevron
										className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-90' : ''}`}
									/>
								) : (
									<span className='h-1 w-1 rounded-full bg-zinc-300' />
								)}
							</button>
							<span className='truncate'>
								<Highlight text={item.name} words={words} />
							</span>
							{item.tag === 'fillando' && (
								<span
									title='Категорія вже є на Fillando'
									className='h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500'
								/>
							)}
							<span
								className={`ml-auto pl-2 text-xs font-normal tabular-nums ${active ? 'text-blue-600' : 'text-zinc-400'} ${editable ? 'group-hover:hidden' : ''}`}
							>
								{total ? total.toLocaleString('uk-UA') : ''}
							</span>
							{editable && (
								<span className='ml-auto hidden items-center group-hover:flex'>
									<IconButton
										title='Додати підкатегорію'
										onClick={() => onAdd?.(item.id)}
									>
										<Plus className='h-3.5 w-3.5' />
									</IconButton>
									<IconButton
										title='Перейменувати'
										onClick={() => onRename?.(item.id)}
									>
										<Pencil className='h-3.5 w-3.5' />
									</IconButton>
									<IconButton
										title='Видалити порожній вузол'
										onClick={() => onDelete?.(item.id)}
										danger
									>
										<Trash className='h-3.5 w-3.5' />
									</IconButton>
								</span>
							)}
						</div>
						{kids && isOpen && (
							<div className='ml-[13px] border-l border-zinc-200 pl-1'>
								{render(item.id, depth + 1)}
							</div>
						)}
					</div>
				)
			})

	return (
		<div className='flex min-h-0 flex-1 flex-col'>
			<div className='flex items-center gap-1 px-3 pt-2 pb-1.5'>
				<label className='flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 text-sm focus-within:border-blue-400 focus-within:bg-white'>
					<Search className='h-3.5 w-3.5 shrink-0 text-zinc-400' />
					<input
						className='min-w-0 flex-1 bg-transparent outline-none placeholder:text-zinc-400'
						placeholder='Знайти категорію'
						value={q}
						onChange={e => setQ(e.target.value)}
						onKeyDown={e => e.key === 'Escape' && setQ('')}
					/>
					{q && (
						<button
							className='text-zinc-400 hover:text-zinc-700'
							onClick={() => setQ('')}
						>
							<Close className='h-3.5 w-3.5' />
						</button>
					)}
				</label>
				<IconButton title='Згорнути все' onClick={() => setOpen(new Set())} big>
					<Collapse className='h-4 w-4' />
				</IconButton>
				{editable && (
					<IconButton
						title='Нова категорія верхнього рівня'
						onClick={() => onAdd?.(null)}
						big
					>
						<Plus className='h-4 w-4' />
					</IconButton>
				)}
			</div>
			<div className='min-h-0 flex-1 overflow-y-auto px-2 pb-4'>
				{render(null, 0)}
				{shown && shown.size === 0 && (
					<p className='px-2 py-3 text-sm text-zinc-400'>Нічого не знайдено</p>
				)}
			</div>
		</div>
	)
}

function Highlight({ text, words }: { text: string; words: string[] }) {
	const w = words.find(x => text.toLowerCase().includes(x))
	if (!w) return <>{text}</>
	const i = text.toLowerCase().indexOf(w)
	return (
		<>
			{text.slice(0, i)}
			<mark className='rounded-sm bg-amber-100 text-inherit'>
				{text.slice(i, i + w.length)}
			</mark>
			{text.slice(i + w.length)}
		</>
	)
}

function IconButton({
	title,
	onClick,
	children,
	danger,
	big
}: {
	title: string
	onClick: () => void
	children: React.ReactNode
	danger?: boolean
	big?: boolean
}) {
	return (
		<button
			title={title}
			className={`flex shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200 ${danger ? 'hover:text-red-600' : 'hover:text-zinc-900'} ${big ? 'h-8 w-8' : 'h-6 w-6'}`}
			onClick={e => {
				e.stopPropagation()
				onClick()
			}}
		>
			{children}
		</button>
	)
}
