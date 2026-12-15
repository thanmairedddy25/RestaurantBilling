"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Search, UserPlus, Edit3, Award, History, Users } from "lucide-react";
import type { Customer } from "@/types/database";

interface CustomerOrderSummary {
  id: string;
  order_number: string;
  order_type: string;
  status: string;
  total_amount: number;
  created_at: string;
}

export default function CustomersPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [loyaltyPoints, setLoyaltyPoints] = useState("0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyOrders, setHistoryOrders] = useState<CustomerOrderSummary[]>([]);

  const loadCustomers = useCallback(async () => {
    try {
      const [custRes, setRes] = await Promise.all([
        fetch(`/api/customers${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`),
        fetch("/api/settings"),
      ]);
      const [custData, setData] = await Promise.all([custRes.json(), setRes.json()]);
      setCustomers(custData.customers ?? []);
      if (setData.restaurant?.currency_symbol) {
        setCurrencySymbol(setData.restaurant.currency_symbol);
      }
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCustomers();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadCustomers]);

  function openNew() {
    setEditing(null);
    setName("");
    setPhone("");
    setEmail("");
    setAddress("");
    setLoyaltyPoints("0");
    setNotes("");
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email ?? "");
    setAddress(c.address ?? "");
    setLoyaltyPoints(String(c.loyalty_points ?? 0));
    setNotes(c.notes ?? "");
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/customers", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          name,
          phone,
          email,
          address,
          loyalty_points: Number(loyaltyPoints || 0),
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Save failed", data.error);
        return;
      }
      toast.success(editing ? "Customer updated" : "Customer added");
      setModalOpen(false);
      loadCustomers();
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(c: Customer) {
    setHistoryCustomer(c);
    setHistoryOrders([]);
    const res = await fetch(`/api/customers?id=${c.id}`);
    if (res.ok) {
      const data = await res.json();
      setHistoryOrders(data.orders ?? []);
    }
  }

  return (
    <AppShell
      title="Customer CRM & Loyalty"
      subtitle="Manage diner profiles, lifetime spend, loyalty points, and order history"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer by name, phone, email..."
              className="w-full rounded-xl border border-stone-300 pl-10 pr-3.5 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <UserPlus className="h-4 w-4" />
            Add Customer
          </button>
        </div>

        {loading ? (
          <div className="h-64 rounded-2xl border border-stone-200 bg-white animate-pulse" />
        ) : customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No Customers Found"
            description="Add regular guests or create orders with phone numbers to track loyalty."
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 border-b border-stone-200 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold text-right">Visits</th>
                  <th className="px-4 py-3 font-semibold text-right">Total Spent</th>
                  <th className="px-4 py-3 font-semibold text-right">Loyalty Pts</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-stone-900 text-sm">{c.name}</p>
                      <p className="text-stone-500 truncate max-w-xs">{c.address || "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono text-stone-800">{c.phone}</p>
                      <p className="text-stone-500">{c.email || "—"}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {c.total_visits}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-stone-900">
                      {formatCurrency(Number(c.total_spent), currencySymbol)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 font-mono font-semibold text-amber-800">
                        <Award className="h-3 w-3" />
                        {c.loyalty_points}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openHistory(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-100"
                        >
                          <History className="h-3.5 w-3.5" />
                          Orders
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add New Customer"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Phone *</label>
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Loyalty Points</label>
              <input
                type="number"
                min={0}
                value={loyaltyPoints}
                onChange={(e) => setLoyaltyPoints(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Preferences / Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? "Saving..." : "Save Customer"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(historyCustomer)}
        onClose={() => setHistoryCustomer(null)}
        title={`Order History — ${historyCustomer?.name ?? ""}`}
        subtitle={`${historyCustomer?.phone ?? ""} • ${historyCustomer?.loyalty_points ?? 0} Loyalty Points`}
      >
        {historyOrders.length === 0 ? (
          <p className="py-8 text-center text-xs text-stone-500">
            No orders linked to this customer yet.
          </p>
        ) : (
          <div className="divide-y divide-stone-100 text-xs">
            {historyOrders.map((o) => (
              <div key={o.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-mono font-bold text-stone-900">{o.order_number}</p>
                  <p className="text-stone-500">
                    {formatDateTime(o.created_at)} • {o.order_type.replace("_", "-")}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <p className="font-mono font-bold text-stone-900">
                    {formatCurrency(Number(o.total_amount), currencySymbol)}
                  </p>
                  <Badge variant={statusVariant(o.status)}>{o.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
