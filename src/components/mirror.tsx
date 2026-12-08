'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DetailPanel } from './detail'
import {
	api,
	decode,
	EMPTY_FILTERS,
	FILLANDO,
	matches,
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
	const filtered = useMemo(
		() => (rows ?? []).filter(r => matches(r, filters, words)),
		[rows, filters, words]
	)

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
			default:
				return filtered.filter(r =>
					mode === 'fillando'
						? r.node && subtree.has(r.node)
						: r.groupId != null && subtree.has(`g${r.groupId}`)
				)
		}
	}, [filtered, node, subtree, mode])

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
	const attrsOk = meta.attrs.reduce((s, a) => s + a.n, 0)

	return (
		<div className='flex h-full flex-col'>
			<header className='flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2'>
				<h1 className='mr-2 font-semibold'>Prom · NicePrice</h1>
				<input
					className='w-80 rounded border border-zinc-300 px-2 py-1 text-sm'
					placeholder='Пошук: назва, артикул, Prom ID, бренд'
					value={filters.q}
					onChange={e => setFilters(f => ({ ...f, q: e.target.value }))}
				/>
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
						['off', 'Немає на Fillando']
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
						className='rounded border border-zinc-300 px-1 py-1 text-sm'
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
						className='text-sm text-blue-600 hover:underline'
						onClick={() => setFilters(EMPTY_FILTERS)}
					>
						скинути
					</button>
				)}
				<span className='ml-auto text-xs text-zinc-500' title={lastSync?.note}>
					Prom:{' '}
					{lastSync ? new Date(lastSync.at).toLocaleString('uk-UA') : 'не синхронізовано'}{' '}
					· характеристик {attrsOk}/{rows.length}
				</span>
			</header>

			<div className='flex min-h-0 flex-1'>
				<nav className='flex w-80 shrink-0 flex-col border-r border-zinc-200 bg-white'>
					<div className='flex border-b border-zinc-200 text-sm'>
						{(['fillando', 'prom'] as const).map(m => (
							<button
								key={m}
								className={`flex-1 py-2 ${mode === m ? 'border-b-2 border-blue-600 font-medium' : 'text-zinc-500'}`}
								onClick={() => {
									setMode(m)
									setNode(SPECIAL.all)
								}}
							>
								{m === 'fillando' ? 'Дерево Fillando' : 'Як на Prom'}
							</button>
						))}
					</div>
					<div className='flex-1 overflow-y-auto p-2'>
						<Special
							id={SPECIAL.all}
							label='Усі товари'
							n={special[SPECIAL.all]}
							node={node}
							onSelect={setNode}
						/>
						{mode === 'fillando' && (
							<>
								<Special
									id={SPECIAL.unassigned}
									label='⚠ Нерозкладені'
									n={special[SPECIAL.unassigned]}
									node={node}
									onSelect={setNode}
									onDrop={() => move(dragIds.current, null)}
								/>
								<Special
									id={SPECIAL.doubtful}
									label='? Сумнівні'
									n={special[SPECIAL.doubtful]}
									node={node}
									onSelect={setNode}
								/>
							</>
						)}
						{special[SPECIAL.gone] > 0 && (
							<Special
								id={SPECIAL.gone}
								label='Зникли з Prom'
								n={special[SPECIAL.gone]}
								node={node}
								onSelect={setNode}
							/>
						)}
						<div className='my-2 border-t border-zinc-100' />
						{mode === 'fillando' && treeItems.length === 0 && (
							<p className='px-1 text-sm text-zinc-500'>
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
							<button
								className='mt-2 px-1 text-sm text-blue-600 hover:underline'
								onClick={() => addNode(null)}
							>
								＋ категорія верхнього рівня
							</button>
						)}
					</div>
				</nav>

				<main className='flex min-w-0 flex-1 flex-col'>
					<div className='flex items-center gap-3 border-b border-zinc-200 bg-white px-3 py-1.5 text-sm'>
						<input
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
						<span className='text-zinc-600'>
							{node.startsWith('__') ? (
								''
							) : (
								<b className='mr-1'>
									{mode === 'fillando'
										? nodeName(node)
										: treeItems.find(i => i.id === node)?.name}
								</b>
							)}
							{visible.length.toLocaleString('uk-UA')} товарів
						</span>
						{selected.size > 0 && (
							<>
								<span className='ml-4 font-medium'>Вибрано {selected.size}</span>
								<button
									className='rounded bg-blue-600 px-2 py-0.5 text-white'
									onClick={() => setPicker([...selected])}
								>
									Перенести в…
								</button>
								<button
									className='rounded bg-emerald-600 px-2 py-0.5 text-white'
									onClick={() => setBatch(true)}
								>
									Створити партію
								</button>
								<button
									className='text-zinc-500 hover:underline'
									onClick={() => setSelected(new Set())}
								>
									зняти вибір
								</button>
							</>
						)}
						<span className='ml-auto text-xs text-zinc-400'>
							Shift+клік — діапазон; рядки можна перетягувати на дерево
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
						<div style={{ height: visible.length * ROW_H, position: 'relative' }}>
							{visible.slice(first, last).map((r, i) => (
								<ProductRow
									key={r.id}
									r={r}
									top={(first + i) * ROW_H}
									checked={selected.has(r.id)}
									active={detail === r.id}
									nodeName={mode === 'prom' && r.node ? nodeName(r.node) : null}
									onCheck={range => toggle(r.id, range)}
									onOpen={() => setDetail(r.id)}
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
						nodeName={nodeName}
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
						setSelected(new Set())
						flash(text)
					}}
				/>
			)}
			{toast && (
				<div className='fixed bottom-4 left-1/2 -translate-x-1/2 rounded bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg'>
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
			className='rounded border border-zinc-300 px-1 py-1 text-sm'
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

function Special({
	id,
	label,
	n,
	node,
	onSelect,
	onDrop
}: {
	id: string
	label: string
	n: number
	node: string
	onSelect: (id: string) => void
	onDrop?: () => void
}) {
	return (
		<div
			className={`flex cursor-pointer items-center rounded px-2 py-0.5 text-sm ${node === id ? 'bg-blue-600 text-white' : 'hover:bg-zinc-200'}`}
			onClick={() => onSelect(id)}
			onDragOver={onDrop ? e => e.preventDefault() : undefined}
			onDrop={onDrop ? e => (e.preventDefault(), onDrop()) : undefined}
		>
			{label}
			<span className='ml-auto text-xs tabular-nums opacity-70'>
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
	onCheck,
	onOpen,
	onDragStart
}: {
	r: Row
	top: number
	checked: boolean
	active: boolean
	nodeName: string | null
	onCheck: (range: boolean) => void
	onOpen: () => void
	onDragStart: () => void
}) {
	const src = thumb(r.image, 100)
	return (
		<div
			draggable
			onDragStart={onDragStart}
			onClick={onOpen}
			className={`absolute inset-x-0 flex cursor-pointer items-center gap-3 border-b border-zinc-100 px-3 text-sm ${active ? 'bg-blue-50' : checked ? 'bg-amber-50' : 'bg-white hover:bg-zinc-50'} ${r.gone ? 'opacity-50' : ''}`}
			style={{ top, height: ROW_H }}
		>
			<input
				type='checkbox'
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
					className='h-12 w-12 shrink-0 rounded object-contain'
				/>
			) : (
				<div className='h-12 w-12 shrink-0 rounded bg-zinc-100' />
			)}
			<div className='min-w-0 flex-1'>
				<div className='truncate'>{r.name}</div>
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
					className={
						r.presence === 'available' || r.presence === 'order'
							? 'text-emerald-700'
							: 'text-zinc-400'
					}
				>
					{PRESENCE[r.presence ?? ''] ?? r.presence}
				</span>
			</div>
			<div className='w-24 shrink-0 text-right font-medium tabular-nums'>{uah(r.price)}</div>
		</div>
	)
}

