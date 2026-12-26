// Rebuilds supabase/seed.sql from src/lib/seed.ts:  node scripts/make-seed-sql.mjs
import { writeFileSync } from 'node:fs'
import { defaultSettings, seedProducts } from '../src/lib/seed.ts'
const q = (v) => (v === null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${(typeof v === 'object' ? JSON.stringify(v) : v).replaceAll("'", "''")}'`)
const cols = ['id', 'slug', 'name', 'category', 'type', 'description', 'price', 'was_price', 'unit', 'min_qty', 'stock', 'options', 'images', 'display', 'sample', 'featured', 'published', 'created_at']
writeFileSync(new URL('../supabase/seed.sql', import.meta.url), `-- Starting products and shop details. Run once, after setup.sql.
insert into public.settings (id, data) values (1, ${q(defaultSettings)}) on conflict (id) do nothing;

insert into public.products (${cols.join(', ')}) values
${seedProducts.map((p) => `(${cols.map((c) => q(p[c] ?? null)).join(', ')})`).join(',\n')}
on conflict (id) do nothing;
`)
