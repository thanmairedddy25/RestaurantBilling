"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SafeImage } from "@/components/ui/SafeImage";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency } from "@/lib/format";
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Upload,
  Sparkles,
  UtensilsCrossed,
  FolderPlus,
} from "lucide-react";
import type { DietaryType, MenuCategory, MenuItem } from "@/types/database";

export default function MenuPage() {
  const toast = useToast();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"name" | "price_asc" | "price_desc">("name");

  // Item Modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemName, setItemName] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemCategoryId, setItemCategoryId] = useState("");
  const [itemPrice, setItemPrice] = useState("");
  const [itemTaxOverride, setItemTaxOverride] = useState("");
  const [itemPrepTime, setItemPrepTime] = useState("15");
  const [itemDiet, setItemDiet] = useState<DietaryType>("veg");
  const [itemImageUrl, setItemImageUrl] = useState("");
  const [itemBestseller, setItemBestseller] = useState(false);
  const [itemAvailable, setItemAvailable] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingItem, setSavingItem] = useState(false);

  // Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catOrder, setCatOrder] = useState("10");
  const [savingCat, setSavingCat] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{ type: "item" | "category"; id: string; name: string } | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [catRes, itemRes, setRes] = await Promise.all([
        fetch("/api/menu/categories"),
        fetch("/api/menu/items"),
        fetch("/api/settings"),
      ]);
      const [catData, itemData, setData] = await Promise.all([
        catRes.json(),
        itemRes.json(),
        setRes.json(),
      ]);
      setCategories(catData.categories ?? []);
      setItems(itemData.items ?? []);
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

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (catFilter !== "all" && item.category_id !== catFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.description || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    if (sortBy === "price_asc") return [...list].sort((a, b) => Number(a.price) - Number(b.price));
    if (sortBy === "price_desc") return [...list].sort((a, b) => Number(b.price) - Number(a.price));
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [items, catFilter, search, sortBy]);

  function openNewItemModal() {
    setEditingItem(null);
    setItemName("");
    setItemDesc("");
    setItemCategoryId(categories[0]?.id ?? "");
    setItemPrice("");
    setItemTaxOverride("");
    setItemPrepTime("15");
    setItemDiet("veg");
    setItemImageUrl("");
    setItemBestseller(false);
    setItemAvailable(true);
    setItemModalOpen(true);
  }

  function openEditItemModal(item: MenuItem) {
    setEditingItem(item);
    setItemName(item.name);
    setItemDesc(item.description ?? "");
    setItemCategoryId(item.category_id);
    setItemPrice(String(item.price));
    setItemTaxOverride(item.tax_rate_override !== null ? String(item.tax_rate_override) : "");
    setItemPrepTime(String(item.prep_time_minutes));
    setItemDiet(item.dietary_type);
    setItemImageUrl(item.image_url ?? "");
    setItemBestseller(item.is_bestseller);
    setItemAvailable(item.is_available);
    setItemModalOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("bucket", "menu-images");
      const res = await fetch("/api/menu/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Upload failed", data.error);
        return;
      }
      setItemImageUrl(data.url);
      toast.success("Image uploaded");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setSavingItem(true);
    try {
      const payload = {
        ...(editingItem ? { id: editingItem.id } : {}),
        category_id: itemCategoryId,
        name: itemName,
        description: itemDesc,
        price: Number(itemPrice),
        tax_rate_override: itemTaxOverride !== "" ? Number(itemTaxOverride) : null,
        prep_time_minutes: Number(itemPrepTime || 15),
        dietary_type: itemDiet,
        image_url: itemImageUrl,
        is_bestseller: itemBestseller,
        is_available: itemAvailable,
      };
      const res = await fetch("/api/menu/items", {
        method: editingItem ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Save failed", data.error);
        return;
      }
      toast.success(editingItem ? "Dish updated" : "Dish added to menu");
      setItemModalOpen(false);
      loadData();
    } finally {
      setSavingItem(false);
    }
  }

  async function toggleAvailability(item: MenuItem) {
    const res = await fetch("/api/menu/items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, is_available: !item.is_available }),
    });
    if (res.ok) {
      toast.success(
        `${item.name} ${!item.is_available ? "enabled" : "disabled"}`
      );
      loadData();
    }
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setSavingCat(true);
    try {
      const res = await fetch("/api/menu/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName,
          description: catDesc,
          display_order: Number(catOrder || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Category failed", data.error);
        return;
      }
      toast.success("Category created", data.category.name);
      setCatName("");
      setCatDesc("");
      loadData();
    } finally {
      setSavingCat(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const endpoint =
        deleteTarget.type === "item"
          ? `/api/menu/items?id=${deleteTarget.id}`
          : `/api/menu/categories?id=${deleteTarget.id}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Delete failed", data.error);
        return;
      }
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
      loadData();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppShell title="Menu & Categories" subtitle="Manage food items, pricing, images, and custom categories">
      <div className="space-y-5">
          {/* Toolbar */}
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search menu items..."
                  className="w-full rounded-xl border border-stone-300 pl-10 pr-3.5 py-2 text-sm"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "name" | "price_asc" | "price_desc")}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium"
              >
                <option value="name">Sort: Name</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCatModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <FolderPlus className="h-4 w-4" />
                Manage Categories
              </button>
              <button
                type="button"
                onClick={openNewItemModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                <Plus className="h-4 w-4" />
                Add Food Item
              </button>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-64 rounded-2xl bg-white border border-stone-200 animate-pulse" />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={UtensilsCrossed}
              title="No Menu Items Found"
              description="Add dishes to your menu or clear your search filter."
              action={
                <button
                  type="button"
                  onClick={openNewItemModal}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Add First Dish
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-2xl border bg-white overflow-hidden shadow-xs flex flex-col ${
                    item.is_available ? "border-stone-200" : "border-stone-200 opacity-70"
                  }`}
                >
                  <div className="relative h-36 bg-stone-100">
                    <SafeImage
                      src={item.image_url}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                      <Badge variant={item.is_available ? "success" : "danger"}>
                        {item.is_available ? "Available" : "Disabled"}
                      </Badge>
                      {item.is_bestseller && (
                        <Badge variant="warning">
                          <Sparkles className="h-3 w-3" /> Bestseller
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-stone-900">{item.name}</h3>
                        <span className="font-mono text-sm font-bold text-amber-700 shrink-0">
                          {formatCurrency(Number(item.price), currencySymbol)}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-stone-500 mt-0.5">
                        {item.category?.name ?? "Uncategorized"} • {item.dietary_type.replace("_", "-")} •{" "}
                        {item.prep_time_minutes} min
                      </p>
                      <p className="text-xs text-stone-600 line-clamp-2 mt-1.5">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-stone-100">
                      <button
                        type="button"
                        onClick={() => toggleAvailability(item)}
                        className="text-xs font-semibold text-stone-600 hover:text-stone-900"
                      >
                        {item.is_available ? "Disable" : "Enable"}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditItemModal(item)}
                          className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ type: "item", id: item.id, name: item.name })
                          }
                          className="rounded-lg border border-stone-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

      {/* Add/Edit Food Item Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit Dish — ${editingItem.name}` : "Add New Food Item"}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Dish Name *</label>
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Category *</label>
              <select
                required
                value={itemCategoryId}
                onChange={(e) => setItemCategoryId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Description</label>
            <textarea
              rows={2}
              value={itemDesc}
              onChange={(e) => setItemDesc(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Price *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={itemPrice}
                onChange={(e) => setItemPrice(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">GST % Override</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={itemTaxOverride}
                onChange={(e) => setItemTaxOverride(e.target.value)}
                placeholder="Global"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Prep (mins)</label>
              <input
                type="number"
                min="0"
                value={itemPrepTime}
                onChange={(e) => setItemPrepTime(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Dietary</label>
              <select
                value={itemDiet}
                onChange={(e) => setItemDiet(e.target.value as DietaryType)}
                className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-sm"
              >
                <option value="veg">Veg</option>
                <option value="non_veg">Non-Veg</option>
                <option value="vegan">Vegan</option>
                <option value="egg">Egg</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700">
              Food Image (Upload to Supabase Storage or paste URL)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={itemImageUrl}
                onChange={(e) => setItemImageUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100">
                <Upload className="h-3.5 w-3.5" />
                {uploadingImage ? "Uploading..." : "Upload"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageUpload}
                />
              </label>
            </div>
          </div>

          <div className="flex items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={itemAvailable}
                onChange={(e) => setItemAvailable(e.target.checked)}
              />
              Available for ordering
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={itemBestseller}
                onChange={(e) => setItemBestseller(e.target.checked)}
              />
              Mark as Bestseller
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingItem}
              className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {savingItem ? "Saving..." : editingItem ? "Update Dish" : "Create Dish"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Custom Category Manager Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Menu Categories"
        subtitle="Create custom categories or remove unused ones"
      >
        <div className="space-y-4">
          <form onSubmit={handleCreateCategory} className="space-y-2.5 rounded-xl bg-stone-50 p-3.5 border border-stone-200">
            <p className="text-xs font-semibold text-stone-800">Add Custom Category</p>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category name *"
                className="col-span-2 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="number"
                value={catOrder}
                onChange={(e) => setCatOrder(e.target.value)}
                placeholder="Order"
                className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Short description"
                className="flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={savingCat}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                {savingCat ? "Adding..." : "Add"}
              </button>
            </div>
          </form>

          <div className="divide-y divide-stone-100 max-h-64 overflow-y-auto">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <p className="font-semibold text-stone-900">{c.name}</p>
                  <p className="text-stone-500">{c.description || c.slug}</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({ type: "category", id: c.id, name: c.name })
                  }
                  className="text-rose-600 hover:underline font-medium"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={`Delete ${deleteTarget?.name ?? ""}?`}
        description="This action permanently deletes the selected record from Supabase PostgreSQL."
        confirmLabel="Delete"
        loading={deleting}
      />
    </AppShell>
  );
}
