'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DetailPanel } from './detail'
import { Archive, Ban, Check, Copy, Grid, Inbox, Move, Question, Search, Sparkle } from './icons'
import {
	api,
	decode,
	EMPTY_FILTERS,
	FILLANDO,
	isPending,
	listedNodes,
	matches,
	newSince,
	PRESENCE,
	SPECIAL,
	STATUS,
	thumb,
	uah,
	type Filters,
	type Meta,
	type Row
} from './model'
import { Tree, type TreeItem } from './tree'

const ROW_H = 64

type Mode = 'fillando' | 'prom'

export function Mirror() {
	const [rows, setRows] = useState<Row[] | null>(null)
	const [meta, setMeta] = useState<Meta | null>(null)
	const [error, setError] = useState<string | null>(null)
	const [mode, setMode] = useState<Mode>('fillando')
	const [node, setNode] = useState<string>(SPECIAL.all)
	const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
	const [selected, setSelected] = useState<Set<string>>(() => new Set())
	const [anchor, setAnchor] = useState<string | null>(null)
	const [detail, setDetail] = useState<string | null>(null)
	const [picker, setPicker] = useState<string[] | null>(null)
	const [batch, setBatch] = useState(false)
	const [toast, setToast] = useState<string | null>(null)

	const load = useCallback(async () => {
		try {
			const [idx, m] = await Promise.all([
				api<{ keys: string[]; rows: unknown[][] }>('/api/index'),
				api<Meta>('/api/meta')
			])
			setRows(decode(idx.keys, idx.rows))
			setMeta(m)
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e))
		}
	}, [])
	useEffect(() => {
		load()
	}, [load])

	const flash = (text: string) => {
		setToast(text)
		setTimeout(() => setToast(t => (t === text ? null : t)), 5000)
	}

	const nodes = useMemo(() => new Map((meta?.taxonomy ?? []).map(n => [n.id, n])), [meta])
	const nodeName = useCallback(
		(id: string) => {
			const parts: string[] = []
			for (let p: string | null = id; p; p = nodes.get(p)?.parent ?? null)
				parts.unshift(nodes.get(p)?.name ?? p)
			return parts.join(' › ')
		},
		[nodes]
	)

	const words = useMemo(() => filters.q.toLowerCase().split(/\s+/).filter(Boolean), [filters.q])
	// categories the shop already sells, and the moment after which a product counts as new on Prom
	const listed = useMemo(() => listedNodes(rows ?? []), [rows])
	const newAt = useMemo(() => newSince(rows ?? []), [rows])
	const filtered = useMemo(
		() => (rows ?? []).filter(r => matches(r, filters, words, listed)),
		[rows, filters, words, listed]
	)
	// the two decision lists count past the decision filter itself, under every other filter
	const decisionCounts = useMemo(() => {
		const rest = { ...filters, decision: 'all' as const }
		let pending = 0
		let skip = 0
		for (const r of rows ?? []) {
			if (!matches(r, rest, words, listed)) continue
			if (isPending(r, listed)) pending++
			if (r.skip !== null) skip++
		}
		return { pending, skip }
	}, [rows, filters, words, listed])

	const brands = useMemo(() => {
		const m = new Map<string, number>()
		for (const r of rows ?? []) if (r.brand) m.set(r.brand, (m.get(r.brand) ?? 0) + 1)
		return [...m.entries()].sort((a, b) => b[1] - a[1])
	}, [rows])

	const treeItems: TreeItem[] = useMemo(() => {
		if (!meta) return []
		if (mode === 'fillando')
			return meta.taxonomy.map(n => ({
				id: n.id,
				name: n.name,
				parent: n.parent,
				tag: n.planned ? 'planned' : n.fillando_slug ? 'fillando' : null
			}))
		return meta.groups.map(g => ({
			id: `g${g.id}`,
			name: g.name,
			parent: g.parent ? `g${g.parent}` : null
		}))
	}, [meta, mode])

	const counts = useMemo(() => {
		const m = new Map<string, number>()
		for (const r of filtered) {
			const key = mode === 'fillando' ? r.node : r.groupId != null ? `g${r.groupId}` : null
			if (key) m.set(key, (m.get(key) ?? 0) + 1)
		}
		return m
	}, [filtered, mode])

	const special = useMemo(
		() => ({
			[SPECIAL.all]: filtered.length,
			[SPECIAL.unassigned]: filtered.filter(r => !r.node).length,
			[SPECIAL.doubtful]: filtered.filter(r => r.confidence === 'low').length,
			[SPECIAL.gone]: filtered.filter(r => r.gone).length
		}),
		[filtered]
	)

	const subtree = useMemo(() => {
		const ids = new Set<string>([node])
		let grew = true
		while (grew) {
			grew = false
			for (const i of treeItems)
				if (i.parent && ids.has(i.parent) && !ids.has(i.id)) {
					ids.add(i.id)
					grew = true
				}
		}
		return ids
	}, [node, treeItems])

	const visible = useMemo(() => {
		switch (node) {
			case SPECIAL.all:
				return filtered
			case SPECIAL.unassigned:
				return filtered.filter(r => !r.node)
			case SPECIAL.doubtful:
				return filtered.filter(r => r.confidence === 'low')
			case SPECIAL.gone:
				return filtered.filter(r => r.gone)
			// the selection itself, past the header filters: a picked product never hides
			case SPECIAL.selected:
				return (rows ?? []).filter(r => selected.has(r.id))
			default:
				return filtered.filter(r =>
					mode === 'fillando'
						? r.node && subtree.has(r.node)
						: r.groupId != null && subtree.has(`g${r.groupId}`)
				)
		}
	}, [filtered, node, subtree, mode, rows, selected])

	// --- virtual list ---
	const scroller = useRef<HTMLDivElement>(null)
	const [scroll, setScroll] = useState({ top: 0, height: 800 })
	useEffect(() => {
		const el = scroller.current
		if (!el) return
		const update = () => setScroll({ top: el.scrollTop, height: el.clientHeight })
		update()
		const ro = new ResizeObserver(update)
		ro.observe(el)
		return () => ro.disconnect()
	}, [rows])
	useEffect(() => {
		scroller.current?.scrollTo({ top: 0 })
	}, [node, filters, mode])
	const first = Math.max(0, Math.floor(scroll.top / ROW_H) - 10)
	const last = Math.min(visible.length, Math.ceil((scroll.top + scroll.height) / ROW_H) + 10)

	const toggle = (id: string, range: boolean) => {
		setSelected(s => {
			const n = new Set(s)
			if (range && anchor) {
				const a = visible.findIndex(r => r.id === anchor)
				const b = visible.findIndex(r => r.id === id)
				if (a >= 0 && b >= 0) {
					for (let i = Math.min(a, b); i <= Math.max(a, b); i++) n.add(visible[i].id)
					return n
				}
			}
			if (n.has(id)) n.delete(id)
			else n.add(id)
			return n
		})
		setAnchor(id)
	}
	const allVisibleSelected = visible.length > 0 && visible.every(r => selected.has(r.id))
	const notOnShop = useMemo(() => visible.filter(r => !r.fillando), [visible])
	const selectedHere = useMemo(
		() => visible.reduce((n, r) => n + (selected.has(r.id) ? 1 : 0), 0),
		[visible, selected]
	)
	// «Вибрані» disappears from the panel with the last unticked product: go back to everything
	useEffect(() => {
		if (node === SPECIAL.selected && selected.size === 0) setNode(SPECIAL.all)
	}, [node, selected])

	// --- paint selection: press on a row and drag over others; Cmd/Ctrl while pressing removes ---
	const list = useRef<HTMLDivElement>(null)
	const paint = useRef<{
		start: number
		base: Set<string>
		remove: boolean
		moved: boolean
		y: number
	} | null>(null)
	const suppressClick = useRef(false)
	const visibleRef = useRef(visible)
	visibleRef.current = visible
	const paintTo = useCallback((y: number) => {
		const p = paint.current
		const box = list.current?.getBoundingClientRect()
		const rows = visibleRef.current
		if (!p || !box || !rows.length) return
		const at = Math.min(rows.length - 1, Math.max(0, Math.floor((y - box.top) / ROW_H)))
		if (!p.moved && at === p.start) return
		p.moved = true
		const n = new Set(p.base)
		for (let i = Math.min(p.start, at); i <= Math.max(p.start, at); i++)
			if (p.remove) n.delete(rows[i].id)
			else n.add(rows[i].id)
		setSelected(n)
	}, [])
	const startPaint = (e: React.MouseEvent, index: number, checked: boolean) => {
		if (e.button !== 0 || (e.target as HTMLElement).closest('input')) return
		const remove = e.metaKey || e.ctrlKey
		if (checked && !remove) return // a selected row is dragged onto the tree instead
		e.preventDefault()
		paint.current = {
			start: index,
			base: new Set(selected),
			remove,
			moved: false,
			y: e.clientY
		}
	}
	useEffect(() => {
		const move = (e: MouseEvent) => {
			if (!paint.current) return
			paint.current.y = e.clientY
			paintTo(e.clientY)
		}
		const up = () => {
			const p = paint.current
			if (!p) return
			paint.current = null
			if (p.moved) {
				suppressClick.current = true
				setTimeout(() => (suppressClick.current = false), 0)
			}
		}
		// keep painting while the pointer rests near the top or bottom edge of the list
		const tick = setInterval(() => {
			const p = paint.current
			const el = scroller.current
			if (!p?.moved || !el) return
			const box = el.getBoundingClientRect()
			const step = p.y < box.top + 40 ? -ROW_H / 2 : p.y > box.bottom - 40 ? ROW_H / 2 : 0
			if (!step) return
			el.scrollBy({ top: step })
			paintTo(p.y)
		}, 30)
		window.addEventListener('mousemove', move)
		window.addEventListener('mouseup', up)
		return () => {
			clearInterval(tick)
			window.removeEventListener('mousemove', move)
			window.removeEventListener('mouseup', up)
		}
	}, [paintTo])
	const clickRow = (e: React.MouseEvent, id: string) => {
		if (suppressClick.current) return
		if (e.metaKey || e.ctrlKey) toggle(id, false)
		else if (e.shiftKey) toggle(id, true)
		else setDetail(id)
	}

	// --- mutations ---
	const move = async (ids: string[], target: string | null) => {
		try {
			await api('/api/assign', { method: 'POST', body: { prom_ids: ids, node: target } })
			setRows(rs =>
				(rs ?? []).map(r =>
					ids.includes(r.id)
						? {
								...r,
								node: target,
								source: target ? 'owner' : null,
								confidence: target ? 'high' : null
							}
						: r
				)
			)
			flash(`${ids.length} → ${target ? nodeName(target) : 'Нерозкладені'}`)
			setSelected(new Set())
		} catch (e) {
			flash(`Помилка: ${e instanceof Error ? e.message : e}`)
		}
	}
	const dragIds = useRef<string[]>([])

	const allSkipped =
		selected.size > 0 && (rows ?? []).every(r => !selected.has(r.id) || r.skip !== null)
	const skip = async (ids: string[], on: boolean) => {
		let note: string | undefined
		if (on) {
			const answer = prompt(
				`Не виставляти ${ids.length} товарів на Fillando. Причина (необов'язково):`,
				''
			)
			if (answer === null) return
			note = answer.trim() || undefined
		}
		try {
			await api('/api/skip', { method: 'POST', body: { prom_ids: ids, skip: on, note } })
			const set = new Set(ids)
			setRows(rs =>
				(rs ?? []).map(r => (set.has(r.id) ? { ...r, skip: on ? (note ?? '') : null } : r))
			)
			flash(on ? `${ids.length} — не виставляти` : `${ids.length} — позначку знято`)
			setSelected(new Set())
		} catch (e) {
			flash(`Помилка: ${e instanceof Error ? e.message : e}`)
		}
	}

	const nodeOp = async (fn: () => Promise<unknown>) => {
		try {
			await fn()
			setMeta(await api<Meta>('/api/meta'))
		} catch (e) {
			flash(`Помилка: ${e instanceof Error ? e.message : e}`)
		}
	}
	const addNode = (parent: string | null) => {
		const name = prompt(
			parent
				? `Нова підкатегорія в «${nodeName(parent)}»:`
				: 'Нова категорія верхнього рівня:'
		)
		if (name) nodeOp(() => api('/api/nodes', { method: 'POST', body: { name, parent } }))
	}
	const renameNode = (id: string) => {
		const name = prompt('Нова назва:', nodes.get(id)?.name)
		if (name) nodeOp(() => api(`/api/nodes/${id}`, { method: 'PATCH', body: { name } }))
	}
	const deleteNode = (id: string) => {
		if (confirm(`Видалити «${nodeName(id)}»? Можна лише порожній вузол.`))
			nodeOp(() => api(`/api/nodes/${id}`, { method: 'DELETE' }))
	}

	if (error) return <p className='p-6 text-red-600'>Помилка: {error}</p>
	if (!rows || !meta) return <p className='p-6 text-zinc-500'>Завантаження кешу Prom…</p>

	const lastSync = meta.syncs.find(s => s.kind === 'prom')
	// without a full `yarn sync:fillando` only products made by prom-import batches are known
	const fillandoChecked = meta.syncs.some(s => s.kind.startsWith('fillando '))
	const attrsOk = meta.attrs.reduce((s, a) => s + a.n, 0)

	return (
		<div className='flex h-full flex-col'>
			<header className='flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2.5'>
				<div className='mr-3 flex items-center gap-2'>
					<span className='flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-bold text-white shadow-sm'>
						P
					</span>
					<div className='leading-tight'>
						<div className='text-sm font-semibold'>Prom mirror</div>
						<div
							className='flex items-center gap-1 text-[11px] text-zinc-500'
							title={`${lastSync?.note ?? ''}\nхарактеристики: ${attrsOk.toLocaleString('uk-UA')} з ${rows.length.toLocaleString('uk-UA')}`}
						>
							<span
								className={`h-1.5 w-1.5 rounded-full ${lastSync ? 'bg-emerald-500' : 'bg-zinc-300'}`}
							/>
							{lastSync
								? `NicePrice · ${new Date(lastSync.at).toLocaleString('uk-UA', {
										day: 'numeric',
										month: 'short',
										hour: '2-digit',
										minute: '2-digit'
									})}`
								: 'NicePrice · не синхронізовано'}
						</div>
					</div>
				</div>
				<label className='flex h-8 w-80 items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 text-sm focus-within:border-blue-400 focus-within:bg-white'>
					<Search className='h-3.5 w-3.5 shrink-0 text-zinc-400' />
					<input
						className='min-w-0 flex-1 bg-transparent outline-none placeholder:text-zinc-400'
						placeholder='Пошук: назва, артикул, Prom ID, бренд'
						value={filters.q}
						onChange={e => setFilters(f => ({ ...f, q: e.target.value }))}
					/>
				</label>
				<Select
					value={filters.display}
					onChange={v => setFilters(f => ({ ...f, display: v }))}
					options={[
						['all', 'Вітрина: усі'],
						['on_display', 'На вітрині'],
						['hidden', 'Приховані']
					]}
				/>
				<Select
					value={filters.presence}
					onChange={v => setFilters(f => ({ ...f, presence: v }))}
					options={[
						['all', 'Наявність: усі'],
						['available', 'Є / під замовлення'],
						['not_available', 'Немає']
					]}
				/>
				<Select
					value={filters.fillando}
					onChange={v => setFilters(f => ({ ...f, fillando: v }))}
					options={[
						['all', 'Fillando: усі'],
						['on', 'Є на Fillando'],
						['off', fillandoChecked ? 'Немає на Fillando' : 'Не знайдено на Fillando']
					]}
				/>
				<Select
					value={filters.decision}
					onChange={v => setFilters(f => ({ ...f, decision: v }))}
					options={[
						['all', 'Рішення: усі'],
						['pending', 'Чекають рішення'],
						['skip', 'Не виставляти']
					]}
				/>
				<Select
					value={filters.source}
					onChange={v => setFilters(f => ({ ...f, source: v }))}
					options={[
						['all', 'Хто розклав: усі'],
						['rule', 'Правило'],
						['claude', 'Claude'],
						['owner', 'Ви']
					]}
				/>
				{brands.length > 0 && (
					<select
						className={SELECT}
						value={filters.brand}
						onChange={e => setFilters(f => ({ ...f, brand: e.target.value }))}
					>
						<option value=''>Бренд: усі</option>
						{brands.map(([b, n]) => (
							<option key={b} value={b}>
								{b} ({n})
							</option>
						))}
					</select>
				)}
				{JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS) && (
					<button
						className='h-8 rounded-md px-2 text-sm text-blue-600 hover:bg-blue-50'
						onClick={() => setFilters(EMPTY_FILTERS)}
					>
						Скинути фільтри
					</button>
				)}
			</header>

			<div className='flex min-h-0 flex-1'>
				<nav className='flex w-80 shrink-0 flex-col border-r border-zinc-200 bg-white'>
					<div className='px-3 pt-3'>
						<div className='flex rounded-lg bg-zinc-100 p-0.5 text-[13px]'>
							{(['fillando', 'prom'] as const).map(m => (
								<button
									key={m}
									className={`flex-1 rounded-md py-1 transition-colors ${mode === m ? 'bg-white font-medium text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'}`}
									onClick={() => {
										setMode(m)
										setNode(SPECIAL.all)
									}}
								>
									{m === 'fillando' ? 'Дерево Fillando' : 'Як на Prom'}
								</button>
							))}
						</div>
					</div>
					<div className='space-y-px px-2 pt-2'>
						<Special
							id={SPECIAL.all}
							icon={<Grid />}
							label='Усі товари'
							n={special[SPECIAL.all]}
							node={node}
							onSelect={setNode}
						/>
						{mode === 'fillando' && (
							<>
								<Special
									id={SPECIAL.unassigned}
									icon={<Inbox />}
									label='Нерозкладені'
									n={special[SPECIAL.unassigned]}
									node={node}
									onSelect={setNode}
									onDrop={() => move(dragIds.current, null)}
									warn
								/>
								<Special
									id={SPECIAL.doubtful}
									icon={<Question />}
									label='Сумнівні'
									n={special[SPECIAL.doubtful]}
									node={node}
									onSelect={setNode}
									warn
								/>
							</>
						)}
						<Special
							id='__pending'
							icon={<Sparkle />}
							label='Чекають рішення'
							title='Ще не на Fillando, не позначені «не виставляти», у категоріях, які вже є на Fillando'
							n={decisionCounts.pending}
							node={node}
							active={filters.decision === 'pending' && node === SPECIAL.all}
							onSelect={() => {
								setFilters(f => ({ ...f, decision: 'pending' }))
								setNode(SPECIAL.all)
							}}
							warn
						/>
						{decisionCounts.skip > 0 && (
							<Special
								id='__skip'
								icon={<Ban />}
								label='Не виставляти'
								n={decisionCounts.skip}
								node={node}
								active={filters.decision === 'skip' && node === SPECIAL.all}
								onSelect={() => {
									setFilters(f => ({ ...f, decision: 'skip' }))
									setNode(SPECIAL.all)
								}}
							/>
						)}
						{selected.size > 0 && (
							<Special
								id={SPECIAL.selected}
								icon={<Check />}
								label='Вибрані'
								n={selected.size}
								node={node}
								onSelect={setNode}
								accent
							/>
						)}
						{special[SPECIAL.gone] > 0 && (
							<Special
								id={SPECIAL.gone}
								icon={<Archive />}
								label='Зникли з Prom'
								n={special[SPECIAL.gone]}
								node={node}
								onSelect={setNode}
							/>
						)}
					</div>
					<div className='mx-3 mt-2 border-t border-zinc-100' />
					{mode === 'fillando' && treeItems.length === 0 && (
						<p className='px-3 py-2 text-sm text-zinc-500'>
							Дерево ще порожнє: його пропонує Claude (classify:stats →
							data/taxonomy.json).
						</p>
					)}
					<Tree
						key={mode}
						items={treeItems}
						counts={counts}
						selected={node}
						onSelect={setNode}
						editable={mode === 'fillando'}
						onAdd={addNode}
						onRename={renameNode}
						onDelete={deleteNode}
						onDrop={
							mode === 'fillando'
								? target => move(dragIds.current, target)
								: undefined
						}
					/>
					{mode === 'fillando' && (
						<div className='flex items-center gap-3 border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-500'>
							<span className='flex items-center gap-1.5'>
								<span className='h-1.5 w-1.5 rounded-full bg-emerald-500' />є на
								Fillando
							</span>
							<span>без позначки — заплановані</span>
						</div>
					)}
				</nav>

				<main className='flex min-w-0 flex-1 flex-col'>
					<div className='grid h-12 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-zinc-200 bg-white px-3 text-sm'>
						<div className='flex min-w-0 items-center gap-3'>
							<input
								className='h-4 w-4 accent-blue-600'
								type='checkbox'
								checked={allVisibleSelected}
								onChange={() =>
									setSelected(s => {
										const n = new Set(s)
										visible.forEach(r =>
											allVisibleSelected ? n.delete(r.id) : n.add(r.id)
										)
										return n
									})
								}
								title='Вибрати всі в списку'
							/>
							<div className='flex min-w-0 items-center gap-1.5'>
								{(() => {
									const parts = node.startsWith('__')
										? [SPECIAL_LABEL[node] ?? '']
										: mode === 'fillando'
											? nodeName(node).split(' › ')
											: [treeItems.find(i => i.id === node)?.name ?? '']
									const up = parts.slice(0, -1).join(' › ')
									return (
										<>
											{up && (
												<>
													<span
														className='min-w-0 shrink-[4] truncate text-zinc-500'
														title={up}
													>
														{up}
													</span>
													<span className='text-zinc-300'>›</span>
												</>
											)}
											<span
												className='min-w-0 truncate font-semibold text-zinc-900'
												title={parts.at(-1)}
											>
												{parts.at(-1)}
											</span>
										</>
									)
								})()}
								<span className='shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 tabular-nums'>
									{visible.length.toLocaleString('uk-UA')}
								</span>
								{notOnShop.length > 0 && notOnShop.length < visible.length && (
									<button
										className='shrink-0 rounded-md px-1.5 py-0.5 text-xs whitespace-nowrap text-blue-600 hover:bg-blue-50'
										title='Виділити товари цього списку, яких ще немає на Fillando'
										onClick={() =>
											setSelected(
												s => new Set([...s, ...notOnShop.map(r => r.id)])
											)
										}
									>
										+ не на Fillando ({notOnShop.length.toLocaleString('uk-UA')}
										)
									</button>
								)}
							</div>
						</div>
						{selected.size > 0 ? (
							<div className='flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 p-1 pl-3 text-sm text-white shadow-sm'>
								<span className='mr-1.5 font-medium tabular-nums'>
									Вибрано {selected.size.toLocaleString('uk-UA')}
									{selectedHere < selected.size && (
										<span className='font-normal text-zinc-400'>
											{' '}
											· тут {selectedHere.toLocaleString('uk-UA')}
										</span>
									)}
								</span>
								{node !== SPECIAL.selected && (
									<button
										className='flex h-7 items-center gap-1.5 rounded-md px-2.5 hover:bg-white/10'
										title='Показати всі вибрані товари, з усіх категорій'
										onClick={() => setNode(SPECIAL.selected)}
									>
										<Check className='h-3.5 w-3.5' />
										Показати
									</button>
								)}
								<button
									className='flex h-7 items-center gap-1.5 rounded-md px-2.5 hover:bg-white/10'
									onClick={() => setPicker([...selected])}
								>
									<Move className='h-3.5 w-3.5' />
									Перенести в…
								</button>
								<button
									className='flex h-7 items-center gap-1.5 rounded-md px-2.5 hover:bg-white/10'
									title={
										allSkipped
											? 'Зняти позначку «не виставляти»'
											: 'Позначити: ці товари на Fillando не виставляємо'
									}
									onClick={() => skip([...selected], !allSkipped)}
								>
									<Ban className='h-3.5 w-3.5' />
									{allSkipped ? 'Повернути' : 'Не виставляти'}
								</button>
								<button
									className='flex h-7 items-center gap-1.5 rounded-md bg-emerald-500 px-2.5 font-medium hover:bg-emerald-400'
									onClick={() => setBatch(true)}
								>
									<Copy className='h-3.5 w-3.5' />
									Список для партії
								</button>
								<button
									title='Зняти вибір'
									className='flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white'
									onClick={() => setSelected(new Set())}
								>
									×
								</button>
							</div>
						) : (
							<span />
						)}
						<span className='hidden justify-self-end truncate text-xs text-zinc-400 xl:block'>
							{selected.size === 0 &&
								'Протягніть мишкою — виділити · з Cmd — зняти · Shift+клік — діапазон'}
						</span>
					</div>
					<div
						ref={scroller}
						className='min-h-0 flex-1 overflow-y-auto'
						onScroll={e =>
							setScroll({
								top: e.currentTarget.scrollTop,
								height: e.currentTarget.clientHeight
							})
						}
					>
						<div
							ref={list}
							className='select-none'
							style={{ height: visible.length * ROW_H, position: 'relative' }}
						>
							{visible.slice(first, last).map((r, i) => (
								<ProductRow
									key={r.id}
									r={r}
									top={(first + i) * ROW_H}
									checked={selected.has(r.id)}
									active={detail === r.id}
									nodeName={mode === 'prom' && r.node ? nodeName(r.node) : null}
									isNew={Date.parse(r.firstSeen) > newAt}
									onCheck={range => toggle(r.id, range)}
									onMouseDown={e => startPaint(e, first + i, selected.has(r.id))}
									onClick={e => clickRow(e, r.id)}
									onDragStart={() => {
										dragIds.current = selected.has(r.id)
											? [...selected]
											: [r.id]
									}}
								/>
							))}
						</div>
					</div>
				</main>

				{detail && (
					<DetailPanel
						id={detail}
						skip={rows.find(r => r.id === detail)?.skip ?? null}
						onSkip={on => skip([detail], on)}
						nodeName={nodeName}
						fillandoChecked={fillandoChecked}
						onClose={() => setDetail(null)}
						onOpen={setDetail}
					/>
				)}
			</div>

			{picker && (
				<NodePicker
					items={
						treeItems.length && mode === 'fillando'
							? treeItems
							: (meta.taxonomy.map(n => ({
									id: n.id,
									name: n.name,
									parent: n.parent
								})) as TreeItem[])
					}
					nodeName={nodeName}
					count={picker.length}
					onPick={target => {
						const ids = picker
						setPicker(null)
						move(ids, target)
					}}
					onClose={() => setPicker(null)}
				/>
			)}
			{batch && (
				<BatchDialog
					ids={[...selected]}
					rows={rows}
					onClose={() => setBatch(false)}
					onDone={text => {
						setBatch(false)
						flash(text)
					}}
				/>
			)}
			{toast && (
				<div className='fixed bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg'>
					{toast}
				</div>
			)}
		</div>
	)
}

