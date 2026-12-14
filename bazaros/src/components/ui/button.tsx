import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// shadcn/ui Button (new-york). Add more components with `npx shadcn@latest add <name>`.
const buttonVariants = cva(
  // Rupantorsoft pill buttons (.btn-primary / .btn-ghost on the main site)
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/60 disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-brand-400 text-ink-950 hover:-translate-y-px hover:bg-brand-300 hover:shadow-[0_10px_30px_-8px_rgba(34,205,240,0.6)]",
        secondary: "bg-white/10 text-white hover:bg-white/15",
        outline: "border border-white/15 font-medium text-white hover:border-brand-400/60 hover:bg-white/5",
        ghost: "font-medium text-slate-300 hover:bg-white/5 hover:text-white",
        destructive: "bg-rose-500 text-white hover:bg-rose-400",
        link: "text-brand-300 underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-5 text-sm",
        sm: "h-9 px-4 text-sm",
        lg: "h-12 px-7 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { buttonVariants };
