-- D-055: the Daily Sheet's server totals count refunded tickets in gross and discounts again, the same as the
-- screen (rollupSales), so gross - discounts - refunds = net holds for stored sheets too. Only those two lines
-- change; net, cash, GCash, expenses, cash left and over/short are untouched. Rights on the function are kept
-- (create or replace keeps them: service_role only; it is called by submit_daily_sheet).
-- Undo: scripts/rollback/20261227140000_sheet_gross_counts_refunds.revert.sql
begin;

do $guard$
begin
  if md5(pg_get_functiondef('public.daily_sheet_server_totals(uuid)'::regprocedure)) <> '5ba7fb4f49e62c9a7e97a2a04e5ee3cc' then
    raise exception 'public.daily_sheet_server_totals(uuid) changed since 27 Dec; review before replacing it';
  end if;
end
$guard$;

CREATE OR REPLACE FUNCTION public.daily_sheet_server_totals(p_sheet uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  s public.daily_sheets;
  v_gross bigint; v_disc bigint; v_ref bigint; v_net bigint; v_count bigint;
  v_cash bigint; v_gcash bigint; v_credit bigint;
  v_exp bigint; v_cash_exp bigint; v_gcash_exp bigint;
  v_sal bigint; v_sal_cash bigint; v_sal_gcash bigint;
  v_rel bigint; v_rel_cash bigint; v_rel_gcash bigint;
  v_rep bigint; v_rep_cash bigint; v_rep_gcash bigint;
  v_cash_txn bigint; v_gcash_txn bigint;
  v_cash_left bigint; v_gcash_left bigint; v_expected bigint;
begin
  select * into s from public.daily_sheets where id = p_sheet;
  if s.id is null then return '{}'::jsonb; end if;

  select
    coalesce(sum(total_minor + coalesce(discount_minor, 0)) filter (where status in ('paid', 'refunded')), 0),
    coalesce(sum(coalesce(discount_minor, 0)) filter (where status in ('paid', 'refunded')), 0),
    coalesce(sum(total_minor) filter (where status = 'refunded'), 0),
    coalesce(sum(total_minor) filter (where status = 'paid'), 0),
    count(*) filter (where status = 'paid'),
    coalesce(sum(
      case
        when status = 'paid' and lower(btrim(coalesce(payment_method, ''))) = 'split'
          then coalesce(cash_minor, 0)
        when status = 'paid'
          and lower(coalesce(nullif(btrim(payment_method), ''), 'cash')) = 'cash'
          then total_minor
        else 0
      end
    ), 0),
    coalesce(sum(
      case
        when status = 'paid' and lower(btrim(coalesce(payment_method, ''))) = 'split'
          then coalesce(gcash_minor, 0)
        when status = 'paid'
          and lower(btrim(coalesce(payment_method, ''))) in ('gcash', 'g-cash')
          then total_minor
        else 0
      end
    ), 0),
    coalesce(sum(total_minor) filter (
      where status = 'paid'
        and lower(btrim(coalesce(payment_method, ''))) in (
          'card', 'credit', 'credit_card', 'debit', 'debit_card', 'credit_debit', 'credit/debit',
          'online', 'bank', 'transfer'
        )
    ), 0)
  into v_gross, v_disc, v_ref, v_net, v_count, v_cash, v_gcash, v_credit
  from public.sales
  where branch = s.branch
    and status in ('paid', 'refunded')
    and (occurred_at at time zone 'Asia/Manila')::date = s.business_date;

  select
    coalesce(sum(amount_minor) filter (where kind = 'expense'), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'expense' and lower(coalesce(nullif(btrim(paid_from), ''), 'cash')) = 'cash'
    ), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'expense' and lower(coalesce(nullif(btrim(paid_from), ''), 'cash')) = 'gcash'
    ), 0),
    coalesce(sum(amount_minor) filter (where kind = 'salary'), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'salary' and lower(coalesce(nullif(btrim(paid_from), ''), 'cash')) = 'cash'
    ), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'salary' and lower(btrim(coalesce(paid_from, ''))) = 'gcash'
    ), 0),
    coalesce(sum(amount_minor) filter (where kind = 'ca_release'), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'ca_release' and lower(coalesce(nullif(btrim(paid_from), ''), 'cash')) = 'cash'
    ), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'ca_release' and lower(coalesce(paid_from, '')) = 'gcash'
    ), 0),
    coalesce(sum(amount_minor) filter (where kind = 'ca_repay'), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'ca_repay' and lower(coalesce(nullif(btrim(paid_from), ''), 'cash')) = 'cash'
    ), 0),
    coalesce(sum(amount_minor) filter (
      where kind = 'ca_repay' and lower(coalesce(paid_from, '')) = 'gcash'
    ), 0)
  into v_exp, v_cash_exp, v_gcash_exp, v_sal, v_sal_cash, v_sal_gcash,
       v_rel, v_rel_cash, v_rel_gcash, v_rep, v_rep_cash, v_rep_gcash
  from public.daily_sheet_lines where sheet_id = s.id;

  v_cash_txn := v_cash - v_sal_cash;
  v_gcash_txn := v_gcash - v_sal_gcash;
  v_cash_left := v_cash_txn + v_rep_cash - v_cash_exp - v_rel_cash;
  v_gcash_left := v_gcash_txn + v_rep_gcash - v_gcash_exp - v_rel_gcash;
  v_expected := v_cash_left;

  return jsonb_build_object(
    'grossMinor', v_gross, 'discountsMinor', v_disc, 'refundsMinor', v_ref, 'netMinor', v_net,
    'count', v_count, 'cashMinor', v_cash,
    'expensesMinor', v_exp,
    'cashExpensesMinor', v_cash_exp,
    'gcashExpensesMinor', v_gcash_exp,
    'salariesMinor', v_sal, 'totalExpensesMinor', v_exp + v_sal,
    'totalSalesMinor', v_net - v_rel,
    'creditDebitMinor', v_credit,
    'cashTransactionMinor', v_cash_txn,
    'gcashTransactionMinor', v_gcash_txn,
    'netProfitMinor', v_net - v_rel - v_exp - v_sal,
    'caReleasedMinor', v_rel, 'caRepaidMinor', v_rep,
    'openingFloatMinor', 0,
    'cashLeftMinor', v_cash_left,
    'gcashLeftMinor', v_gcash_left,
    'expectedCashMinor', v_expected,
    'countedCashMinor', s.counted_cash_minor,
    'overShortMinor', case when s.counted_cash_minor is null then null else s.counted_cash_minor - v_expected end
  );
end;
$function$;

commit;
