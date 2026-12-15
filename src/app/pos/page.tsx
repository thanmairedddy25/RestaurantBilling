"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Utensils,
  ShoppingBag,
  Truck,
  Sparkles,
  Clock,
  Receipt,
  CreditCard,
  CheckCircle2,
  Printer,
  Download,
  UserPlus,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { SafeImage } from "@/components/ui/SafeImage";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import {
  calculateBill,
  DEFAULT_TAX_CONFIG,
  type BillLineInput,
  type TaxConfigInput,
} from "@/lib/billing";
import { formatCurrency } from "@/lib/format";
import { downloadInvoicePdf } from "@/lib/pdf";
import type {
  Customer,
  DiscountType,
  Invoice,
  MenuCategory,
  MenuItem,
  OrderType,
  PaymentMethod,
  RestaurantTable,
} from "@/types/database";

interface CartLine extends BillLineInput {
  key: string;
}

function DietaryDot({ type }: { type: MenuItem["dietary_type"] }) {
  const isVeg = type === "veg" || type === "vegan";
  return (
    <span
      title={type.replace("_", "-")}
      className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border ${
        isVeg ? "border-emerald-600" : "border-rose-600"
      }`}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          isVeg ? "bg-emerald-600" : "bg-rose-600"
        }`}
      />
    </span>
  );
}

function PosTerminalInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();

  const editOrderId = searchParams.get("orderId");
  const initialTableId = searchParams.get("tableId");

  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [taxConfig, setTaxConfig] = useState<TaxConfigInput>(DEFAULT_TAX_CONFIG);

  // Filters
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [dietFilter, setDietFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"name" | "price_asc" | "price_desc">("name");

  // Order & Cart state
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [tableId, setTableId] = useState<string>(initialTableId ?? "");
  const [guestCount, setGuestCount] = useState<number>(2);
  const [customerId, setCustomerId] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("none");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [applyServiceCharge, setApplyServiceCharge] = useState<boolean>(true);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Post-bill Payment Modal
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentRows, setPaymentRows] = useState<
    Array<{ payment_method: PaymentMethod; amount: string; reference_number: string }>
  >([{ payment_method: "upi", amount: "", reference_number: "" }]);
  const [recordingPayment, setRecordingPayment] = useState(false);

  const loadPosData = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, itemRes, tblRes, custRes, setRes] = await Promise.all([
        fetch("/api/menu/categories"),
        fetch("/api/menu/items?available_only=true"),
        fetch("/api/tables"),
        fetch("/api/customers"),
        fetch("/api/settings"),
      ]);

      const [catData, itemData, tblData, custData, setData] = await Promise.all([
        catRes.json(),
        itemRes.json(),
        tblRes.json(),
        custRes.json(),
        setRes.json(),
      ]);

      setCategories((catData.categories ?? []).filter((c: MenuCategory) => c.is_active));
      const loadedItems: MenuItem[] = itemData.items ?? [];
      setMenuItems(loadedItems);
      setTables(tblData.tables ?? []);
      setCustomers(custData.customers ?? []);

      if (setData.restaurant?.currency_symbol) {
        setCurrencySymbol(setData.restaurant.currency_symbol);
      }
      if (setData.restaurant?.default_discount_percent > 0 && !editOrderId) {
        setDiscountType("percentage");
        setDiscountValue(Number(setData.restaurant.default_discount_percent));
      }
      if (setData.tax) {
        setTaxConfig({
          gst_rate: Number(setData.tax.gst_rate),
          cgst_rate: Number(setData.tax.cgst_rate),
          sgst_rate: Number(setData.tax.sgst_rate),
          igst_rate: Number(setData.tax.igst_rate),
          use_igst: Boolean(setData.tax.use_igst),
          tax_inclusive: Boolean(setData.tax.tax_inclusive),
          service_charge_enabled: Boolean(setData.tax.service_charge_enabled),
          service_charge_rate: Number(setData.tax.service_charge_rate),
          round_off_enabled: Boolean(setData.tax.round_off_enabled),
        });
      }

      if (editOrderId) {
        const ordRes = await fetch(`/api/orders/${editOrderId}`);
        if (ordRes.ok) {
          const { order } = await ordRes.json();
          if (order) {
            setOrderType(order.order_type);
            setTableId(order.table_id ?? "");
            setGuestCount(order.guest_count ?? 2);
            setCustomerId(order.customer_id ?? "");
            setCustomerName(order.customer_name ?? "");
            setCustomerPhone(order.customer_phone ?? "");
            setDeliveryAddress(order.delivery_address ?? "");
            setOrderNotes(order.special_instructions ?? "");
            setDiscountType(order.discount_type ?? "none");
            setDiscountValue(Number(order.discount_value ?? 0));
            setApplyServiceCharge(Number(order.service_charge_amount ?? 0) > 0);
            setCart(
              (order.order_items ?? []).map(
                (oi: {
                  id: string;
                  menu_item_id: string | null;
                  item_name: string;
                  category_name: string;
                  quantity: number;
                  unit_price: number;
                  tax_rate: number;
                  special_instructions: string;
                }) => ({
                  key: oi.menu_item_id ?? oi.id,
                  menu_item_id: oi.menu_item_id,
                  item_name: oi.item_name,
                  category_name: oi.category_name,
                  quantity: oi.quantity,
                  unit_price: Number(oi.unit_price),
                  tax_rate_override: Number(oi.tax_rate),
                  special_instructions: oi.special_instructions ?? "",
                })
              )
            );
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [editOrderId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPosData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadPosData]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = menuItems.filter((item) => {
      if (selectedCategory !== "all" && item.category_id !== selectedCategory) return false;
      if (dietFilter !== "all" && item.dietary_type !== dietFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !(item.description || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === "price_asc") {
      return [...list].sort((a, b) => Number(a.price) - Number(b.price));
    }
    if (sortBy === "price_desc") {
      return [...list].sort((a, b) => Number(b.price) - Number(a.price));
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [menuItems, selectedCategory, dietFilter, search, sortBy]);

  const bill = useMemo(
    () =>
      calculateBill({
        items: cart,
        discount_type: discountType,
        discount_value: discountValue,
        order_type: orderType,
        apply_service_charge: applyServiceCharge,
        tax: taxConfig,
      }),
    [cart, discountType, discountValue, orderType, applyServiceCharge, taxConfig]
  );

  function addToCart(item: MenuItem) {
    setCart((prev) => {
      const existing = prev.find((l) => l.menu_item_id === item.id);
      if (existing) {
        return prev.map((l) =>
          l.menu_item_id === item.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [
        ...prev,
        {
          key: item.id,
          menu_item_id: item.id,
          item_name: item.name,
          category_name: item.category?.name ?? "",
          quantity: 1,
          unit_price: Number(item.price),
          tax_rate_override: item.tax_rate_override,
          special_instructions: "",
        },
      ];
    });
  }

  function updateQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  }

  function updateLineNote(key: string, note: string) {
    setCart((prev) =>
      prev.map((l) => (l.key === key ? { ...l, special_instructions: note } : l))
    );
  }

  function handleSelectCustomer(id: string) {
    setCustomerId(id);
    const cust = customers.find((c) => c.id === id);
    if (cust) {
      setCustomerName(cust.name);
      setCustomerPhone(cust.phone);
      if (cust.address && !deliveryAddress) setDeliveryAddress(cust.address);
    }
  }

  function resetPosForm() {
    setCart([]);
    setCustomerId("");
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
    setOrderNotes("");
    setDiscountType("none");
    setDiscountValue(0);
    if (editOrderId) {
      router.replace("/pos");
    }
  }

  async function submitOrder(generateInvoice: boolean, targetStatus: "pending" | "confirmed") {
    if (cart.length === 0) {
      toast.error("Empty Cart", "Add at least one menu item to create an order.");
      return;
    }
    if (orderType === "dine_in" && !tableId) {
      toast.error("Table Required", "Please select a table for dine-in service.");
      return;
    }
    if (orderType === "takeaway" && (!customerName.trim() || !customerPhone.trim())) {
      toast.error("Customer Info Required", "Enter customer name and phone for takeaway.");
      return;
    }
    if (
      orderType === "delivery" &&
      (!customerName.trim() || !customerPhone.trim() || !deliveryAddress.trim())
    ) {
      toast.error(
        "Delivery Details Required",
        "Enter customer name, contact phone, and delivery address."
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        order_type: orderType,
        status: targetStatus,
        table_id: orderType === "dine_in" ? tableId : null,
        guest_count: orderType === "dine_in" ? guestCount : null,
        customer_id: customerId || null,
        customer_name: customerName,
        customer_phone: customerPhone,
        delivery_address: deliveryAddress,
        special_instructions: orderNotes,
        discount_type: discountType,
        discount_value: discountValue,
        apply_service_charge: applyServiceCharge,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id ?? null,
          item_name: c.item_name,
          quantity: c.quantity,
          special_instructions: c.special_instructions ?? "",
        })),
        generate_invoice: generateInvoice,
      };

      let res: Response;
      if (editOrderId) {
        res = await fetch(`/api/orders/${editOrderId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            status: generateInvoice ? "confirmed" : undefined,
          }),
        });
      } else {
        res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        toast.error("Order failed", data.error);
        return;
      }

      let invoice: Invoice | null = data.invoice ?? null;
      if (generateInvoice && !invoice && data.order?.id) {
        const invRes = await fetch("/api/invoices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ order_id: data.order.id }),
        });
        const invData = await invRes.json();
        if (invRes.ok) invoice = invData.invoice;
      }

      toast.success(
        editOrderId ? "Order Updated" : "Order Created",
        `Order ${data.order.order_number} saved successfully.`
      );

      if (invoice) {
        setActiveInvoice(invoice);
        setPaymentRows([
          {
            payment_method: "upi",
            amount: String(
              Math.max(0, Number(invoice.total_amount) - Number(invoice.amount_paid))
            ),
            reference_number: "",
          },
        ]);
        setPaymentModalOpen(true);
      }

      resetPosForm();
      loadPosData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeInvoice) return;

    const validPayments = paymentRows
      .map((r) => ({
        payment_method: r.payment_method,
        amount: Number(r.amount),
        transaction_type: "payment" as const,
        reference_number: r.reference_number,
        notes: "POS Counter Checkout",
      }))
      .filter((r) => r.amount > 0);

    if (validPayments.length === 0) {
      toast.error("Invalid Amount", "Enter a payment amount greater than zero.");
      return;
    }

    setRecordingPayment(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_id: activeInvoice.id,
          payments: validPayments,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Payment failed", data.error);
        return;
      }
      setActiveInvoice(data.invoice);
      toast.success(
        "Payment Recorded",
        `Invoice ${data.invoice.invoice_number} is now ${data.invoice.payment_status.toUpperCase()}.`
      );
      loadPosData();
    } finally {
      setRecordingPayment(false);
    }
  }

  const cartQtyByMenuId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cart) {
      if (c.menu_item_id) map.set(c.menu_item_id, c.quantity);
    }
    return map;
  }, [cart]);

  return (
    <AppShell
      title={editOrderId ? "POS Terminal — Editing Pending Order" : "POS Terminal & Billing"}
      subtitle="Select dishes, customize order type, apply GST & discounts, and collect payments"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Menu Catalog */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search dishes, curries, beverages..."
                  className="w-full rounded-xl border border-stone-300 pl-10 pr-3.5 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
              <select
                value={dietFilter}
                onChange={(e) => setDietFilter(e.target.value)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700"
              >
                <option value="all">All Dietary</option>
                <option value="veg">Veg</option>
                <option value="non_veg">Non-Veg</option>
                <option value="vegan">Vegan</option>
                <option value="egg">Egg</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "name" | "price_asc" | "price_desc")}
                className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700"
              >
                <option value="name">Sort: A–Z</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  selectedCategory === "all"
                    ? "bg-slate-900 text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                All Items ({menuItems.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedCategory === cat.id
                      ? "bg-amber-600 text-white"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Menu Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-56 rounded-2xl border border-stone-200 bg-white animate-pulse"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
              No available dishes match your current filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredItems.map((item) => {
                const qtyInCart = cartQtyByMenuId.get(item.id) ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addToCart(item)}
                    className={`group text-left rounded-2xl border bg-white overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col ${
                      qtyInCart > 0
                        ? "border-amber-500 ring-2 ring-amber-500/20"
                        : "border-stone-200 hover:border-amber-300"
                    }`}
                  >
                    <div className="relative h-32 w-full bg-stone-100 overflow-hidden">
                      <SafeImage
                        src={item.image_url}
                        alt={item.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {item.is_bestseller && (
                        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow-xs">
                          <Sparkles className="h-3 w-3" />
                          Bestseller
                        </span>
                      )}
                      {qtyInCart > 0 && (
                        <span className="absolute top-2.5 right-2.5 inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-slate-950 px-2 text-xs font-bold text-white shadow-md">
                          {qtyInCart}
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2 w-full">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-stone-900 leading-snug">
                            {item.name}
                          </h3>
                          <DietaryDot type={item.dietary_type} />
                        </div>
                        <p className="text-xs text-stone-500 line-clamp-2 mt-1">
                          {item.description || item.category?.name}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-stone-100">
                        <span className="font-mono text-sm font-bold text-stone-900">
                          {formatCurrency(Number(item.price), currencySymbol)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                          <Clock className="h-3 w-3" />
                          {item.prep_time_minutes}m
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Active Order & Billing Cart */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-2xl border border-stone-200 bg-white shadow-sm lg:sticky lg:top-20 overflow-hidden flex flex-col">
          {/* Order Type Selector */}
          <div className="p-4 border-b border-stone-200 bg-stone-50/70 space-y-3">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-stone-200/70 p-1">
              {(
                [
                  { id: "dine_in", label: "Dine-In", icon: Utensils },
                  { id: "takeaway", label: "Takeaway", icon: ShoppingBag },
                  { id: "delivery", label: "Delivery", icon: Truck },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = orderType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setOrderType(tab.id);
                      setApplyServiceCharge(tab.id === "dine_in" && taxConfig.service_charge_enabled);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                      active
                        ? "bg-white text-stone-900 shadow-xs"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {orderType === "dine_in" && (
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Table *
                  </label>
                  <select
                    value={tableId}
                    onChange={(e) => setTableId(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium"
                  >
                    <option value="">Select Table...</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.table_number} ({t.section} • {t.capacity}p • {t.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Guests
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={guestCount}
                    onChange={(e) => setGuestCount(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {/* Quick Customer Lookup */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <UserPlus className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                <select
                  value={customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-700"
                >
                  <option value="">Quick-pick existing customer (optional)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.phone} ({c.loyalty_points} pts)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={orderType === "dine_in" ? "Guest name (optional)" : "Customer name *"}
                  className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={orderType === "dine_in" ? "Phone (optional)" : "Phone number *"}
                  className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>

              {orderType === "delivery" && (
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Full delivery address *"
                  className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                />
              )}
            </div>
          </div>

          {/* Cart Items */}
          <div className="p-4 max-h-72 overflow-y-auto divide-y divide-stone-100">
            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-400">
                Click any dish on the left to add it to this order.
              </div>
            ) : (
              cart.map((line, idx) => {
                const calcLine = bill.items[idx];
                return (
                  <div key={line.key} className="py-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-stone-900 truncate">
                          {line.item_name}
                        </p>
                        <p className="text-[11px] font-mono text-stone-500">
                          {formatCurrency(line.unit_price, currencySymbol)} × {line.quantity} ={" "}
                          <span className="font-semibold text-stone-800">
                            {formatCurrency(calcLine?.line_subtotal ?? 0, currencySymbol)}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateQty(line.key, -1)}
                          className="rounded-lg border border-stone-300 p-1 text-stone-600 hover:bg-stone-100"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono font-bold">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(line.key, 1)}
                          className="rounded-lg border border-stone-300 p-1 text-stone-600 hover:bg-stone-100"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateQty(line.key, -line.quantity)}
                          className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 ml-1"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={line.special_instructions ?? ""}
                      onChange={(e) => updateLineNote(line.key, e.target.value)}
                      placeholder="Kitchen note (e.g. less spicy, no onion)"
                      className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 text-[11px] text-stone-700 focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                );
              })
            )}
          </div>

          {/* Discounts, Tax & Summary */}
          <div className="p-4 border-t border-stone-200 bg-stone-50/70 space-y-3">
            <input
              type="text"
              value={orderNotes}
              onChange={(e) => setOrderNotes(e.target.value)}
              placeholder="Order-wide kitchen/delivery instructions..."
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
            />

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-stone-500 mb-1">
                  Discount
                </label>
                <div className="flex gap-1">
                  <select
                    value={discountType}
                    onChange={(e) => {
                      const next = e.target.value as DiscountType;
                      setDiscountType(next);
                      if (next === "none") setDiscountValue(0);
                    }}
                    className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="none">None</option>
                    <option value="percentage">%</option>
                    <option value="fixed">{currencySymbol}</option>
                  </select>
                  {discountType !== "none" && (
                    <input
                      type="number"
                      min={0}
                      max={discountType === "percentage" ? 100 : undefined}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value)))}
                      className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-mono"
                    />
                  )}
                </div>
              </div>

              <div className="flex items-end justify-end">
                {taxConfig.service_charge_enabled && (
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 cursor-pointer pb-1">
                    <input
                      type="checkbox"
                      checked={applyServiceCharge}
                      onChange={(e) => setApplyServiceCharge(e.target.checked)}
                      className="rounded border-stone-300 text-amber-600"
                    />
                    Service Chg ({taxConfig.service_charge_rate}%)
                  </label>
                )}
              </div>
            </div>

            {/* Bill Breakdown */}
            <div className="rounded-xl border border-stone-200 bg-white p-3 space-y-1.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(bill.subtotal, currencySymbol)}</span>
              </div>
              {bill.discount_amount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono">
                    - {formatCurrency(bill.discount_amount, currencySymbol)}
                  </span>
                </div>
              )}
              {bill.use_igst ? (
                <div className="flex justify-between text-stone-600">
                  <span>
                    IGST ({taxConfig.gst_rate}%{bill.tax_inclusive ? " incl." : ""})
                  </span>
                  <span className="font-mono">{formatCurrency(bill.igst_amount, currencySymbol)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-stone-600">
                    <span>
                      CGST ({(taxConfig.gst_rate / 2).toFixed(2)}%
                      {bill.tax_inclusive ? " incl." : ""})
                    </span>
                    <span className="font-mono">{formatCurrency(bill.cgst_amount, currencySymbol)}</span>
                  </div>
                  <div className="flex justify-between text-stone-600">
                    <span>
                      SGST ({(taxConfig.gst_rate / 2).toFixed(2)}%
                      {bill.tax_inclusive ? " incl." : ""})
                    </span>
                    <span className="font-mono">{formatCurrency(bill.sgst_amount, currencySymbol)}</span>
                  </div>
                </>
              )}
              {bill.service_charge_amount > 0 && (
                <div className="flex justify-between text-stone-600">
                  <span>Service Charge</span>
                  <span className="font-mono">
                    {formatCurrency(bill.service_charge_amount, currencySymbol)}
                  </span>
                </div>
              )}
              {bill.round_off_amount !== 0 && (
                <div className="flex justify-between text-stone-500">
                  <span>Round Off</span>
                  <span className="font-mono">
                    {formatCurrency(bill.round_off_amount, currencySymbol)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-stone-200 text-sm font-bold text-stone-900">
                <span>Total Payable</span>
                <span className="font-mono text-base">
                  {formatCurrency(bill.total_amount, currencySymbol)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={() => submitOrder(false, "pending")}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white py-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50"
              >
                <Receipt className="h-4 w-4" />
                {editOrderId ? "Save Draft Edit" : "Send to Kitchen"}
              </button>
              <button
                type="button"
                disabled={submitting || cart.length === 0}
                onClick={() => submitOrder(true, "confirmed")}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2.5 text-xs font-semibold text-white hover:bg-amber-700 shadow-xs disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                Bill & Pay
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Checkout & Split Payment Modal */}
      <Modal
        open={paymentModalOpen && Boolean(activeInvoice)}
        onClose={() => setPaymentModalOpen(false)}
        title={`Checkout — ${activeInvoice?.invoice_number ?? ""}`}
        subtitle={`Order ${activeInvoice?.order_number ?? ""} • Total ${formatCurrency(
          Number(activeInvoice?.total_amount ?? 0),
          currencySymbol
        )}`}
        maxWidthClass="max-w-lg"
      >
        {activeInvoice && (
          <div className="space-y-4">
            <div className="rounded-xl bg-stone-50 border border-stone-200 p-3.5 flex items-center justify-between text-xs">
              <div>
                <p className="text-stone-500">Payment Status</p>
                <p className="font-bold text-stone-900 uppercase mt-0.5">
                  {activeInvoice.payment_status}
                </p>
              </div>
              <div className="text-right">
                <p className="text-stone-500">Balance Due</p>
                <p className="font-mono text-base font-bold text-amber-700">
                  {formatCurrency(
                    Math.max(
                      0,
                      Number(activeInvoice.total_amount) - Number(activeInvoice.amount_paid)
                    ),
                    currencySymbol
                  )}
                </p>
              </div>
            </div>

            {activeInvoice.payment_status !== "paid" ? (
              <form onSubmit={handleRecordPayment} className="space-y-3">
                <p className="text-xs font-semibold text-stone-700">
                  Demo Payment Recorder (Supports Split / Partial Payments)
                </p>
                {paymentRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center rounded-xl border border-stone-200 p-2.5"
                  >
                    <select
                      value={row.payment_method}
                      onChange={(e) => {
                        const val = e.target.value as PaymentMethod;
                        setPaymentRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, payment_method: val } : r))
                        );
                      }}
                      className="col-span-4 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs font-medium"
                    >
                      <option value="upi">UPI</option>
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="online">Online</option>
                      <option value="other">Other</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={row.amount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPaymentRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, amount: val } : r))
                        );
                      }}
                      placeholder="Amount"
                      className="col-span-3 rounded-lg border border-stone-300 px-2 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={row.reference_number}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPaymentRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, reference_number: val } : r))
                        );
                      }}
                      placeholder="Txn Ref #"
                      className="col-span-4 rounded-lg border border-stone-300 px-2 py-1.5 text-xs"
                    />
                    {paymentRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPaymentRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 text-rose-600 hover:bg-rose-50 rounded-lg p-1"
                        aria-label="Remove split row"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentRows((prev) => [
                        ...prev,
                        { payment_method: "cash", amount: "", reference_number: "" },
                      ])
                    }
                    className="text-xs font-semibold text-amber-700 hover:underline"
                  >
                    + Add Split Payment Method
                  </button>
                  <button
                    type="submit"
                    disabled={recordingPayment}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {recordingPayment ? "Recording..." : "Record Payment"}
                  </button>
                </div>
              </form>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-emerald-900">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <div className="text-xs">
                  <p className="font-bold">Invoice Paid in Full</p>
                  <p>Order marked completed and recipe ingredients deducted automatically.</p>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-stone-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadInvoicePdf(activeInvoice)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => router.push(`/invoices?highlight=${activeInvoice.id}`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                >
                  <Printer className="h-3.5 w-3.5" />
                  View & Print
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}

export default function PosPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-stone-500">Loading POS terminal...</div>}>
      <PosTerminalInner />
    </Suspense>
  );
}
