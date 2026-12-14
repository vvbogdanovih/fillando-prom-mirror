'use client'

import { useEffect, useState } from 'react'
import { api, FILLANDO, PRESENCE, STATUS, thumb, uah } from './model'

type Detail = {
	prom_id: string
	name: string
	name_ru: string | null
	sku: string | null
	price: number | null
	presence: string | null
	status: string | null
	category_id: number | null
	category_caption: string | null
	group_name: string | null
	description: string | null
	keywords: string | null
	images: string[]
	date_modified: string | null
	gone: number
	attributes: {
		status: string
		url: string | null
		attrs: { group: string | null; name: string; value: string }[]
	} | null
	fillando: {
		product_id: string
		product_name: string
		category_slug: string | null
		variant_status: string | null
		base: string
	} | null
	assignment: {
		node: string
		source: string
		confidence: string
		note?: string
		at: string
	} | null
	siblings: { prom_id: string; name: string; sku: string | null }[]
}

const SOURCE: Record<string, string> = { rule: 'правило', claude: 'Claude', owner: 'ви' }
const CONF: Record<string, string> = { high: 'впевнено', medium: 'імовірно', low: 'сумнівно' }

export function DetailPanel({
	id,
	skip,
	onSkip,
	nodeName,
	fillandoChecked,
	onClose,
	onOpen
}: {
	id: string
	/** the owner's «не виставляти»: reason, '' without one, null when not marked */
	skip: string | null
	onSkip: (on: boolean) => void
	nodeName: (id: string) => string
	fillandoChecked: boolean
	onClose: () => void
	onOpen: (id: string) => void
}) {
	const [d, setD] = useState<Detail | null>(null)
	const [err, setErr] = useState<string | null>(null)
	const [img, setImg] = useState(0)
	useEffect(() => {
		let live = true
		setD(null)
		setImg(0)
		api<Detail>(`/api/products/${id}`)
			.then(x => live && setD(x))
			.catch(e => live && setErr(String(e.message)))
		return () => {
			live = false
		}
	}, [id])

	return (
		<aside className='flex h-full w-[460px] shrink-0 flex-col border-l border-zinc-200 bg-white'>
			<div className='flex items-center gap-2 border-b border-zinc-200 px-4 py-2'>
				<span className='text-xs text-zinc-500'>Prom {id}</span>
				<a
					className='text-xs text-blue-600 hover:underline'
					href={`https://prom.ua/ua/p${id}-x.html`}
					target='_blank'
					rel='noreferrer'
				>
					сторінка на Prom ↗
				</a>
				<button
					className={`ml-auto rounded-md px-2 py-0.5 text-xs ${skip !== null ? 'bg-rose-100 text-rose-800 hover:bg-rose-200' : 'text-zinc-600 hover:bg-zinc-100'}`}
					title={
						skip !== null
							? `Не виставляти${skip ? `: ${skip}` : ''}. Натисніть, щоб зняти позначку`
							: 'Позначити: на Fillando не виставляємо'
					}
					onClick={() => onSkip(skip === null)}
				>
					{skip !== null ? 'не виставляти ✕' : 'Не виставляти'}
				</button>
				<button
					className='px-2 text-lg text-zinc-500 hover:text-zinc-900'
					onClick={onClose}
				>
					×
				</button>
			</div>
			{err && <p className='p-4 text-sm text-red-600'>{err}</p>}
			{!d && !err && <p className='p-4 text-sm text-zinc-500'>Завантаження…</p>}
			{d && (
				<div className='flex-1 space-y-4 overflow-y-auto p-4 text-sm'>
					{d.images.length > 0 && (
						<div>
							<img
								src={thumb(d.images[img], 640)!}
								alt=''
								className='aspect-square w-full rounded border border-zinc-100 object-contain'
							/>
							{d.images.length > 1 && (
								<div className='mt-2 flex flex-wrap gap-1'>
									{d.images.map((u, i) => (
										<img
											key={u}
											src={thumb(u, 100)!}
											alt=''
											onClick={() => setImg(i)}
											className={`h-12 w-12 cursor-pointer rounded border object-contain ${i === img ? 'border-blue-600' : 'border-zinc-200'}`}
										/>
									))}
								</div>
							)}
						</div>
					)}
					<div>
						<h2 className='text-base leading-snug font-semibold'>{d.name}</h2>
						<p className='mt-1 text-zinc-600'>
							{d.sku && <span className='mr-3 font-mono'>{d.sku}</span>}
							<span className='mr-3 font-medium text-zinc-900'>{uah(d.price)}</span>
							{STATUS[d.status ?? ''] ?? d.status} ·{' '}
							{PRESENCE[d.presence ?? ''] ?? d.presence}
							{d.gone ? ' · зник з Prom' : ''}
						</p>
					</div>
					<dl className='grid grid-cols-[130px_1fr] gap-x-3 gap-y-1'>
						<dt className='text-zinc-500'>Розкладка</dt>
						<dd>
							{d.assignment ? (
								<>
									<b>{nodeName(d.assignment.node)}</b>{' '}
									<span className='text-zinc-500'>
										({SOURCE[d.assignment.source] ?? d.assignment.source},{' '}
										{CONF[d.assignment.confidence] ?? d.assignment.confidence})
									</span>
									{d.assignment.note && (
										<div className='text-xs text-zinc-500'>
											{d.assignment.note}
										</div>
									)}
								</>
							) : (
								<span className='text-zinc-500'>нерозкладений</span>
							)}
						</dd>
						<dt className='text-zinc-500'>Група на Prom</dt>
						<dd>{d.group_name ?? '—'}</dd>
						<dt className='text-zinc-500'>Категорія порталу</dt>
						<dd>
							{d.category_caption ?? '—'}{' '}
							<span className='text-xs text-zinc-400'>{d.category_id}</span>
						</dd>
						<dt className='text-zinc-500'>Fillando</dt>
						<dd>
							{d.fillando ? (
								<>
									{FILLANDO[d.fillando.variant_status ?? 'draft'] ??
										d.fillando.variant_status}{' '}
									· {d.fillando.category_slug}
									<div className='text-xs text-zinc-500'>
										{d.fillando.product_name}
									</div>
								</>
							) : (
								<span className='text-zinc-500'>
									{fillandoChecked ? (
										'немає'
									) : (
										<>
											невідомо
											<div className='text-xs text-zinc-400'>
												повну перевірку ще не запускали: yarn sync:fillando
											</div>
										</>
									)}
								</span>
							)}
						</dd>
					</dl>
					{d.siblings.length > 0 && (
						<div>
							<h3 className='mb-1 font-medium'>
								Варіації на Prom ({d.siblings.length})
							</h3>
							<ul className='space-y-0.5'>
								{d.siblings.map(s => (
									<li key={s.prom_id}>
										<button
											className='text-left text-blue-700 hover:underline'
											onClick={() => onOpen(s.prom_id)}
										>
											{s.sku ? (
												<span className='mr-2 font-mono text-xs'>
													{s.sku}
												</span>
											) : null}
											{s.name}
										</button>
									</li>
								))}
							</ul>
						</div>
					)}
					<div>
						<h3 className='mb-1 font-medium'>Характеристики</h3>
						{!d.attributes && (
							<p className='text-zinc-500'>ще не зібрані (yarn sync:attrs)</p>
						)}
						{d.attributes?.status === 'ok' && d.attributes.attrs.length === 0 && (
							<p className='text-zinc-500'>на Prom немає</p>
						)}
						{d.attributes && d.attributes.status !== 'ok' && (
							<p className='text-zinc-500'>сторінка: {d.attributes.status}</p>
						)}
						{d.attributes && d.attributes.attrs.length > 0 && (
							<dl className='grid grid-cols-[1fr_1fr] gap-x-3 gap-y-0.5'>
								{d.attributes.attrs.map((a, i) => (
									<div key={i} className='contents'>
										<dt className='text-zinc-500'>{a.name}</dt>
										<dd>{a.value}</dd>
									</div>
								))}
							</dl>
						)}
					</div>
					{d.description && (
						<div>
							<h3 className='mb-1 font-medium'>Опис на Prom</h3>
							{/* Seller HTML from Prom: shown as plain text, never as markup */}
							<p className='whitespace-pre-line text-zinc-700'>
								{htmlToText(d.description)}
							</p>
						</div>
					)}
				</div>
			)}
		</aside>
	)
}

function htmlToText(html: string) {
	const doc = new DOMParser().parseFromString(
		html.replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n'),
		'text/html'
	)
	return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}
