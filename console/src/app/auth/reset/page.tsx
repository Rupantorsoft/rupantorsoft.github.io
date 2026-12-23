import type { Metadata } from "next";
import { AuthCard, type PageProps } from "../card";

export const metadata: Metadata = { title: "নতুন পাসওয়ার্ড দিন" };

export default function Page(props: PageProps) {
  return <AuthCard {...props} mode="reset" title="নতুন পাসওয়ার্ড দিন" body="বদলালে অন্য সব ডিভাইস থেকে লগআউট হয়ে যাবে।" />;
}
