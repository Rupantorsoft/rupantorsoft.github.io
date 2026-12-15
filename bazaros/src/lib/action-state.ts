/** What every form Server Action returns (used with useActionState). */
export interface ActionState {
  ok?: boolean;
  error?: string;
  /** Changes on every success so dialogs can close / reset. */
  at?: number;
  /** Optional id of what was created. */
  id?: string;
}

export const initialActionState: ActionState = {};

export function formString(form: FormData, name: string): string {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
}
