import type { Metadata } from "next";
import { AuthCard, type PageProps } from "../card";

export const metadata: Metadata = { title: "লগইন" };

export default function Page(props: PageProps) {
  return <AuthCard {...props} mode="login" title="লগইন" body="একটি অ্যাকাউন্টেই Post Pilot, ReachFlow আর BazarOS।" />;
}
