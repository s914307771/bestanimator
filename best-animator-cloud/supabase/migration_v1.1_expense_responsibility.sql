-- Double Bubble Show CRM v1.1: explicit responsibility for expense items.
-- Safe additive change: existing expense rows stay in "Общие расходы".
BEGIN;
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS responsible_user_id uuid
  REFERENCES public.staff_profiles(user_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dbs_expenses_responsible_v11_idx
  ON public.expenses (responsible_user_id, expense_date DESC)
  WHERE is_voided = false;

COMMENT ON COLUMN public.expenses.responsible_user_id IS
  'Staff member responsible for the expense; NULL means general company expense. Distinct from the person who recorded the row (created_by).';

CREATE OR REPLACE FUNCTION public.dbs_expense_responsibility_guard_v11()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $body$
DECLARE actor_role text;
BEGIN
  actor_role := (SELECT public.crm_role());
  IF actor_role = 'manager' THEN
    IF TG_OP = 'INSERT' THEN
      -- Managers may not assign a new expense to somebody else.
      NEW.responsible_user_id := (SELECT auth.uid());
    ELSIF NEW.responsible_user_id IS DISTINCT FROM OLD.responsible_user_id THEN
      RAISE EXCEPTION 'ONLY_OWNER_CAN_REASSIGN_EXPENSE'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$body$;

DROP TRIGGER IF EXISTS dbs_expense_responsibility_guard_v11 ON public.expenses;
CREATE TRIGGER dbs_expense_responsibility_guard_v11
BEFORE INSERT OR UPDATE ON public.expenses
FOR EACH ROW
EXECUTE FUNCTION public.dbs_expense_responsibility_guard_v11();
COMMIT;