function Badge({
	tone,
	title,
	children
}: {
	tone: 'amber' | 'zinc' | 'emerald' | 'sky'
	title?: string
	children: React.ReactNode
}) {
	const cls = {
		amber: 'bg-amber-100 text-amber-800',
		zinc: 'bg-zinc-100 text-zinc-600',
		emerald: 'bg-emerald-100 text-emerald-800',
		sky: 'bg-sky-100 text-sky-800'
	}[tone]
	return (
		<span title={title} className={`rounded px-1.5 py-0.5 ${cls}`}>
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
	const [name, setName] = useState('')
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState<string | null>(null)
	const picked = useMemo(() => rows.filter(r => ids.includes(r.id)), [rows, ids])
	const onShop = picked.filter(r => r.fillando)
	const submit = async () => {
		setBusy(true)
		setErr(null)
		try {
			const res = await api<{ dir: string; count: number; warnings: string[] }>(
				'/api/batches',
				{ method: 'POST', body: { name, prom_ids: ids } }
			)
			onDone(`Партія «${name}»: ${res.count} позицій → ${res.dir}/rows.json`)
		} catch (e) {
			setErr(e instanceof Error ? e.message : String(e))
			setBusy(false)
		}
	}
	return (
		<Modal onClose={onClose} title={`Партія prom-import з ${ids.length} товарів`}>
			<p className='mb-2 text-sm text-zinc-600'>
				Буде створено <code>tmp/products/_raw/&lt;назва&gt;/rows.json</code> і{' '}
				<code>mirror_hints.json</code> з категорією кожного товару. Далі — звичайні кроки
				скіла prom-import, починаючи з <code>fetch_prom.py</code>.
			</p>
			<input
				autoFocus
				className='mb-2 w-full rounded border border-zinc-300 px-2 py-1'
				placeholder='Назва партії, напр. Мийки'
				value={name}
				onChange={e => setName(e.target.value)}
				onKeyDown={e => e.key === 'Enter' && name && submit()}
			/>
			{onShop.length > 0 && (
				<p className='mb-2 text-sm text-amber-700'>
					{onShop.length} з них уже є на Fillando.
				</p>
			)}
			{err && <p className='mb-2 text-sm text-red-600'>{err}</p>}
			<div className='max-h-48 overflow-y-auto text-xs text-zinc-600'>
				{picked.slice(0, 200).map(r => (
					<div key={r.id} className='truncate'>
						{r.sku && <span className='mr-2 font-mono'>{r.sku}</span>}
						{r.name}
					</div>
				))}
			</div>
			<div className='mt-3 flex justify-end gap-2'>
				<button className='px-3 py-1 text-sm' onClick={onClose}>
					Скасувати
				</button>
				<button
					disabled={!name || busy}
					className='rounded bg-emerald-600 px-3 py-1 text-sm text-white disabled:opacity-50'
					onClick={submit}
				>
					Створити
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
