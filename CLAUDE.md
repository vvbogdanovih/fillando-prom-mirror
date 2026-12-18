# CLAUDE.md — fillando-prom-mirror

Локальна копія Prom-магазину NicePrice (~17 000 товарів), розкладена за деревом категорій Fillando.
Інструмент лише для власника: переглядати асортимент, розкладати товари й набирати з них партії для
скіла `prom-import` мета-репо. Remote — `vvbogdanovih/fillando-prom-mirror` (GitHub), але в
`repos.manifest` його немає (`clone-all.sh` не бачить); працюємо в одній гілці `main`.

Батьківський контекст — `../../CLAUDE.md` (fillando-meta) і скіл `../../.claude/skills/prom-import/`.

## Заборони

- **Сам інструмент на Prom нічого не пише.** Лише `GET` API продавця і публічні сторінки товарів. Єдиний
  запис на Prom — перенесення товарів у групи: окремими скриптами, лише група, і кожна порція тільки після
  явного «так» власника (`docs/prom-groups.md`).
- **Fillando — лише читання** (`sync:fillando`: GET + оновлення сесії). Створення товарів і категорій
  робить prom-import.
- Секрети (`PROM_API_KEY`, cookie адміна, паролі) не виводити й не копіювати в нові файли.

## Дані

- `.cache/mirror.sqlite` — кеш Prom (товари, групи продавця, характеристики, статус на Fillando); не в git,
  перебудовується `yarn sync:*`.
- `data/taxonomy.json` — дерево `{id, name, parent, fillando_slug, planned, prom_group_id}`.
- `data/rules.json` — `keywords` (regex по назві; `portals` — лише в цих категоріях), `portal` (категорія
  порталу Prom → вузол; `split` — товари з назвою за regex в інший вузол, можна список, спрацьовує перший
  збіг; `mixed` — вердикт лише з неї сумнівний), `groups` (група продавця → вузол).
- `data/assignments.json` — `{prom_id: {node, source: rule|claude|owner, confidence, note, at}}`.
- `data/skips.json` — «не виставляти» (власник): `{prom_id: {note?, at}}`; товар лишається у вузлі.

Вузол із `fillando_slug` — наявна категорія Fillando; `planned: true` — запропонована (створюється кроком 4
prom-import, після чого `yarn taxonomy:seed` робить її справжньою). Пріоритет рішень: **owner > claude >
rule**; `classify:apply` переписує лише `rule`, `classify:claude` не чіпає `owner`, синхронізація з Prom
`data/` не чіпає. Файли пишуться атомарно, запис на рядок; комітити `data/` осмисленими порціями (`data: …`).

**Вузол = група на Prom** (`prom_group_id`). Дерево й `assignments.json` — джерело правди: після змін у
розкладці товар треба перенести й на Prom — лише група, лише після явного «так» власника; процедура —
`docs/prom-groups.md`.

## Команди

```bash
yarn dev                     # http://127.0.0.1:9101
yarn dev:t                   # + Cloudflare quick tunnel (*.trycloudflare.com), без пароля
yarn sync:prom [--limit N]   # товари й групи з API (~1 хв на 17 000); нові → «Нерозкладені», зниклі → gone
yarn sync:attrs [--limit N] [--retry-failed] [--ids a,b]   # характеристики зі сторінок, ~1 с/товар, з місця зупинки
yarn sync:fillando [--base URL]   # статус на Fillando за prom_id (GET); за замовчуванням прод
yarn sync:fillando --from-batches # без мережі: товари ще не почищених партій prom-import (tmp/products/_upload)
yarn taxonomy:seed           # категорії з реєстру prom-import (tmp/products/categories.json) → дерево
yarn classify:stats          # зведення за категоріями порталу → .cache/stats.json
yarn classify:import <f…>    # мапа категорій порталу від Claude → листки + rules.portal
yarn classify:apply [--dry-run]   # застосувати правила
yarn classify:review [--what low|unassigned] [--limit N] [--out f]   # що переглянути Claude
yarn classify:claude <f>     # рішення Claude по товарах [{prom_id, node, note?, confidence?}]
yarn test && yarn typecheck
```

Ключ Prom: `PROM_API_KEY` з `.env` (пише `bash scripts/sync-env.sh` мета-репо), інакше з
`../fillando-be/.env`. Логін Fillando — `../../tmp/.fillando-admin.env` (`FILLANDO_COOKIE` для проду;
`FILLANDO_EMAIL`/`FILLANDO_PASSWORD` для локального бекенду).

**Розкладка товарів** (рішення за категоріями порталу, `classify:*`, фінальний прохід, пастка Tesla/`split`) —
`docs/classification.md`; читати перед будь-яким `classify:import`/`classify:claude`.

## Що виставляти далі (власник, 14.12.2026)

- **«Не виставляти»** — кнопка в панелі вибраних і в картці товару (причина необов'язкова), знімається тією ж
  кнопкою («Повернути»). Пишеться в `data/skips.json`; розкладку не чіпає.
- **«Чекають рішення»** (ліва панель і фільтр «Рішення») — товари, яких ще немає на Fillando й не позначених
  «не виставляти», у вузлах, де вже є хоч один товар Fillando: нове в групах, які ми вже продаємо, і те, що
  лишилось. Лічильники дерева з цим фільтром показують, де саме. Разом із «Наявність: є» — що можна брати.
- **«нове»** — товар з'явився на Prom після першої синхронізації дзеркала (`first_seen` пізніше за день від
  найранішого). Список «чекають» живий лише зі свіжим статусом Fillando: після кожної публікації партії —
  `yarn sync:fillando` (або `--from-batches`, поки cookie немає).
- `batch_table.py init` (prom-import) ставить питання, якщо в партію потрапив товар із `skips.json`.

## Партія для prom-import

Кнопка «Список для партії» нічого не пише на диск: показує вибрані товари рядками «назва ⇥ артикул ⇥
Prom ID ⇥ ціна» і копіює їх. Власник вставляє список у чат з назвою партії, далі — звичайні кроки скіла
prom-import. `batch_table.py init` сам бере `category` з `data/assignments.json` + `data/taxonomy.json`
цього репо за `prom_id`; для запланованого вузла додає питання власнику.

## Підводні камені

- Prom `products/list` віддає сторінки по `last_id`, і сторінка буває неповною посеред списку: кінець —
  лише порожня сторінка (на 17 000 товарах обрізало до 699).
- Prom має варіації (`variation_group_id`): це підказка для групування SKU у prom-import.
- `node:sqlite` вбудований у Node ≥ 22.13; тут Node 26.
