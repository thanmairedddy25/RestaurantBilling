"use client";

import React, { useState } from "react";
import { formatCurrency } from "@/lib/format";

export interface BarChartDatum {
  label: string;
  value: number;
  subLabel?: string;
}

export function BarChart({
  data,
  currencySymbol = "₹",
  isCurrency = true,
  accentColor = "#d97706",
  height = 220,
}: {
  data: BarChartDatum[];
  currencySymbol?: string;
  isCurrency?: boolean;
  accentColor?: string;
  height?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-44 text-sm text-stone-400">
        No chart data available
      </div>
    );
  }

  return (
    <div className="w-full">
      <div
        className="flex items-end gap-1.5 sm:gap-2.5 w-full pt-8 pb-2 px-1 border-b border-stone-200"
        style={{ height }}
      >
        {data.map((d, idx) => {
          const pct = Math.max(4, Math.round((d.value / maxVal) * 100));
          const isHover = hovered === idx;
          return (
            <div
              key={`${d.label}-${idx}`}
              className="relative flex-1 flex flex-col items-center justify-end h-full group"
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
            >
              {isHover && (
                <div className="absolute -top-7 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg">
                  {isCurrency ? formatCurrency(d.value, currencySymbol) : d.value}
                  {d.subLabel ? ` • ${d.subLabel}` : ""}
                </div>
              )}
              <div
                className="w-full max-w-[36px] rounded-t-lg transition-all duration-300"
                style={{
                  height: `${d.value === 0 ? 4 : pct}%`,
                  backgroundColor: d.value === 0 ? "#e7e5e4" : accentColor,
                  opacity: isHover ? 1 : 0.85,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2.5 pt-2 px-1">
        {data.map((d, idx) => (
          <div
            key={`lbl-${d.label}-${idx}`}
            className="flex-1 text-center text-[10px] sm:text-[11px] font-medium text-stone-500 truncate"
            title={d.label}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalComparisonChart({
  data,
  currencySymbol = "₹",
  isCurrency = true,
}: {
  data: Array<{ label: string; value: number; color?: string; hint?: string }>;
  currencySymbol?: string;
  isCurrency?: boolean;
}) {
  const maxVal = Math.max(...data.map((d) => d.value), 1);

  if (data.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-stone-400">No records found</div>
    );
  }

  return (
    <div className="space-y-3">
      {data.map((row, idx) => {
        const pct = Math.max(2, Math.round((row.value / maxVal) * 100));
        return (
          <div key={`${row.label}-${idx}`} className="space-y-1">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="font-medium text-stone-700 capitalize truncate pr-2">
                {row.label}
              </span>
              <span className="font-mono font-semibold text-stone-900 shrink-0">
                {isCurrency ? formatCurrency(row.value, currencySymbol) : row.value}
                {row.hint ? (
                  <span className="ml-1.5 text-xs font-normal text-stone-500">
                    ({row.hint})
                  </span>
                ) : null}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${row.value === 0 ? 0 : pct}%`,
                  backgroundColor: row.color ?? "#d97706",
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DonutBreakdown({
  segments,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  if (total === 0) {
    return (
      <div className="py-10 text-center text-sm text-stone-400">
        No order distribution data yet
      </div>
    );
  }

  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const computed = segments
    .filter((s) => s.value > 0)
    .reduce<Array<{ label: string; value: number; color: string; dash: number; offset: number }>>(
      (acc, seg) => {
        const prevSum = acc.reduce((s, item) => s + item.dash, 0);
        const dash = (seg.value / total) * circumference;
        acc.push({ ...seg, dash, offset: -prevSum });
        return acc;
      },
      []
    );

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
          <circle
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke="#f5f5f4"
            strokeWidth="18"
          />
          {computed.map((seg) => (
            <circle
              key={seg.label}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="18"
              strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
              strokeDashoffset={seg.offset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-stone-900">{total}</span>
          <span className="text-[11px] font-medium text-stone-500">Orders</span>
        </div>
      </div>

      <div className="flex-1 w-full grid grid-cols-2 gap-2.5">
        {segments.map((seg) => (
          <div
            key={seg.label}
            className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 border border-stone-100"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              <span className="text-xs font-medium text-stone-700 capitalize truncate">
                {seg.label}
              </span>
            </div>
            <span className="text-xs font-mono font-semibold text-stone-900 ml-2">
              {seg.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
