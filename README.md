# fillando-prom-mirror

Локальний «Prom»: усі товари магазину NicePrice з Prom, розкладені за деревом категорій Fillando.

```bash
yarn install
yarn sync:prom          # стягнути товари й групи (≈1 хв)
yarn dev                # http://127.0.0.1:9100
```

- Ліворуч — «Дерево Fillando» (розкладка) або «Як на Prom» (групи продавця, для порівняння).
- Товари можна перетягнути на вузол дерева або вибрати кілька й натиснути «Перенести в…».
- «Створити партію» готує `tmp/products/_raw/<назва>/rows.json` для скіла prom-import.
- Оновлення: `yarn sync:prom` (ціни, наявність, нові товари), `yarn sync:attrs` (характеристики),
  `yarn sync:fillando` (що вже є на Fillando). Розкладка при цьому не скидається.

Деталі й правила — у [CLAUDE.md](CLAUDE.md).
