-- Row-level security for Supabase. Apply after drizzle migrations.
-- The app's server connects with a privileged role and always filters by
-- user_id; these policies are defence in depth for any direct client access.

alter table users enable row level security;
alter table profiles enable row level security;
alter table targets enable row level security;
alter table ingredients enable row level security;
alter table llm_calls enable row level security;
alter table saved_meals enable row level security;
alter table saved_meal_versions enable row level security;
alter table log_entries enable row level security;
alter table log_dishes enable row level security;
alter table log_items enable row level security;

create policy own_user on users for all using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy own_rows on profiles    for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on targets     for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on ingredients for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on llm_calls   for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on saved_meals for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on log_entries for all using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy own_rows on saved_meal_versions for all
  using (exists (select 1 from saved_meals m where m.id = saved_meal_id and m.user_id = (select auth.uid())))
  with check (exists (select 1 from saved_meals m where m.id = saved_meal_id and m.user_id = (select auth.uid())));

create policy own_rows on log_dishes for all
  using (exists (select 1 from log_entries e where e.id = log_entry_id and e.user_id = (select auth.uid())))
  with check (exists (select 1 from log_entries e where e.id = log_entry_id and e.user_id = (select auth.uid())));

create policy own_rows on log_items for all
  using (exists (
    select 1 from log_dishes d join log_entries e on e.id = d.log_entry_id
    where d.id = log_dish_id and e.user_id = (select auth.uid())))
  with check (exists (
    select 1 from log_dishes d join log_entries e on e.id = d.log_entry_id
    where d.id = log_dish_id and e.user_id = (select auth.uid())));