function Select<T extends string>({
	value,
	onChange,
	options
}: {
	value: T
	onChange: (v: T) => void
	options: [T, string][]
}) {
	return (
		<select
			className={`${SELECT} ${value !== 'all' ? 'border-blue-300 bg-blue-50 text-blue-800' : ''}`}
			value={value}
			onChange={e => onChange(e.target.value as T)}
		>
			{options.map(([v, l]) => (
				<option key={v} value={v}>
					{l}
				</option>
			))}
		</select>
	)
}

const SPECIAL_LABEL: Record<string, string> = {
	[SPECIAL.all]: 'Усі товари',
	[SPECIAL.unassigned]: 'Нерозкладені',
	[SPECIAL.doubtful]: 'Сумнівні',
	[SPECIAL.gone]: 'Зникли з Prom',
	[SPECIAL.selected]: 'Вибрані'
}

const SELECT =
	'h-8 rounded-md border border-zinc-200 bg-white px-2 text-sm text-zinc-700 outline-none hover:border-zinc-300 focus:border-blue-400'

function Special({
	id,
	icon,
	label,
	n,
	node,
	onSelect,
	onDrop,
	warn,
	accent,
	active: activeProp,
	title
}: {
	id: string
	icon: React.ReactNode
	label: string
	title?: string
	n: number
	node: string
	/** set when the entry is a shortcut to a filter rather than a list of its own */
	active?: boolean
	onSelect: (id: string) => void
	onDrop?: () => void
	/** a non-zero count needs the owner's attention */
	warn?: boolean
	/** the count is the owner's own selection */
	accent?: boolean
}) {
	const active = activeProp ?? node === id
	const [over, setOver] = useState(false)
	return (
		<div
			className={`flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] transition-colors ${active ? 'bg-blue-50 font-medium text-blue-800' : over ? 'bg-blue-50 outline-1 outline-blue-400 outline-dashed' : 'text-zinc-700 hover:bg-zinc-100'}`}
			title={title}
			onClick={() => onSelect(id)}
			onDragOver={onDrop ? e => (e.preventDefault(), setOver(true)) : undefined}
			onDragLeave={() => setOver(false)}
			onDrop={onDrop ? e => (e.preventDefault(), setOver(false), onDrop()) : undefined}
		>
			<span className={active ? 'text-blue-600' : 'text-zinc-400'}>{icon}</span>
			{label}
			<span
				className={`ml-auto rounded-full px-1.5 text-xs tabular-nums ${warn && n > 0 ? 'bg-amber-100 font-medium text-amber-800' : accent ? 'bg-blue-100 font-medium text-blue-800' : active ? 'text-blue-600' : 'text-zinc-400'}`}
			>
				{n.toLocaleString('uk-UA')}
			</span>
		</div>
	)
}

