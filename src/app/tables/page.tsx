"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency } from "@/lib/format";
import {
  Plus,
  Users,
  ArrowRightLeft,
  GitMerge,
  Edit3,
  Trash2,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import type { RestaurantTable, TableStatus } from "@/types/database";

interface EnrichedTable extends RestaurantTable {
  active_order?: {
    id: string;
    order_number: string;
    status: string;
    guest_count: number | null;
    total_amount: number;
    created_at: string;
    customer_name: string;
  } | null;
}

export default function TablesPage() {
  const toast = useToast();
  const [tables, setTables] = useState<EnrichedTable[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  // Add/Edit Table Modal (Admin)
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<EnrichedTable | null>(null);
  const [tableNumber, setTableNumber] = useState("");
  const [section, setSection] = useState("Main Dining");
  const [capacity, setCapacity] = useState("4");
  const [tableStatus, setTableStatus] = useState<TableStatus>("available");
  const [notes, setNotes] = useState("");
  const [savingTable, setSavingTable] = useState(false);

  // Transfer Order Modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferOrderId, setTransferOrderId] = useState("");
  const [transferTargetTableId, setTransferTargetTableId] = useState("");
  const [transferring, setTransferring] = useState(false);

  // Merge Bills Modal
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergePrimaryId, setMergePrimaryId] = useState("");
  const [mergeSecondaryId, setMergeSecondaryId] = useState("");
  const [merging, setMerging] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<EnrichedTable | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [tblRes, setRes] = await Promise.all([
        fetch("/api/tables"),
        fetch("/api/settings"),
      ]);
      const [tblData, setData] = await Promise.all([tblRes.json(), setRes.json()]);
      setTables(tblData.tables ?? []);
      if (setData.restaurant?.currency_symbol) {
        setCurrencySymbol(setData.restaurant.currency_symbol);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const occupiedTables = useMemo(
    () => tables.filter((t) => t.active_order),
    [tables]
  );

  const availableTables = useMemo(
    () => tables.filter((t) => t.status === "available" && !t.active_order),
    [tables]
  );

  const sections = useMemo(() => {
    const filtered =
      statusFilter === "all" ? tables : tables.filter((t) => t.status === statusFilter);
    const map = new Map<string, EnrichedTable[]>();
    for (const t of filtered) {
      const list = map.get(t.section) ?? [];
      list.push(t);
      map.set(t.section, list);
    }
    return Array.from(map.entries());
  }, [tables, statusFilter]);

  function openAddTable() {
    setEditingTable(null);
    setTableNumber("");
    setSection("Main Dining");
    setCapacity("4");
    setTableStatus("available");
    setNotes("");
    setTableModalOpen(true);
  }

  function openEditTable(t: EnrichedTable) {
    setEditingTable(t);
    setTableNumber(t.table_number);
    setSection(t.section);
    setCapacity(String(t.capacity));
    setTableStatus(t.status);
    setNotes(t.notes ?? "");
    setTableModalOpen(true);
  }

  async function handleSaveTable(e: React.FormEvent) {
    e.preventDefault();
    setSavingTable(true);
    try {
      const res = await fetch("/api/tables", {
        method: editingTable ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingTable ? { id: editingTable.id } : {}),
          table_number: tableNumber,
          section,
          capacity: Number(capacity),
          status: tableStatus,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Save failed", data.error);
        return;
      }
      toast.success(editingTable ? "Table updated" : "Table added");
      setTableModalOpen(false);
      loadData();
    } finally {
      setSavingTable(false);
    }
  }

  async function quickUpdateStatus(table: EnrichedTable, status: TableStatus) {
    const res = await fetch("/api/tables", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: table.id, status }),
    });
    if (res.ok) {
      toast.success(`Table ${table.table_number} marked ${status}`);
      loadData();
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setTransferring(true);
    try {
      const res = await fetch("/api/tables/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: transferOrderId,
          target_table_id: transferTargetTableId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Transfer failed", data.error);
        return;
      }
      toast.success("Table Transferred", data.message);
      setTransferOpen(false);
      loadData();
    } finally {
      setTransferring(false);
    }
  }

  async function handleMerge(e: React.FormEvent) {
    e.preventDefault();
    setMerging(true);
    try {
      const res = await fetch("/api/tables/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primary_order_id: mergePrimaryId,
          secondary_order_id: mergeSecondaryId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Merge failed", data.error);
        return;
      }
      toast.success("Bills Merged", data.message);
      setMergeOpen(false);
      loadData();
    } finally {
      setMerging(false);
    }
  }

  async function handleDeleteTable() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/tables?id=${deleteTarget.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Delete failed", data.error);
      return;
    }
    toast.success(`Table ${deleteTarget.table_number} deleted`);
    setDeleteTarget(null);
    loadData();
  }

  const counts = {
    all: tables.length,
    available: tables.filter((t) => t.status === "available").length,
    occupied: tables.filter((t) => t.status === "occupied").length,
    reserved: tables.filter((t) => t.status === "reserved").length,
    cleaning: tables.filter((t) => t.status === "cleaning").length,
  };

  return (
    <AppShell
      title="Floor & Table Management"
      subtitle="Visual dining room floor plan, table assignment, transfers, and bill merging"
    >
      <div className="space-y-5">
        {/* Top Controls & Status Chips */}
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "available", "occupied", "reserved", "cleaning"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                  statusFilter === s
                    ? "bg-slate-900 text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {s} ({counts[s]})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={occupiedTables.length < 1 || availableTables.length < 1}
              onClick={() => {
                setTransferOrderId(occupiedTables[0]?.active_order?.id ?? "");
                setTransferTargetTableId(availableTables[0]?.id ?? "");
                setTransferOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-40"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Transfer Order
            </button>
            <button
              type="button"
              disabled={occupiedTables.length < 2}
              onClick={() => {
                setMergePrimaryId(occupiedTables[0]?.active_order?.id ?? "");
                setMergeSecondaryId(occupiedTables[1]?.active_order?.id ?? "");
                setMergeOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-40"
            >
              <GitMerge className="h-3.5 w-3.5" />
              Merge Bills
            </button>
            <button
              type="button"
              onClick={openAddTable}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <Plus className="h-4 w-4" />
              Add Table
            </button>
          </div>
        </div>

        {/* Visual Floor Layout by Section */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-44 rounded-2xl bg-white border border-stone-200 animate-pulse" />
            ))}
          </div>
        ) : (
          sections.map(([sectionName, sectionTables]) => (
            <section key={sectionName} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-stone-600">
                  {sectionName}
                </h2>
                <span className="text-xs text-stone-500">
                  {sectionTables.length} table(s)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {sectionTables.map((t) => {
                  const borderAccent =
                    t.status === "available"
                      ? "border-emerald-300 bg-emerald-50/20"
                      : t.status === "occupied"
                      ? "border-violet-300 bg-violet-50/30"
                      : t.status === "reserved"
                      ? "border-amber-300 bg-amber-50/30"
                      : "border-sky-300 bg-sky-50/30";

                  return (
                    <div
                      key={t.id}
                      className={`rounded-2xl border-2 bg-white p-4 shadow-xs flex flex-col justify-between gap-3 ${borderAccent}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-lg font-extrabold text-stone-900">
                              {t.table_number}
                            </span>
                            <Badge variant={statusVariant(t.status)}>{t.status}</Badge>
                          </div>
                          <p className="inline-flex items-center gap-1 text-xs text-stone-500 mt-1">
                            <Users className="h-3.5 w-3.5" />
                            Seats {t.capacity}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditTable(t)}
                            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
                            aria-label={`Edit ${t.table_number}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            aria-label={`Delete ${t.table_number}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {t.active_order ? (
                        <div className="rounded-xl bg-white border border-stone-200 p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-stone-900">
                              {t.active_order.order_number}
                            </span>
                            <Badge variant={statusVariant(t.active_order.status)}>
                              {t.active_order.status}
                            </Badge>
                          </div>
                          <p className="text-stone-600">
                            {t.active_order.customer_name || "Guest"} •{" "}
                            {t.active_order.guest_count ?? t.capacity} guests
                          </p>
                          <p className="font-mono font-bold text-amber-700 text-sm">
                            {formatCurrency(Number(t.active_order.total_amount), currencySymbol)}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-stone-500 min-h-[44px]">
                          {t.notes || "Ready for seating"}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/70">
                        {t.active_order ? (
                          <Link
                            href="/orders"
                            className="flex-1 text-center rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                          >
                            Manage Order
                          </Link>
                        ) : (
                          <Link
                            href={`/pos?tableId=${t.id}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            <ShoppingBag className="h-3.5 w-3.5" />
                            Assign Order
                          </Link>
                        )}

                        {!t.active_order && (
                          <select
                            value={t.status}
                            onChange={(e) => quickUpdateStatus(t, e.target.value as TableStatus)}
                            className="rounded-xl border border-stone-300 bg-white px-2 py-1.5 text-[11px] font-medium"
                          >
                            <option value="available">Available</option>
                            <option value="reserved">Reserved</option>
                            <option value="cleaning">Cleaning</option>
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Add/Edit Table Modal */}
      <Modal
        open={tableModalOpen}
        onClose={() => setTableModalOpen(false)}
        title={editingTable ? `Edit Table ${editingTable.table_number}` : "Add Restaurant Table"}
      >
        <form onSubmit={handleSaveTable} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Table Number *</label>
              <input
                type="text"
                required
                value={tableNumber}
                onChange={(e) => setTableNumber(e.target.value)}
                placeholder="e.g. T9"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Capacity *</label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Floor Section *</label>
              <input
                type="text"
                required
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="Main Dining"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Status</label>
              <select
                value={tableStatus}
                onChange={(e) => setTableStatus(e.target.value as TableStatus)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="available">Available</option>
                <option value="occupied">Occupied</option>
                <option value="reserved">Reserved</option>
                <option value="cleaning">Cleaning</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Near window, wheelchair accessible"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTableModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingTable}
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {savingTable ? "Saving..." : "Save Table"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Order Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Order to Another Table"
        subtitle="Moves the active dine-in order and updates table statuses automatically"
      >
        <form onSubmit={handleTransfer} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">
              Active Table Order *
            </label>
            <select
              required
              value={transferOrderId}
              onChange={(e) => setTransferOrderId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {occupiedTables.map((t) => (
                <option key={t.id} value={t.active_order!.id}>
                  Table {t.table_number} — {t.active_order!.order_number} (
                  {formatCurrency(Number(t.active_order!.total_amount), currencySymbol)})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">
              Destination Available Table *
            </label>
            <select
              required
              value={transferTargetTableId}
              onChange={(e) => setTransferTargetTableId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {availableTables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.table_number} ({t.section} • Seats {t.capacity})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTransferOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={transferring}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              {transferring ? "Transferring..." : "Transfer Order"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Merge Bills Modal */}
      <Modal
        open={mergeOpen}
        onClose={() => setMergeOpen(false)}
        title="Merge Table Bills"
        subtitle="Combines items from a secondary active table into the primary table bill"
      >
        <form onSubmit={handleMerge} className="space-y-4">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
            <Sparkles className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              All dishes from the secondary table will be moved into the primary order, totals & GST recalculated, and the secondary table freed.
            </span>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Primary Table Order *</label>
            <select
              required
              value={mergePrimaryId}
              onChange={(e) => setMergePrimaryId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {occupiedTables.map((t) => (
                <option key={t.id} value={t.active_order!.id}>
                  Table {t.table_number} — {t.active_order!.order_number}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">
              Secondary Table Order to Merge *
            </label>
            <select
              required
              value={mergeSecondaryId}
              onChange={(e) => setMergeSecondaryId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {occupiedTables.map((t) => (
                <option key={t.id} value={t.active_order!.id}>
                  Table {t.table_number} — {t.active_order!.order_number}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMergeOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={merging}
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white"
            >
              {merging ? "Merging..." : "Merge Bills"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteTable}
        title={`Delete Table ${deleteTarget?.table_number ?? ""}?`}
        description="This removes the table from the dining floor layout."
        confirmLabel="Delete Table"
      />
    </AppShell>
  );
}
