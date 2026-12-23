import type { Metadata } from "next";
import { AuthCard, type PageProps } from "../card";

export const metadata: Metadata = { title: "পাসওয়ার্ড ভুলে গেছেন?" };

export default function Page(props: PageProps) {
  return <AuthCard {...props} mode="forgot" title="পাসওয়ার্ড ভুলে গেছেন?" body="ইমেইল দিন, নতুন পাসওয়ার্ড দেওয়ার লিংক পাঠাব।" />;
}
