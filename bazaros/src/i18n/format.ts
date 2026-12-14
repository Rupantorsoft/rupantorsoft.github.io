/** fill("Hi {name}", { name: "Rahim" }) → "Hi Rahim". Unknown placeholders are left as they are. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}

/** Numbers inside Bangla text use Bangla digits (৩, ১২); English keeps 3, 12. */
export function localDigits(value: string | number, lang: "en" | "bn"): string {
  const text = String(value);
  return lang === "bn" ? text.replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)] ?? d) : text;
}
