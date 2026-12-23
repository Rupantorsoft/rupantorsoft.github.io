import type { Metadata } from "next";
import { AuthCard, type PageProps } from "../card";

export const metadata: Metadata = { title: "নতুন অ্যাকাউন্ট" };

export default function Page(props: PageProps) {
  return <AuthCard {...props} mode="signup" title="নতুন অ্যাকাউন্ট" body="একবার খুললেই Rupantorsoft-এর সব সফটওয়্যারে চলবে।" />;
}
