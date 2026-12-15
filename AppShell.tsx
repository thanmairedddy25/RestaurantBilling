"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ShoppingBag,
  ClipboardList,
  UtensilsCrossed,
  Grid2X2,
  FileText,
  CreditCard,
  Boxes,
  Truck,
  Users,
  BarChart3,
  Settings,
  Bell,
  Menu,
  X,
  Flame,
  CheckCheck,
  Store,
} from "lucide-react";
import type { NotificationItem } from "@/types/database";
import { formatDateTime } from "@/lib/format";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: "operations" | "management";
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, section: "operations" },
  { href: "/pos", label: "POS Billing", icon: ShoppingBag, section: "operations" },
  { href: "/orders", label: "Orders", icon: ClipboardList, section: "operations" },
  { href: "/tables", label: "Floor & Tables", icon: Grid2X2, section: "operations" },
  { href: "/invoices", label: "Invoices", icon: FileText, section: "operations" },
  { href: "/payments", label: "Payments", icon: CreditCard, section: "operations" },
  { href: "/customers", label: "Customers", icon: Users, section: "operations" },

  { href: "/menu", label: "Menu & Categories", icon: UtensilsCrossed, section: "management" },
  { href: "/inventory", label: "Inventory & Recipes", icon: Boxes, section: "management" },
  { href: "/suppliers", label: "Suppliers", icon: Truck, section: "management" },
  { href: "/reports", label: "Reports", icon: BarChart3, section: "management" },
  { href: "/settings", label: "Settings", icon: Settings, section: "management" },
];

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [restaurantName, setRestaurantName] = useState("Saffron & Ember Kitchen");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadShellContext() {
      try {
        const [settingsRes, notifRes] = await Promise.all([
          fetch("/api/settings"),
          fetch("/api/notifications"),
        ]);

        if (settingsRes.ok && active) {
          const sData = await settingsRes.json();
          if (sData.restaurant?.restaurant_name) {
            setRestaurantName(sData.restaurant.restaurant_name);
          }
        }
        if (notifRes.ok && active) {
          const nData = await notifRes.json();
          setNotifications(nData.notifications ?? []);
          setUnreadCount(nData.unreadCount ?? 0);
        }
      } catch {
        // Ignore transient errors
      }
    }
    loadShellContext();
    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleMarkAllRead() {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    }
  }

  const opsItems = NAV_ITEMS.filter((item) => item.section === "operations");
  const mgmtItems = NAV_ITEMS.filter((item) => item.section === "management");

  const renderNavLink = (item: NavItem) => {
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileOpen(false)}
        className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
          active
            ? "bg-amber-500 text-slate-950 shadow-sm font-semibold"
            : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
        }`}
      >
        <Icon className="h-4.5 w-4.5 shrink-0" />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="min-h-screen flex bg-stone-50">
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-64 bg-slate-950 text-slate-100 flex flex-col border-r border-slate-800 transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800/80">
          <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">{restaurantName}</p>
              <p className="text-[11px] text-amber-400 font-medium">Restaurant POS</p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1 text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div>
            <p className="px-3.5 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Operations & Billing
            </p>
            <div className="space-y-1">{opsItems.map(renderNavLink)}</div>
          </div>

          <div>
            <p className="px-3.5 mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Management & Analytics
            </p>
            <div className="space-y-1">{mgmtItems.map(renderNavLink)}</div>
          </div>
        </nav>

        <div className="border-t border-slate-800/80 p-3.5">
          <Link
            href="/settings"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 rounded-xl bg-slate-900/90 px-3 py-2.5 hover:bg-slate-800 transition-colors"
          >
            <Store className="h-5 w-5 text-amber-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{restaurantName}</p>
              <p className="text-[11px] text-slate-400">Single-Store Local POS</p>
            </div>
          </Link>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-stone-200 bg-white/90 backdrop-blur-md px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl border border-stone-200 p-2 text-stone-700 hover:bg-stone-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-stone-900 truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-stone-500 truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {pathname !== "/pos" && (
              <Link
                href="/pos"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700 transition-colors"
              >
                <ShoppingBag className="h-4 w-4" />
                Open POS
              </Link>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative rounded-xl border border-stone-200 bg-white p-2 text-stone-700 hover:bg-stone-100 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-stone-200 bg-white shadow-xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
                    <span className="text-sm font-semibold text-stone-900">
                      Notifications ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-800"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-stone-100">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-stone-500">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 text-xs ${
                            n.is_read ? "bg-white" : "bg-amber-50/50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-stone-900">{n.title}</p>
                            {!n.is_read && (
                              <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0 mt-1" />
                            )}
                          </div>
                          <p className="text-stone-600 mt-0.5 leading-snug">{n.message}</p>
                          <p className="text-[10px] text-stone-400 mt-1">
                            {formatDateTime(n.created_at)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
