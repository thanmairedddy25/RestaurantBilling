"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  Plus,
  AlertTriangle,
  Edit3,
  Trash2,
  ArrowUpDown,
  ChefHat,
  Search,
} from "lucide-react";
import type {
  InventoryItem,
  InventoryTransaction,
  MenuItem,
  Recipe,
  Supplier,
} from "@/types/database";

export default function InventoryPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"stock" | "recipes" | "history">("stock");
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Add/Edit Ingredient Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [unit, setUnit] = useState("kg");
  const [qty, setQty] = useState("0");
  const [minStock, setMinStock] = useState("5");
  const [purchasePrice, setPurchasePrice] = useState("0");
  const [supplierId, setSupplierId] = useState("");

  // Stock Adjustment Modal
  const [adjItem, setAdjItem] = useState<InventoryItem | null>(null);
  const [adjType, setAdjType] = useState<"purchase" | "adjustment" | "wastage" | "return">(
    "purchase"
  );
  const [adjDelta, setAdjDelta] = useState("");
  const [adjNotes, setAdjNotes] = useState("");

  // Recipe Modal
  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recipeMenuId, setRecipeMenuId] = useState("");
  const [recipeYield, setRecipeYield] = useState("1");
  const [recipeRows, setRecipeRows] = useState<
    Array<{ inventory_item_id: string; quantity_required: string; unit: string }>
  >([]);

  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [invRes, supRes, menuRes, recRes, setRes] = await Promise.all([
      fetch("/api/inventory"),
      fetch("/api/suppliers"),
      fetch("/api/menu/items"),
      fetch("/api/recipes"),
      fetch("/api/settings"),
    ]);

    const [invData, supData, menuData, recData, setData] = await Promise.all([
      invRes.json(),
      supRes.json(),
      menuRes.json(),
      recRes.json(),
      setRes.json(),
    ]);

    setItems(invData.items ?? []);
    setTransactions(invData.transactions ?? []);
    setSuppliers(supData.suppliers ?? []);
    setMenuItems(menuData.items ?? []);
    setRecipes(recData.recipes ?? []);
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

  const lowStockItems = useMemo(
    () => items.filter((i) => Number(i.quantity_available) <= Number(i.min_stock_level)),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (lowStockOnly && Number(i.quantity_available) > Number(i.min_stock_level)) return false;
      if (q && !i.name.toLowerCase().includes(q) && !(i.sku || "").toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [items, lowStockOnly, search]);

  function openNewItem() {
    setEditing(null);
    setName("");
    setSku("");
    setUnit("kg");
    setQty("0");
    setMinStock("5");
    setPurchasePrice("0");
    setSupplierId(suppliers[0]?.id ?? "");
    setItemModalOpen(true);
  }

  function openEditItem(i: InventoryItem) {
    setEditing(i);
    setName(i.name);
    setSku(i.sku ?? "");
    setUnit(i.unit);
    setQty(String(i.quantity_available));
    setMinStock(String(i.min_stock_level));
    setPurchasePrice(String(i.purchase_price));
    setSupplierId(i.supplier_id ?? "");
    setItemModalOpen(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/inventory", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          name,
          sku,
          unit,
          quantity_available: Number(qty),
          min_stock_level: Number(minStock),
          purchase_price: Number(purchasePrice),
          supplier_id: supplierId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Save failed", data.error);
        return;
      }
      toast.success(editing ? "Ingredient updated" : "Ingredient added");
      setItemModalOpen(false);
      loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleAdjustStock(e: React.FormEvent) {
    e.preventDefault();
    if (!adjItem) return;
    setSaving(true);
    try {
      const res = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inventory_item_id: adjItem.id,
          transaction_type: adjType,
          quantity_delta: Number(adjDelta),
          notes: adjNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Adjustment failed", data.error);
        return;
      }
      toast.success("Stock adjusted");
      setAdjItem(null);
      loadData();
    } finally {
      setSaving(false);
    }
  }

  function openRecipeModal(existingRecipe?: Recipe) {
    if (existingRecipe) {
      setRecipeMenuId(existingRecipe.menu_item_id);
      setRecipeYield(String(existingRecipe.yield_servings));
      setRecipeRows(
        (existingRecipe.recipe_ingredients ?? []).map((ri) => ({
          inventory_item_id: ri.inventory_item_id,
          quantity_required: String(ri.quantity_required),
          unit: ri.unit,
        }))
      );
    } else {
      setRecipeMenuId(menuItems[0]?.id ?? "");
      setRecipeYield("1");
      setRecipeRows(
        items[0]
          ? [{ inventory_item_id: items[0].id, quantity_required: "0.200", unit: items[0].unit }]
          : []
      );
    }
    setRecipeModalOpen(true);
  }

  async function handleSaveRecipe(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          menu_item_id: recipeMenuId,
          yield_servings: Number(recipeYield || 1),
          ingredients: recipeRows.map((r) => ({
            inventory_item_id: r.inventory_item_id,
            quantity_required: Number(r.quantity_required),
            unit: r.unit,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Recipe save failed", data.error);
        return;
      }
      toast.success("Recipe mapping saved");
      setRecipeModalOpen(false);
      loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteItem() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/inventory?id=${deleteTarget.id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
      loadData();
    }
  }

  return (
    <AppShell
      title="Inventory & Recipe Control"
      subtitle="Track ingredient stock, low-stock alerts, stock movements, and automated recipe deduction"
    >
      <div className="space-y-5">
          {lowStockItems.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-amber-950">
                <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                <div className="text-xs">
                  <p className="font-bold">
                    {lowStockItems.length} ingredient(s) below minimum stock threshold
                  </p>
                  <p className="text-amber-800">
                    {lowStockItems.map((i) => `${i.name} (${i.quantity_available} ${i.unit})`).join(", ")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTab("stock");
                  setLowStockOnly((prev) => !prev);
                }}
                className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                {lowStockOnly ? "Show All Stock" : "Filter Low Stock"}
              </button>
            </div>
          )}

          {/* Tabs & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 rounded-xl bg-stone-200/70 p-1">
              {(
                [
                  { id: "stock", label: `Stock Items (${items.length})` },
                  { id: "recipes", label: `Recipe Mappings (${recipes.length})` },
                  { id: "history", label: "Movement History" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    tab === t.id ? "bg-white text-stone-900 shadow-xs" : "text-stone-600"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {tab === "recipes" ? (
                <button
                  type="button"
                  onClick={() => openRecipeModal()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  <ChefHat className="h-4 w-4" />
                  Map Dish Recipe
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openNewItem}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" />
                  Add Ingredient
                </button>
              )}
            </div>
          </div>

          {tab === "stock" && (
            <div className="space-y-3">
              <div className="relative max-w-sm">
                <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ingredient or SKU..."
                  className="w-full rounded-xl border border-stone-300 bg-white pl-10 pr-3.5 py-2 text-sm"
                />
              </div>

              <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
                <table className="w-full text-left text-sm">
                  <thead className="bg-stone-50 border-b border-stone-200 text-xs uppercase text-stone-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Ingredient</th>
                      <th className="px-4 py-3 font-semibold">Supplier</th>
                      <th className="px-4 py-3 font-semibold text-right">Available</th>
                      <th className="px-4 py-3 font-semibold text-right">Min Level</th>
                      <th className="px-4 py-3 font-semibold text-right">Unit Cost</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-xs">
                    {filteredItems.map((item) => {
                      const isLow = Number(item.quantity_available) <= Number(item.min_stock_level);
                      return (
                        <tr key={item.id} className="hover:bg-stone-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-stone-900 text-sm">{item.name}</p>
                            <p className="font-mono text-[11px] text-stone-500">{item.sku || "—"}</p>
                          </td>
                          <td className="px-4 py-3 text-stone-600">{item.supplier?.name ?? "—"}</td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-stone-900">
                            {Number(item.quantity_available).toFixed(2)} {item.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-stone-500">
                            {Number(item.min_stock_level).toFixed(2)} {item.unit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono">
                            {formatCurrency(Number(item.purchase_price), currencySymbol)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={isLow ? "danger" : "success"}>
                              {isLow ? "Low Stock" : "Healthy"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setAdjItem(item);
                                  setAdjType("purchase");
                                  setAdjDelta("");
                                  setAdjNotes("");
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1.5 font-semibold text-stone-700 hover:bg-stone-100"
                              >
                                <ArrowUpDown className="h-3.5 w-3.5" />
                                Adjust
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditItem(item)}
                                className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="rounded-lg border border-stone-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "recipes" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recipes.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-stone-900">
                        {rec.menu_item?.name ?? "Dish"}
                      </h3>
                      <p className="text-xs text-stone-500">
                        Deducts automatically per {rec.yield_servings} serving(s) on order completion
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openRecipeModal(rec)}
                      className="text-xs font-semibold text-amber-700 hover:underline"
                    >
                      Edit
                    </button>
                  </div>
                  <div className="divide-y divide-stone-100 text-xs">
                    {(rec.recipe_ingredients ?? []).map((ri) => (
                      <div key={ri.id} className="flex justify-between py-1.5">
                        <span className="text-stone-700">{ri.inventory_item?.name}</span>
                        <span className="font-mono font-semibold text-stone-900">
                          {ri.quantity_required} {ri.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === "history" && (
            <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
              <table className="w-full text-left text-sm">
                <thead className="bg-stone-50 border-b border-stone-200 text-xs uppercase text-stone-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                    <th className="px-4 py-3 font-semibold">Ingredient</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold text-right">Delta</th>
                    <th className="px-4 py-3 font-semibold text-right">After</th>
                    <th className="px-4 py-3 font-semibold">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-xs">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 text-stone-500">{formatDateTime(tx.created_at)}</td>
                      <td className="px-4 py-3 font-semibold text-stone-900">
                        {tx.inventory_item?.name ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={tx.quantity_change >= 0 ? "success" : "warning"}>
                          {tx.transaction_type.replace("_", " ")}
                        </Badge>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-bold ${
                          tx.quantity_change >= 0 ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {tx.quantity_change >= 0 ? "+" : ""}
                        {Number(tx.quantity_change).toFixed(3)} {tx.inventory_item?.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-stone-900">
                        {Number(tx.quantity_after).toFixed(3)} {tx.inventory_item?.unit}
                      </td>
                      <td className="px-4 py-3 text-stone-600">{tx.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      {/* Add/Edit Ingredient Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add Ingredient"}
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">SKU</label>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Unit *</label>
              <input
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="kg / litre / pcs"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Qty Available</label>
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Min Stock Alert</label>
              <input
                type="number"
                step="0.001"
                min="0"
                required
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Purchase Price</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? "Saving..." : "Save Ingredient"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={Boolean(adjItem)}
        onClose={() => setAdjItem(null)}
        title={`Adjust Stock — ${adjItem?.name ?? ""}`}
        subtitle={`Current Stock: ${adjItem?.quantity_available ?? 0} ${adjItem?.unit ?? ""}`}
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Movement Type</label>
              <select
                value={adjType}
                onChange={(e) =>
                  setAdjType(
                    e.target.value as "purchase" | "adjustment" | "wastage" | "return"
                  )
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="purchase">Purchase / Restock (+)</option>
                <option value="adjustment">Manual Adjustment (+/-)</option>
                <option value="wastage">Spoilage / Wastage (-)</option>
                <option value="return">Supplier Return (+/-)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">
                Quantity ({adjItem?.unit})
              </label>
              <input
                type="number"
                step="0.001"
                required
                value={adjDelta}
                onChange={(e) => setAdjDelta(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Notes</label>
            <input
              type="text"
              value={adjNotes}
              onChange={(e) => setAdjNotes(e.target.value)}
              placeholder="Reason or invoice ref"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdjItem(null)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? "Applying..." : "Apply Adjustment"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Recipe Mapping Modal */}
      <Modal
        open={recipeModalOpen}
        onClose={() => setRecipeModalOpen(false)}
        title="Map Recipe Ingredients"
        subtitle="Automatically deduct these quantities when an order completes"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveRecipe} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Menu Dish *</label>
              <select
                required
                value={recipeMenuId}
                onChange={(e) => setRecipeMenuId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {menuItems.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Yield Servings</label>
              <input
                type="number"
                min={1}
                required
                value={recipeYield}
                onChange={(e) => setRecipeYield(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-stone-700">Ingredients</p>
            {recipeRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={row.inventory_item_id}
                  onChange={(e) => {
                    const inv = items.find((i) => i.id === e.target.value);
                    setRecipeRows((prev) =>
                      prev.map((r, i) =>
                        i === idx
                          ? {
                              ...r,
                              inventory_item_id: e.target.value,
                              unit: inv?.unit ?? r.unit,
                            }
                          : r
                      )
                    );
                  }}
                  className="col-span-6 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs"
                >
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  required
                  value={row.quantity_required}
                  onChange={(e) =>
                    setRecipeRows((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, quantity_required: e.target.value } : r
                      )
                    )
                  }
                  className="col-span-3 rounded-xl border border-stone-300 px-2.5 py-2 text-xs font-mono"
                />
                <span className="col-span-2 text-xs text-stone-500">{row.unit}</span>
                {recipeRows.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setRecipeRows((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                if (!items[0]) return;
                setRecipeRows((prev) => [
                  ...prev,
                  {
                    inventory_item_id: items[0].id,
                    quantity_required: "0.100",
                    unit: items[0].unit,
                  },
                ]);
              }}
              className="text-xs font-semibold text-amber-700 hover:underline"
            >
              + Add Ingredient
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setRecipeModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {saving ? "Saving..." : "Save Recipe"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteItem}
        title={`Delete ${deleteTarget?.name ?? ""}?`}
        description="Removes this ingredient and its stock movement logs."
        confirmLabel="Delete"
      />
    </AppShell>
  );
}
