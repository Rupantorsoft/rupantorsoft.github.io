import { redirect } from "next/navigation";
import { HOME } from "@/lib/auth/safe-next";

/** /auth was the first stage's account page. The console has replaced it. */
export default function AuthPage() {
  redirect(HOME);
}
