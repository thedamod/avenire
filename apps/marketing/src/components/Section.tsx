import type { ComponentProps, ReactNode } from "react";
import { cn } from "@avenire/ui/lib/utils";
import { TwoTone } from "./Type.tsx";

/** The page column (`max-w-page`) with its responsive gutter. */
export function Column({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("max-w-page mx-auto w-full px-6 md:px-10", className)}>{children}</div>;
}

/** A full-width band separated from the one above by a hairline. */
export function Section({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("border-border scroll-mt-6 border-t pt-24 pb-30", className)}>
      {children}
    </section>
  );
}

/** Two-tone headline and a short intro. */
export function SectionHeader({
  dim,
  bright,
  aside,
}: {
  dim: string;
  bright: string;
  aside: string;
}) {
  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <TwoTone dim={dim} bright={bright} size="headline" className="max-w-heading" />
      <p data-reveal="" className="text-foreground-soft max-w-aside text-body-lg shrink-0">
        {aside}
      </p>
    </div>
  );
}

/** Bordered container for screenshots and video. */
export function Frame({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={cn(
        "border-input bg-transparent relative overflow-clip rounded-sm border",
        className,
      )}
    />
  );
}

/** Title and copy row in a divided feature list. */
export function Feature({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-reveal="" className={cn("flex flex-col gap-2", className)}>
      <h3 className="text-foreground text-label">{title}</h3>
      {children}
    </div>
  );
}
