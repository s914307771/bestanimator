create table public.profit_withdrawals (
  id uuid primary key,
  amount_uzs bigint not null check (amount_uzs > 0),
  withdrawal_date date not null,
  note text not null default '' check (length(note) <= 500),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index profit_withdrawals_history_idx
  on public.profit_withdrawals (withdrawal_date desc, created_at desc, id desc);
alter table public.profit_withdrawals enable row level security;
revoke all on public.profit_withdrawals from public, anon, authenticated;
grant select, insert (id, amount_uzs, withdrawal_date, note)
  on public.profit_withdrawals to authenticated;
create policy owner_reads_withdrawals on public.profit_withdrawals
  for select to authenticated using ((select public.crm_role()) = 'owner');
create policy owner_records_withdrawals on public.profit_withdrawals
  for insert to authenticated with check (
    (select public.crm_role()) = 'owner' and created_by = (select auth.uid())
  );

create view public.owner_profit_totals with (security_invoker = true) as
select
  coalesce((select sum(case when kind = 'refund' then -amount_uzs else amount_uzs end)
            from public.payments), 0) as net_receipts,
  coalesce((select sum(amount_uzs) from public.expenses where not coalesce(is_voided, false)), 0) as expenses,
  coalesce((select sum(amount_uzs) from public.profit_withdrawals), 0) as withdrawn
where (select public.crm_role()) = 'owner';
revoke all on public.owner_profit_totals from public, anon, authenticated;
grant select on public.owner_profit_totals to authenticated;

create function public.guard_profit_withdrawal()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  previous public.profit_withdrawals%rowtype;
  available numeric;
begin
  if public.crm_role() is distinct from 'owner' or auth.uid() is null then
    raise exception 'Записывать снятие может только владелец' using errcode = '42501';
  end if;
  -- Serialize withdrawals from all owner sessions before reading the balance.
  perform pg_advisory_xact_lock(420270102, 1);
  select * into previous from public.profit_withdrawals where id = new.id;
  if found then
    if (previous.amount_uzs, previous.withdrawal_date, previous.note, previous.created_by)
        is not distinct from (new.amount_uzs, new.withdrawal_date, new.note, auth.uid()) then
      return null; -- A retry of the same recorded withdrawal.
    end if;
    raise exception 'Этот номер операции уже использован' using errcode = '23505';
  end if;
  if new.withdrawal_date > (now() at time zone 'Asia/Tashkent')::date then
    raise exception 'Дата снятия не может быть в будущем' using errcode = '22023';
  end if;
  select net_receipts - expenses - withdrawn into strict available from public.owner_profit_totals;
  if new.amount_uzs > available then
    raise exception 'Сумма снятия больше доступной прибыли' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_profit_withdrawal() from public, anon, authenticated;
create trigger check_profit_withdrawal before insert on public.profit_withdrawals
  for each row execute function public.guard_profit_withdrawal();

create function public.owner_profit_snapshot(p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select to_jsonb(t) || jsonb_build_object(
    'count', (select count(*) from public.profit_withdrawals),
    'history', coalesce((select jsonb_agg(to_jsonb(h) order by h.withdrawal_date desc, h.created_at desc, h.id desc)
      from (
        select w.id, w.amount_uzs, w.withdrawal_date, w.note, w.created_at, s.display_name as actor
        from public.profit_withdrawals w left join public.staff_profiles s on s.user_id = w.created_by
        order by w.withdrawal_date desc, w.created_at desc, w.id desc limit 25 offset greatest(p_offset, 0)
      ) h), '[]'::jsonb)
  ) from public.owner_profit_totals t;
$$;
revoke all on function public.owner_profit_snapshot(integer) from public, anon, authenticated;
grant execute on function public.owner_profit_snapshot(integer) to authenticated;