function ProductRow({
	r,
	top,
	checked,
	active,
	nodeName,
	isNew,
	onCheck,
	onMouseDown,
	onClick,
	onDragStart
}: {
	r: Row
	top: number
	checked: boolean
	active: boolean
	nodeName: string | null
	/** appeared on Prom after the mirror's first sync */
	isNew: boolean
	onCheck: (range: boolean) => void
	onMouseDown: (e: React.MouseEvent) => void
	onClick: (e: React.MouseEvent) => void
	onDragStart: () => void
}) {
	const src = thumb(r.image, 100)
	return (
		<div
			draggable={checked}
			onDragStart={onDragStart}
			onMouseDown={onMouseDown}
			onClick={onClick}
			className={`absolute inset-x-0 flex cursor-pointer items-center gap-3 border-b border-zinc-100 px-3 text-sm transition-colors ${active ? 'bg-blue-50 shadow-[inset_3px_0_0_var(--color-blue-600)]' : checked ? 'bg-blue-50/60' : 'bg-white hover:bg-zinc-50'} ${r.gone ? 'opacity-50' : r.skip !== null ? 'opacity-60' : ''}`}
			style={{ top, height: ROW_H }}
		>
			<input
				type='checkbox'
				className='h-4 w-4 accent-blue-600'
				checked={checked}
				onClick={e => {
					e.stopPropagation()
					onCheck(e.shiftKey)
				}}
				onChange={() => {}}
			/>
			{src ? (
				<img
					src={src}
					alt=''
					loading='lazy'
					className='h-12 w-12 shrink-0 rounded-md border border-zinc-100 bg-white object-contain'
				/>
			) : (
				<div className='h-12 w-12 shrink-0 rounded-md bg-zinc-100' />
			)}
			<div className='min-w-0 flex-1'>
				<div className='truncate text-zinc-900'>{r.name}</div>
				<div className='truncate text-xs text-zinc-500'>
					{r.sku && <span className='mr-2 font-mono'>{r.sku}</span>}
					{r.brand && <span className='mr-2'>{r.brand}</span>}
					{nodeName ? (
						<span className='text-blue-700'>→ {nodeName}</span>
					) : (
						<span title='Категорія порталу Prom'>{r.category}</span>
					)}
				</div>
			</div>
			<div className='flex shrink-0 items-center gap-1.5 text-xs'>
				{isNew && (
					<Badge
						tone='violet'
						title={`З'явився на Prom ${new Date(r.firstSeen).toLocaleDateString('uk-UA')}`}
					>
						нове
					</Badge>
				)}
				{r.skip !== null && (
					<Badge tone='rose' title={r.skip || 'Без причини'}>
						не виставляти
					</Badge>
				)}
				{r.confidence === 'low' && (
					<Badge tone='amber' title='Сумнівна розкладка'>
						?
					</Badge>
				)}
				{r.source === 'owner' && (
					<Badge tone='zinc' title='Розклали ви'>
						ви
					</Badge>
				)}
				{r.fillando && (
					<Badge tone={r.fillando === 'active' ? 'emerald' : 'sky'}>
						{FILLANDO[r.fillando] ?? r.fillando}
					</Badge>
				)}
				{r.status !== 'on_display' && (
					<Badge tone='zinc'>{STATUS[r.status ?? ''] ?? r.status}</Badge>
				)}
				<span
					className={`flex w-24 items-center gap-1.5 ${r.presence === 'available' || r.presence === 'order' ? 'text-emerald-700' : 'text-zinc-400'}`}
				>
					<span
						className={`h-1.5 w-1.5 rounded-full ${r.presence === 'available' || r.presence === 'order' ? 'bg-emerald-500' : 'bg-zinc-300'}`}
					/>
					{PRESENCE[r.presence ?? ''] ?? r.presence}
				</span>
			</div>
			<div className='w-24 shrink-0 text-right font-semibold text-zinc-900 tabular-nums'>
				{uah(r.price)}
			</div>
		</div>
	)
}

