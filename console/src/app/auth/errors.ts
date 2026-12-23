export const ERRORS = {
  invalid_credentials: "ইমেইল বা পাসওয়ার্ড সঠিক নয়।",
  email_not_confirmed: "আগে ইমেইলে পাঠানো লিংকে ক্লিক করে ইমেইল নিশ্চিত করুন।",
  user_already_exists: "এই ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে। লগইন করুন।",
  weak_password: "পাসওয়ার্ড অন্তত ৮ অক্ষরের দিন, আর সহজে অনুমান করা যায় এমন কিছু দেবেন না।",
  same_password: "নতুন পাসওয়ার্ডটি আগেরটির থেকে আলাদা হতে হবে।",
  rate_limited: "অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
  invalid_input: "সব ঘর ঠিকভাবে পূরণ করুন।",
  link: "লিংকটি কাজ করছে না। মেয়াদ শেষ হয়ে থাকতে পারে, অথবা যে ব্রাউজার থেকে চেয়েছিলেন সেখানে খোলা হয়নি। ইমেইল নিশ্চিত করার লিংক হলে সরাসরি লগইন করে দেখুন।",
  expired: "সময় শেষ হয়ে গেছে। আবার রিসেট লিংক চেয়ে নিন।",
  unknown: "কিছু একটা সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।",
} as const;

export type ErrorKey = keyof typeof ERRORS;

/** Maps a Supabase Auth error to one of our messages. */
export function errorKey(error: { code?: string; name?: string }): ErrorKey {
  if (error.name === "AuthSessionMissingError") return "expired";
  switch (error.code) {
    case "invalid_credentials":
    case "email_not_confirmed":
    case "user_already_exists":
    case "weak_password":
    case "same_password":
      return error.code;
    case "email_exists":
      return "user_already_exists";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "rate_limited";
    case "validation_failed":
    case "email_address_invalid":
      return "invalid_input";
    default:
      return "unknown";
  }
}
