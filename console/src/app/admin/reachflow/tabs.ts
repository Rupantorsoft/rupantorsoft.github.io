export const REACHFLOW = {
  app: "reachflow",
  about: "ডেলিভারি ব্যালেন্স, দাম, সার্ভিসের তালিকা আর কাস্টমারের ওয়ালেট।",
  tabs: [
    { href: "/admin/reachflow", label: "দাম ও ওয়ালেট" },
    { href: "/admin/reachflow/services", label: "সার্ভিস" },
  ],
} as const;

export const NO_ANSWER = "ReachFlow থেকে তথ্য আনা যায়নি। একটু পরে পেজটি রিলোড করুন।";
export const usd = (amount: number, digits = 2) => `$${amount.toFixed(digits)}`;
