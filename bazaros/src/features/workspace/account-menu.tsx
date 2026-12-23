"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CreditCard, LayoutGrid, LogOut, Plus, Settings, ShieldCheck, Store, UserCog } from "lucide-react";
import { signOutAction } from "@/features/auth/actions";
import { useI18n } from "@/i18n/client";
import { switchWorkspaceAction } from "./actions";

export interface MenuWorkspace {
  businessId: string;
  name: string;
}

const ITEM =
  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-slate-300 outline-none hover:bg-white/[0.05] hover:text-white focus-visible:bg-white/[0.06]";

/** Avatar + account menu of the Rupantorsoft app bar (same behaviour as ReachFlow's mountShell). */
export function AccountMenu({
  email,
  workspace,
  modeLabel,
  roleLabel,
  others,
  links,
}: {
  email: string;
  workspace: MenuWorkspace;
  modeLabel: string;
  roleLabel: string;
  others: MenuWorkspace[];
  links: { settings: boolean; billing: boolean; audit: boolean; admin: boolean; addBusiness: boolean };
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const initials = (email.split("@")[0] ?? "?").replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "?";

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggle.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div className="relative" ref={root}>
      <button
        ref={toggle}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="bz-account-menu"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center rounded-full ring-2 ring-transparent transition hover:ring-brand-400/40 focus-visible:ring-brand-400"
        data-testid="account-menu-toggle"
      >
        <span className="sr-only">{t.app.accountMenu}</span>
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-violet-500 font-display text-xs font-bold text-white">
          {initials}
        </span>
      </button>
      <div
        ref={menu}
        id="bz-account-menu"
        role="menu"
        aria-label={t.app.accountMenu}
        hidden={!open}
        className="absolute right-0 top-full z-50 mt-2 max-h-[calc(100dvh-5rem)] w-72 overflow-y-auto rounded-2xl border border-white/10 bg-ink-800/95 p-1.5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl"
      >
        <div className="flex items-center gap-3 px-3 py-3">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-violet-500 font-display text-sm font-bold text-white">
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{workspace.name}</p>
            <p className="truncate text-xs text-slate-500">{email}</p>
            <p className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-full bg-brand-400/10 px-2 py-0.5 text-brand-200 ring-1 ring-inset ring-brand-400/30" data-testid="workspace-mode">{modeLabel}</span>
              <span className="rounded-full bg-white/5 px-2 py-0.5 text-slate-300 ring-1 ring-inset ring-white/10">{roleLabel}</span>
            </p>
          </div>
        </div>
        {others.length > 0 ? (
          <>
            <div className="my-1 h-px bg-white/[0.06]" />
            <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t.app.switchWorkspace}</p>
            {others.map((w) => (
              <form key={w.businessId} action={switchWorkspaceAction}>
                <input type="hidden" name="business_id" value={w.businessId} />
                <button type="submit" role="menuitem" className={ITEM}>
                  <Store aria-hidden className="size-4 text-slate-500" />
                  <span className="truncate">{w.name}</span>
                </button>
              </form>
            ))}
          </>
        ) : null}
        {links.addBusiness ? (
          <>
            {others.length === 0 ? <div className="my-1 h-px bg-white/[0.06]" /> : null}
            <Link href="/onboarding" role="menuitem" className={ITEM} onClick={close}>
              <Plus aria-hidden className="size-4 text-slate-500" />
              {t.app.addBusiness}
            </Link>
          </>
        ) : null}
        <div className="my-1 h-px bg-white/[0.06]" />
        {links.settings ? (
          <Link href="/app/settings" role="menuitem" className={ITEM} onClick={close}>
            <Settings aria-hidden className="size-4 text-slate-500" />
            {t.app.sections.settings}
          </Link>
        ) : null}
        {links.billing ? (
          <Link href="/app/settings/billing" role="menuitem" className={ITEM} onClick={close}>
            <CreditCard aria-hidden className="size-4 text-slate-500" />
            {t.billing.title}
          </Link>
        ) : null}
        {links.audit ? (
          <Link href="/app/audit" role="menuitem" className={ITEM} onClick={close}>
            <ShieldCheck aria-hidden className="size-4 text-slate-500" />
            {t.app.sections.audit}
          </Link>
        ) : null}
        {links.admin ? (
          <Link href="/admin" role="menuitem" className={ITEM} onClick={close}>
            <UserCog aria-hidden className="size-4 text-slate-500" />
            {t.admin.menuLink}
          </Link>
        ) : null}
        <a href="https://rupantorsoft.com/saas" role="menuitem" className={ITEM}>
          <LayoutGrid aria-hidden className="size-4 text-slate-500" />
          {t.app.allSoftware}
        </a>
        <div className="my-1 h-px bg-white/[0.06]" />
        <form action={signOutAction}>
          <button type="submit" role="menuitem" className={`${ITEM} text-rose-300 hover:bg-rose-500/10 hover:text-rose-200 focus-visible:bg-rose-500/10`}>
            <LogOut aria-hidden className="size-4" />
            {t.common.logout}
          </button>
        </form>
      </div>
    </div>
  );
}
