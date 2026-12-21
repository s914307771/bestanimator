-- Double Bubble Show CRM v1.1 — "Зарплата Димы" as a company-level expense.
-- Existing rows and their order links remain unchanged.
BEGIN;
ALTER TABLE public.expenses
 DROP CONSTRAINT IF EXISTS expenses_category_check;

ALTER TABLE public.expenses
 ADD CONSTRAINT expenses_category_check
 CHECK (category IN ('props','animators','transport','other','dima_salary'));

-- Monthly salary is an overhead expense rather than a cost of one particular event.
ALTER TABLE public.expenses
 ALTER COLUMN order_id DROP NOT NULL;

ALTER TABLE public.expenses
 ADD CONSTRAINT dbs_expense_salary_order_check
 CHECK (
   (category = 'dima_salary' AND order_id IS NULL)
   OR (category <> 'dima_salary' AND order_id IS NOT NULL)
 );

CREATE OR REPLACE FUNCTION public.dbs_salary_expense_owner_guard_v11()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $func$
BEGIN
 IF (NEW.category = 'dima_salary'
     OR (TG_OP = 'UPDATE' AND OLD.category = 'dima_salary'))
    AND (SELECT public.crm_role()) IS DISTINCT FROM 'owner' THEN
   RAISE EXCEPTION 'OWNER_ONLY_DIMA_SALARY'
    USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END;
$func$;

CREATE TRIGGER dbs_salary_expense_owner_guard_v11
 BEFORE INSERT OR UPDATE ON public.expenses
 FOR EACH ROW
 EXECUTE FUNCTION public.dbs_salary_expense_owner_guard_v11();
COMMIT;
