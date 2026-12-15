import React from "react";

const VARIANT_CLASSES: Record<string, string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  danger: "bg-rose-50 text-rose-700 border-rose-200",
  info: "bg-sky-50 text-sky-700 border-sky-200",
  neutral: "bg-stone-100 text-stone-700 border-stone-200",
  purple: "bg-violet-50 text-violet-700 border-violet-200",
};

export function Badge({
  children,
  variant = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  variant?: keyof typeof VARIANT_CLASSES;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
        VARIANT_CLASSES[variant] ?? VARIANT_CLASSES.neutral
      } ${className}`}
    >
      {children}
    </span>
  );
}

export function statusVariant(status: string): keyof typeof VARIANT_CLASSES {
  switch (status) {
    case "completed":
    case "paid":
    case "available":
      return "success";
    case "preparing":
    case "partial":
    case "reserved":
    case "pending":
      return "warning";
    case "confirmed":
    case "ready":
    case "served":
    case "cleaning":
      return "info";
    case "occupied":
      return "purple";
    case "cancelled":
    case "refunded":
    case "failed":
      return "danger";
    default:
      return "neutral";
  }
}
