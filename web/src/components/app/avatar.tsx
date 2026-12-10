/* eslint-disable @next/next/no-img-element -- Google avatar hosts are not in the image config. */
import { cn } from "@/lib/cn";

const SIZES = { sm: "size-6 text-[10px]", md: "size-8 text-xs", lg: "size-10 text-sm" };

export function Avatar({
  initials,
  src,
  size = "md",
  className,
  title,
}: {
  initials: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
  title?: string;
}) {
  const classes = cn(
    "grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-semibold text-ink",
    SIZES[size],
    className,
  );
  if (src) {
    return <img src={src} alt="" title={title} className={cn(classes, "object-cover")} />;
  }
  return (
    <span aria-hidden className={classes} title={title}>
      {initials}
    </span>
  );
}
