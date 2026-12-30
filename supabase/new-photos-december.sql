-- For a shop that is already running: adds the six laces photographed in December 2026 and gives the
-- black and white cotton lace its three designs. Run once in the SQL Editor, after the site with the new photos is live.
-- Safe to run again. Prices, stock and anything the owner has already changed are left alone.
begin;
insert into public.products (id, slug, name, category, type, description, price, was_price, unit, min_qty, stock, options, images, display, sample, featured, published, created_at) values
('00000000-0000-4000-8000-000000000501', 'lilac-gold-beaded-lace', 'Lilac and gold beaded lace', 'Coloured beaded lace', 'Coloured bridal beaded lace', 'Lilac pearls and sequins fan out from beaded flowers, outlined in gold beads on soft net.', null, null, 'yard', 1, null, '[]', '["/images/beaded-lilac-gold.webp","/images/beaded-lilac-gold-drape.webp"]', '/images/worn/lilac-gold-beaded-lace.webp', true, true, true, '2026-12-30T12:01:00.000Z'),
('00000000-0000-4000-8000-000000000502', 'lime-beaded-lace', 'Lime green beaded lace', 'Coloured beaded lace', 'Coloured bridal beaded lace', 'Long pale green beads and small lime pearls in a mirrored pattern that opens like wings.', null, null, 'yard', 1, null, '[]', '["/images/beaded-lime.webp"]', '/images/worn/lime-beaded-lace.webp', true, true, true, '2026-12-30T12:00:59.000Z'),
('00000000-0000-4000-8000-000000000503', 'red-fringe-beaded-lace', 'Red beaded lace with fringe', 'Coloured beaded lace', 'Coloured bridal beaded lace', 'Red pearls and deep red glass beads in layered points, with beaded fringe that moves as you walk.', null, null, 'yard', 1, null, '[]', '["/images/beaded-red-fringe.webp"]', '/images/worn/red-fringe-beaded-lace.webp', true, true, true, '2026-12-30T12:00:58.000Z'),
('00000000-0000-4000-8000-000000000504', 'ivory-pearl-drop-lace', 'Ivory pearl drop lace', 'White beaded lace', 'Bridal lace', 'Fine lines of clear beads ending in small pearls, falling like rain on ivory net.', null, null, 'yard', 1, null, '[]', '["/images/beaded-ivory-pearl.webp"]', '/images/worn/ivory-pearl-drop-lace.webp', true, true, true, '2026-12-30T12:00:57.000Z'),
('00000000-0000-4000-8000-000000000505', 'red-beaded-lace', 'Red beaded lace', 'Coloured beaded lace', 'Coloured bridal beaded lace', 'Deep red glass beads, sequins and clusters of red pearls on red net, with a beaded border.', null, null, 'yard', 1, null, '[]', '["/images/beaded-red-bugle.webp"]', '/images/worn/red-beaded-lace.webp', true, false, true, '2026-12-30T12:00:56.000Z'),
('00000000-0000-4000-8000-000000000506', 'lime-pearl-sequin-lace', 'Lime pearl and sequin lace', 'Coloured beaded lace', 'Coloured bridal beaded lace', 'Lime pearls and pale gold sequins in wide arches and points on green net.', null, null, 'yard', 1, null, '[]', '["/images/beaded-lime-pearl.webp"]', '/images/worn/lime-pearl-sequin-lace.webp', true, false, true, '2026-12-30T12:00:55.000Z')
on conflict do nothing;

update public.products set
  images = '["/images/cotton-bw.webp","/images/cotton-bw-cross.webp","/images/cotton-bw-flower.webp"]',
  options = '[{"name":"Swirls","image":"/images/cotton-bw.webp"},{"name":"Four-petal crosses","image":"/images/cotton-bw-cross.webp"},{"name":"Black flowers","image":"/images/cotton-bw-flower.webp"}]',
  description = 'Open white lace with bold black motifs. Pick a design here, or ask for photos of the others in the shop.'
where slug = 'black-and-white-cotton-lace' and images::text = '["/images/cotton-bw.webp"]' and options::text = '[]';
commit;