function Badge({
	tone,
	title,
	children
}: {
	tone: 'amber' | 'zinc' | 'emerald' | 'sky' | 'violet' | 'rose'
	title?: string
	children: React.ReactNode
}) {
	const cls = {
		amber: 'bg-amber-100 text-amber-800',
		zinc: 'bg-zinc-100 text-zinc-600',
		emerald: 'bg-emerald-100 text-emerald-800',
		sky: 'bg-sky-100 text-sky-800',
		violet: 'bg-violet-100 text-violet-800',
		rose: 'bg-rose-100 text-rose-800'
	}[tone]
	return (
		<span title={title} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>
			{children}
		</span>
	)
}

function NodePicker({
	items,
	nodeName,
	count,
	onPick,
	onClose
}: {
	items: TreeItem[]
	nodeName: (id: string) => string
	count: number
	onPick: (id: string | null) => void
	onClose: () => void
}) {
	const [q, setQ] = useState('')
	const list = useMemo(() => {
		const words = q.toLowerCase().split(/\s+/).filter(Boolean)
		return items
			.map(i => ({ id: i.id, path: nodeName(i.id) }))
			.filter(i => words.every(w => i.path.toLowerCase().includes(w)))
			.sort((a, b) => a.path.localeCompare(b.path, 'uk'))
	}, [items, q, nodeName])
	return (
		<Modal onClose={onClose} title={`Перенести ${count} товарів у…`}>
			<input
				autoFocus
				className='mb-2 w-full rounded border border-zinc-300 px-2 py-1'
				placeholder='Пошук категорії'
				value={q}
				onChange={e => setQ(e.target.value)}
				onKeyDown={e => e.key === 'Enter' && list[0] && onPick(list[0].id)}
			/>
			<div className='max-h-96 overflow-y-auto text-sm'>
				<button
					className='block w-full rounded px-2 py-1 text-left text-zinc-500 hover:bg-zinc-100'
					onClick={() => onPick(null)}
				>
					⚠ Нерозкладені (зняти розкладку)
				</button>
				{list.map(i => (
					<button
						key={i.id}
						className='block w-full rounded px-2 py-1 text-left hover:bg-blue-50'
						onClick={() => onPick(i.id)}
					>
						{i.path}
					</button>
				))}
			</div>
		</Modal>
	)
}

