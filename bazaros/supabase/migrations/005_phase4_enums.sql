-- =============================================================================
-- BazarOS · 005_phase4_enums.sql
-- A new enum value has to be committed before any statement can use it, so it gets its own migration.
-- =============================================================================
alter type public.ledger_entry_type add value if not exists 'expense_void'; -- reversal of a voided expense (money back in)
