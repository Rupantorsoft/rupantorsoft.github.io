"use client";

import { useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { useI18n } from "@/i18n/client";
import type { BusinessType } from "@/lib/session";
import { roleScreens, TEAM_ROLES, teamRoleLabel } from "./roles";

/** The "?" beside ROLE: what each role can do. Opens on hover (mouse) and on click, tap or keyboard. */
export function RoleHelp({ mode }: { mode: BusinessType }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const pinned = useRef(false); // opened by click: stays until closed
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hover = (next: boolean) => (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    if (next) setOpen(true);
    else if (!pinned.current) timer.current = setTimeout(() => setOpen(false), 150); // time to reach the panel
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        pinned.current = false;
        setOpen(next);
      }}
    >
      <Popover.Trigger
        aria-label={t.team.rolesHelp}
        onPointerEnter={hover(true)}
        onPointerLeave={hover(false)}
        onClick={(e) => {
          // Already open from hovering: the click keeps it open instead of closing it.
          if (open && !pinned.current) e.preventDefault();
          pinned.current = !pinned.current;
          if (pinned.current) setOpen(true);
        }}
        className="inline-flex size-4 items-center justify-center rounded-full bg-slate-600 text-[11px] font-bold leading-none text-white transition hover:bg-brand-400 hover:text-ink-950"
      >
        ?
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={8}
          collisionPadding={12}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
          aria-label={t.team.rolesHelp}
          data-testid="role-help"
          className="z-50 max-h-[var(--radix-popover-content-available-height)] w-[26rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl bg-ink-800 p-4 normal-case tracking-normal text-left text-xs leading-relaxed text-slate-300 shadow-xl ring-1 ring-white/10"
        >
          <dl className="flex flex-col gap-3">
            {TEAM_ROLES.map((role) => (
              <div key={role}>
                <dt className="text-sm font-semibold text-white">{teamRoleLabel(t, role)}</dt>
                <dd>{t.team.notes[role]}</dd>
                <dd className="text-slate-400">{roleScreens(t, mode, role)}</dd>
              </div>
            ))}
          </dl>
          <Popover.Arrow className="fill-ink-800" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