/** The list the owner pastes to Claude for prom-import: name, sku, Prom ID, price — tab-separated. */
export function batchText(picked: Row[]) {
	return picked
		.map(r => [r.name, r.sku ?? '', r.id, r.price != null ? r.price.toFixed(2) : ''].join('\t'))
		.join('\n')
}

function BatchDialog({
	ids,
	rows,
	onClose,
	onDone
}: {
	ids: string[]
	rows: Row[]
	onClose: () => void
	onDone: (text: string) => void
}) {
	const picked = useMemo(() => {
		const set = new Set(ids)
		return rows.filter(r => set.has(r.id))
	}, [rows, ids])
	const onShop = picked.filter(r => r.fillando)
	const skipped = picked.filter(r => r.skip !== null)
	const text = useMemo(() => batchText(picked), [picked])
	const copy = async () => {
		await navigator.clipboard.writeText(text)
		onDone(`Скопійовано ${picked.length} рядків: вставте в чат Claude і назвіть партію`)
	}
	return (
		<Modal onClose={onClose} title={`Список для партії: ${picked.length} товарів`}>
			<p className='mb-2 text-sm text-zinc-600'>
				Назва, артикул, Prom ID, ціна. Скопіюйте й вставте в чат Claude з назвою партії —
				далі звичайні кроки prom-import. Категорію з дерева скіл підставить сам.
			</p>
			{onShop.length > 0 && (
				<p className='mb-2 text-sm text-amber-700'>
					{onShop.length} з них уже є на Fillando:{' '}
					{onShop
						.slice(0, 5)
						.map(r => r.sku || r.id)
						.join(', ')}
					{onShop.length > 5 && '…'}
				</p>
			)}
			{skipped.length > 0 && (
				<p className='mb-2 text-sm text-rose-700'>
					{skipped.length} з них позначені «не виставляти»:{' '}
					{skipped
						.slice(0, 5)
						.map(r => r.sku || r.id)
						.join(', ')}
					{skipped.length > 5 && '…'}
				</p>
			)}
			<textarea
				readOnly
				className='h-56 w-full rounded border border-zinc-300 p-2 font-mono text-xs whitespace-pre'
				value={text}
				onFocus={e => e.currentTarget.select()}
			/>
			<div className='mt-3 flex justify-end gap-2'>
				<button className='px-3 py-1 text-sm' onClick={onClose}>
					Закрити
				</button>
				<button
					autoFocus
					className='rounded bg-emerald-600 px-3 py-1 text-sm text-white'
					onClick={copy}
				>
					Скопіювати
				</button>
			</div>
		</Modal>
	)
}

function Modal({
	title,
	onClose,
	children
}: {
	title: string
	onClose: () => void
	children: React.ReactNode
}) {
	useEffect(() => {
		const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
		window.addEventListener('keydown', esc)
		return () => window.removeEventListener('keydown', esc)
	}, [onClose])
	return (
		<div
			className='fixed inset-0 z-10 flex items-start justify-center bg-black/30 pt-24'
			onClick={onClose}
		>
			<div
				className='w-[560px] rounded-lg bg-white p-4 shadow-xl'
				onClick={e => e.stopPropagation()}
			>
				<h2 className='mb-3 font-semibold'>{title}</h2>
				{children}
			</div>
		</div>
	)
}
