"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SafeImage } from "@/components/ui/SafeImage";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/ToastProvider";
import { Save, Upload, Building2, Percent, RotateCcw } from "lucide-react";

export default function SettingsPage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Restaurant Branding & Numbering
  const [restaurantName, setRestaurantName] = useState("Saffron & Ember Kitchen");
  const [tagline, setTagline] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [gstin, setGstin] = useState("");
  const [currencyCode, setCurrencyCode] = useState("INR");
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [invoicePrefix, setInvoicePrefix] = useState("INV");
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState("1001");
  const [orderPrefix, setOrderPrefix] = useState("ORD");
  const [nextOrderNumber, setNextOrderNumber] = useState("1001");
  const [defaultDiscount, setDefaultDiscount] = useState("0");
  const [openingHours, setOpeningHours] = useState("");
  const [receiptFooter, setReceiptFooter] = useState("");

  // Tax Settings
  const [taxName, setTaxName] = useState("Standard Restaurant GST");
  const [gstRate, setGstRate] = useState("5");
  const [cgstRate, setCgstRate] = useState("2.5");
  const [sgstRate, setSgstRate] = useState("2.5");
  const [igstRate, setIgstRate] = useState("5");
  const [useIgst, setUseIgst] = useState(false);
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [serviceChargeEnabled, setServiceChargeEnabled] = useState(true);
  const [serviceChargeRate, setServiceChargeRate] = useState("5");
  const [roundOffEnabled, setRoundOffEnabled] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch("/api/settings");
        const data = await res.json();
        if (data.restaurant) {
          const r = data.restaurant;
          setRestaurantName(r.restaurant_name ?? "");
          setTagline(r.tagline ?? "");
          setLogoUrl(r.logo_url ?? "");
          setAddress(r.address ?? "");
          setPhone(r.phone ?? "");
          setEmail(r.email ?? "");
          setWebsite(r.website ?? "");
          setGstin(r.gstin ?? "");
          setCurrencyCode(r.currency_code ?? "INR");
          setCurrencySymbol(r.currency_symbol ?? "₹");
          setInvoicePrefix(r.invoice_prefix ?? "INV");
          setNextInvoiceNumber(String(r.next_invoice_number ?? 1001));
          setOrderPrefix(r.order_prefix ?? "ORD");
          setNextOrderNumber(String(r.next_order_number ?? 1001));
          setDefaultDiscount(String(r.default_discount_percent ?? 0));
          setOpeningHours(r.opening_hours ?? "");
          setReceiptFooter(r.receipt_footer ?? "");
        }
        if (data.tax) {
          const t = data.tax;
          setTaxName(t.name ?? "Standard Restaurant GST");
          setGstRate(String(t.gst_rate ?? 5));
          setCgstRate(String(t.cgst_rate ?? 2.5));
          setSgstRate(String(t.sgst_rate ?? 2.5));
          setIgstRate(String(t.igst_rate ?? 5));
          setUseIgst(Boolean(t.use_igst));
          setTaxInclusive(Boolean(t.tax_inclusive));
          setServiceChargeEnabled(Boolean(t.service_charge_enabled));
          setServiceChargeRate(String(t.service_charge_rate ?? 5));
          setRoundOffEnabled(Boolean(t.round_off_enabled));
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("bucket", "restaurant-assets");
    const res = await fetch("/api/menu/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      toast.error("Upload failed", data.error);
      return;
    }
    setLogoUrl(data.url);
    toast.success("Logo uploaded");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant: {
            restaurant_name: restaurantName,
            tagline,
            logo_url: logoUrl,
            address,
            phone,
            email,
            website,
            gstin,
            currency_code: currencyCode,
            currency_symbol: currencySymbol,
            invoice_prefix: invoicePrefix,
            next_invoice_number: Number(nextInvoiceNumber),
            order_prefix: orderPrefix,
            next_order_number: Number(nextOrderNumber),
            default_discount_percent: Number(defaultDiscount),
            opening_hours: openingHours,
            receipt_footer: receiptFooter,
          },
          tax: {
            name: taxName,
            gst_rate: Number(gstRate),
            cgst_rate: Number(cgstRate),
            sgst_rate: Number(sgstRate),
            igst_rate: Number(igstRate),
            use_igst: useIgst,
            tax_inclusive: taxInclusive,
            service_charge_enabled: serviceChargeEnabled,
            service_charge_rate: Number(serviceChargeRate),
            round_off_enabled: roundOffEnabled,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Save failed", data.error);
        return;
      }
      toast.success("Settings saved", "POS, GST, and invoice defaults updated.");
    } finally {
      setSaving(false);
    }
  }

  async function handleResetDemo() {
    setResetting(true);
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Reset failed", data.error);
        return;
      }
      toast.success("Demo Data Reset", "Restaurant database restored to default sample data.");
      setResetOpen(false);
      window.location.reload();
    } finally {
      setResetting(false);
    }
  }

  return (
    <AppShell
      title="Restaurant & Tax Settings"
      subtitle="Configure your single-restaurant profile, GSTIN, CGST/SGST/IGST mode, and demo data"
    >
      {loading ? (
        <div className="h-72 rounded-2xl border border-stone-200 bg-white animate-pulse" />
      ) : (
        <form onSubmit={handleSave} className="max-w-5xl space-y-6">
          {/* Restaurant Profile */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
              <Building2 className="h-5 w-5 text-amber-600" />
              <h2 className="text-base font-bold text-stone-900">Restaurant Profile & Branding</h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">
                  Restaurant Name *
                </label>
                <input
                  type="text"
                  required
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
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
                <label className="block text-xs font-semibold text-stone-700">Billing Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Address *</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">
                  Logo URL or Upload
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-xs"
                  />
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-700">
                    <Upload className="h-3.5 w-3.5" />
                    Upload
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                  </label>
                </div>
              </div>
              {logoUrl && (
                <div className="flex items-center gap-3">
                  <SafeImage
                    src={logoUrl}
                    alt="Restaurant Logo"
                    className="h-12 w-12 rounded-xl object-cover border border-stone-200"
                  />
                  <span className="text-xs text-stone-500">Logo preview on invoices</span>
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Opening Hours</label>
                <input
                  type="text"
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Receipt Footer</label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Currency, Numbering & GST Configuration */}
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
              <Percent className="h-5 w-5 text-emerald-600" />
              <h2 className="text-base font-bold text-stone-900">
                GST, Pricing, Service Charge & Numbering
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Currency Code</label>
                <input
                  type="text"
                  value={currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Currency Symbol</label>
                <input
                  type="text"
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Invoice Prefix</label>
                <input
                  type="text"
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Next Invoice #</label>
                <input
                  type="number"
                  min={1}
                  value={nextInvoiceNumber}
                  onChange={(e) => setNextInvoiceNumber(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Order Prefix</label>
                <input
                  type="text"
                  value={orderPrefix}
                  onChange={(e) => setOrderPrefix(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Next Order #</label>
                <input
                  type="number"
                  min={1}
                  value={nextOrderNumber}
                  onChange={(e) => setNextOrderNumber(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Default Discount %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={defaultDiscount}
                  onChange={(e) => setDefaultDiscount(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Service Charge %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={serviceChargeRate}
                  onChange={(e) => setServiceChargeRate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">Total GST %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={gstRate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setGstRate(v);
                    const half = (Number(v || 0) / 2).toFixed(2);
                    setCgstRate(half);
                    setSgstRate(half);
                    setIgstRate(v);
                  }}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">CGST %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={cgstRate}
                  onChange={(e) => setCgstRate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">SGST %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={sgstRate}
                  onChange={(e) => setSgstRate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-stone-700">IGST %</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={igstRate}
                  onChange={(e) => setIgstRate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-2 text-xs font-semibold text-stone-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={taxInclusive}
                  onChange={(e) => setTaxInclusive(e.target.checked)}
                />
                Tax-Inclusive Menu Pricing
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useIgst}
                  onChange={(e) => setUseIgst(e.target.checked)}
                />
                Use IGST (instead of CGST + SGST)
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceChargeEnabled}
                  onChange={(e) => setServiceChargeEnabled(e.target.checked)}
                />
                Enable Service Charge (Dine-In)
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roundOffEnabled}
                  onChange={(e) => setRoundOffEnabled(e.target.checked)}
                />
                Auto Round-Off Final Bill
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-5">
            <div>
              <h3 className="text-sm font-bold text-rose-950">Reset Demo Data</h3>
              <p className="text-xs text-rose-800 mt-0.5">
                Restore default menu items, tables, inventory, customers, sample orders, and settings.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Demo Data
            </button>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 shadow-xs disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? "Saving Settings..." : "Save Configuration"}
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={handleResetDemo}
        title="Reset All Demo Data?"
        description="This will clear all current orders, invoices, payments, and custom edits, and restore the original Saffron & Ember Kitchen sample dataset."
        confirmLabel="Yes, Reset Demo Data"
        loading={resetting}
      />
    </AppShell>
  );
}
