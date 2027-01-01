-- 0009: visitors can no longer read which account wrote a rating.
-- RUN THIS AFTER the new website code is live. (The older code asks for every column, so ratings would not show until then.)
-- Safe to run more than once. Changes who may read one column. No data is changed.
--
-- Ratings already show only the name the customer typed. The account's internal number was also readable by anyone who
-- asked the database directly, which could link several ratings to one person.

begin;

revoke select on public.reviews from anon, authenticated;
grant select (id, product_id, name, stars, comment, source, approved, created_at) on public.reviews to anon, authenticated;
notify pgrst, 'reload schema';

commit;

-- To undo: grant select on public.reviews to anon, authenticated;
