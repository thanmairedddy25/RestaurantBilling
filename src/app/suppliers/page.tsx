"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Plus, Search, Edit3, Trash2, Receipt } from "lucide-react";
import type { InventoryItem, Supplier, SupplierPurchase } from "@/types/database";

export default function SuppliersPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"suppliers" | "purchases">("suppliers");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [search, setSearch] = useState("");

  // Supplier Modal
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [gstin, setGstin] = useState("");

  // Purchase Modal
  const [purModalOpen, setPurModalOpen] = useState(false);
  const [purSupplierId, setPurSupplierId] = useState("");
  const [purInvId, setPurInvId] = useState("");
  const [purRef, setPurRef] = useState("");
  const [purQty, setPurQty] = useState("10");
  const [purUnitPrice, setPurUnitPrice] = useState("100");
  const [purPaid, setPurPaid] = useState("1000");
  const [purMethod, setPurMethod] = useState("online");
  const [purRestock, setPurRestock] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [supRes, purRes, invRes, setRes] = await Promise.all([
      fetch("/api/suppliers"),
      fetch("/api/suppliers/purchases"),
      fetch("/api/inventory"),
      fetch("/api/settings"),
    ]);
    const [supData, purData, invData, setData] = await Promise.all([
      supRes.json(),
      purRes.json(),
      invRes.json(),
      setRes.json(),
    ]);
    setSuppliers(supData.suppliers ?? []);
    setPurchases(purData.purchases ?? []);
    setInventoryItems(invData.items ?? []);
    if (setData.restaurant?.currency_symbol) {
      setCurrencySymbol(setData.restaurant.currency_symbol);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.contact_person || "").toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  function openNewSupplier() {
    setEditing(null);
    setName("");
    setContactPerson("");
    setPhone("");
    setEmail("");
    setAddress("");
    setGstin("");
    setSupModalOpen(true);
  }

  function openEditSupplier(s: Supplier) {
    setEditing(s);
    setName(s.name);
    setContactPerson(s.contact_person ?? "");
    setPhone(s.phone);
    setEmail(s.email ?? "");
    setAddress(s.address ?? "");
    setGstin(s.gstin ?? "");
    setSupModalOpen(true);
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/suppliers", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          name,
          contact_person: contactPerson,
          phone,
          email,
          address,
          gstin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Save failed", data.error);
        return;
      }
      toast.success(editing ? "Supplier updated" : "Supplier added");
      setSupModalOpen(false);
      loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleCreatePurchase(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/suppliers/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplier_id: purSupplierId,
          inventory_item_id: purInvId || null,
          invoice_reference: purRef,
          quantity: Number(purQty),
          unit_price: Number(purUnitPrice),
          paid_amount: Number(purPaid),
          payment_method: purMethod,
          restock_inventory: purRestock,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Purchase failed", data.error);
        return;
      }
      toast.success("Purchase recorded");
      setPurModalOpen(false);
      loadData();
    } finally {
      setSaving(false);
    }
  }

  async function markPurchasePaid(p: SupplierPurchase) {
    const res = await fetch("/api/suppliers/purchases", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p.id, paid_amount: p.total_amount }),
    });
    if (res.ok) {
      toast.success("Supplier payment settled");
      loadData();
    }
  }

  async function handleDeleteSupplier() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/suppliers?id=${deleteTarget.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Delete failed", data.error);
      return;
    }
    toast.success(`Deleted ${deleteTarget.name}`);
    setDeleteTarget(null);
    loadData();
  }

  return (
    <AppShell
      title="Suppliers & Vendor Purchases"
      subtitle="Manage food vendors, procurement invoices, stock restocks, and vendor payments"
    >
      <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 rounded-xl bg-stone-200/70 p-1">
              <button
                type="button"
                onClick={() => setTab("suppliers")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  tab === "suppliers" ? "bg-white text-stone-900 shadow-xs" : "text-stone-600"
                }`}
              >
                Suppliers ({suppliers.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("purchases")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  tab === "purchases" ? "bg-white text-stone-900 shadow-xs" : "text-stone-600"
                }`}
              >
                Purchase & Payment Log ({purchases.length})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPurSupplierId(suppliers[0]?.id ?? "");
                  setPurInvId(inventoryItems[0]?.id ?? "");
                  setPurRef("");
                  setPurModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <Receipt className="h-4 w-4" />
                Record Purchase
              </button>
              <button
                type="button"
                onClick={openNewSupplier}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <Plus className="h-4 w-4" />
                Add Supplier
              </button>
            </div>
          </div>

          {tab === "suppliers" ? (
            <div className="space-y-3">
              <div className="relative max-w-sm">
                <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search supplier name, contact, phone..."
                  className="w-full rounded-xl border border-stone-300 bg-white pl-10 pr-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredSuppliers.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-stone-900">{s.name}</h3>
                          <p className="text-xs text-stone-500">
                            Contact: {s.contact_person || "—"}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => openEditSupplier(s)}
                            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-3 text-xs text-stone-600 space-y-1">
                        <p className="font-mono">{s.phone}</p>
                        {s.email && <p>{s.email}</p>}
                        {s.address && <p className="text-stone-500">{s.address}</p>}
                        {s.gstin && (
                          <p className="font-mono text-[11px] text-stone-500">GSTIN: {s.gstin}</p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 border-b border-stone-200 text-xs uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Supplier & Invoice</th>
                    <th className="px-4 py-3 font-semibold">Ingredient</th>
                    <th className="px-4 py-3 font-semibold text-right">Total</th>
                    <th className="px-4 py-3 font-semibold text-right">Paid</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 text-stone-500">{formatDateTime(p.purchased_at)}</td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-stone-900">{p.supplier?.name}</p>
                        <p className="font-mono text-stone-500">{p.invoice_reference || "—"}</p>
                      </td>
                      <td className="px-4 py-3 text-stone-700">
                        {p.inventory_item?.name ?? "General Supply"} ({p.quantity}{" "}
                        {p.inventory_item?.unit ?? ""})
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-stone-900">
                        {formatCurrency(Number(p.total_amount), currencySymbol)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-stone-700">
                        {formatCurrency(Number(p.paid_amount), currencySymbol)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(p.payment_status)}>
                          {p.payment_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {p.payment_status !== "paid" && (
                          <button
                            type="button"
                            onClick={() => markPurchasePaid(p)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      {/* Supplier Form Modal */}
      <Modal
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add Supplier"}
      >
        <form onSubmit={handleSaveSupplier} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Supplier Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Contact Person</label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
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
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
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
            <label className="block text-xs font-semibold text-stone-700">GSTIN</label>
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSupModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? "Saving..." : "Save Supplier"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Supplier Purchase Modal */}
      <Modal
        open={purModalOpen}
        onClose={() => setPurModalOpen(false)}
        title="Record Supplier Purchase"
        subtitle="Logs purchase invoice & optionally increments inventory stock"
      >
        <form onSubmit={handleCreatePurchase} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Supplier *</label>
              <select
                required
                value={purSupplierId}
                onChange={(e) => setPurSupplierId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Ingredient</label>
              <select
                value={purInvId}
                onChange={(e) => setPurInvId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">General Supply</option>
                {inventoryItems.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Quantity</label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={purQty}
                onChange={(e) => setPurQty(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Unit Price</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purUnitPrice}
                onChange={(e) => setPurUnitPrice(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Paid Amount</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purPaid}
                onChange={(e) => setPurPaid(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Invoice Ref #</label>
              <input
                type="text"
                value={purRef}
                onChange={(e) => setPurRef(e.target.value)}
                placeholder="SUP-INV-..."
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Payment Method</label>
              <select
                value={purMethod}
                onChange={(e) => setPurMethod(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="online">Bank Transfer / Online</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="card">Card</option>
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={purRestock}
              onChange={(e) => setPurRestock(e.target.checked)}
            />
            Automatically add quantity to Inventory Stock
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPurModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? "Saving..." : "Record Purchase"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteSupplier}
        title={`Delete ${deleteTarget?.name ?? ""}?`}
        description="Removes this supplier if no purchase records reference it."
        confirmLabel="Delete"
      />
    </AppShell>
  );
}
