"use client";

import { useState } from "react";
import { HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { useI18n } from "@/i18n/client";
import type { ActionState } from "@/lib/action-state";
import { formatBDT, poishaToInput, type Poisha } from "@/lib/money";

export interface AccountOption {
  id: string;
  name: string;
  nameBn: string | null;
  type: "cash_drawer" | "bkash" | "nagad" | "bank";
  isDefault: boolean;
}

/**
 * Money in or out of one account (collect a due, pay an invoice, pay a supplier). The amount box starts at
 * what is owed; the database rejects anything above it. A fresh client_ref per open makes retries safe.
 */
export function MoneyDialog({
  title,
  description,
  buttonLabel,
  action,
  accounts,
  hidden,
  suggested,
  submitLabel,
  variant = "default",
  testId,
}: {
  title: string;
  description?: string;
  buttonLabel: string;
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  accounts: AccountOption[];
  hidden: Record<string, string>;
  suggested?: Poisha;
  submitLabel: string;
  variant?: "default" | "outline";
  testId?: string;
}) {
  const { t, lang } = useI18n();
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const defaultAccount = accounts.find((a) => a.type === "cash_drawer" && a.isDefault) ?? accounts[0];
  return (
    <FormDialog
      title={title}
      description={description ?? (suggested !== undefined ? formatBDT(suggested, { lang }) : undefined)}
      submitLabel={submitLabel}
      action={action}
      onSuccess={() => setClientRef(crypto.randomUUID())}
      testId={testId}
      trigger={(open) => (
        <Button type="button" variant={variant} onClick={open}>
          <HandCoins aria-hidden />
          {buttonLabel}
        </Button>
      )}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input type="hidden" name="client_ref" value={clientRef} />
      <Field label={`${t.ui.amount} ৳`} htmlFor="md-amount">
        <Input id="md-amount" name="amount" required inputMode="decimal" autoFocus defaultValue={suggested && suggested > 0 ? poishaToInput(suggested) : ""} className="font-display text-lg" />
      </Field>
      <Field label={t.ui.account} htmlFor="md-account">
        <Select id="md-account" name="account_id" defaultValue={defaultAccount?.id}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{lang === "bn" && a.nameBn ? a.nameBn : a.name}</option>
          ))}
        </Select>
      </Field>
      <Field label={t.ui.notes} htmlFor="md-memo" optional>
        <Input id="md-memo" name="memo" maxLength={200} />
      </Field>
    </FormDialog>
  );
}
