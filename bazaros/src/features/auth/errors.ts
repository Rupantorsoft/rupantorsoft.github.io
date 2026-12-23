import type { Dictionary } from "@/i18n/dictionaries/en";

export type AuthErrorKey = keyof Dictionary["auth"]["errors"];

/** Maps a Supabase Auth error code to one of our bilingual messages. */
export function authErrorKey(code: string | undefined): AuthErrorKey {
  switch (code) {
    case "invalid_credentials":
    case "email_not_confirmed":
    case "user_already_exists":
    case "weak_password":
    case "same_password":
      return code;
    case "email_exists":
      return "user_already_exists";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "rate_limited";
    case "validation_failed":
      return "invalid_input";
    default:
      return "unknown";
  }
}
