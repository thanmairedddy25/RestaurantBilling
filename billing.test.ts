import { describe, expect, it } from "vitest";
import {
  calculateBill,
  computeInvoicePaymentStatus,
  roundMoney,
  type TaxConfigInput,
} from "@/lib/billing";

const STANDARD_TAX: TaxConfigInput = {
  gst_rate: 5,
  cgst_rate: 2.5,
  sgst_rate: 2.5,
  igst_rate: 5,
  use_igst: false,
  tax_inclusive: false,
  service_charge_enabled: true,
  service_charge_rate: 5,
  round_off_enabled: true,
};

describe("Billing & GST Calculation Engine", () => {
  it("computes tax-exclusive CGST + SGST + service charge + round-off for dine-in", () => {
    const result = calculateBill({
      items: [
        { item_name: "Butter Chicken", quantity: 1, unit_price: 460 },
        { item_name: "Garlic Naan", quantity: 2, unit_price: 95 },
      ],
      discount_type: "none",
      discount_value: 0,
      order_type: "dine_in",
      tax: STANDARD_TAX,
    });

    // Subtotal = 460 + 190 = 650
    expect(result.subtotal).toBe(650);
    expect(result.discount_amount).toBe(0);
    expect(result.taxable_amount).toBe(650);
    // 5% GST on 650 = 32.50 -> CGST 16.25, SGST 16.25
    expect(result.tax_amount).toBe(32.5);
    expect(result.cgst_amount).toBe(16.25);
    expect(result.sgst_amount).toBe(16.25);
    expect(result.igst_amount).toBe(0);
    // Service charge 5% on 650 = 32.50
    expect(result.service_charge_amount).toBe(32.5);
    // Pre-round = 650 + 32.50 + 32.50 = 715.00
    expect(result.total_amount).toBe(715);
    expect(result.round_off_amount).toBe(0);
  });

  it("applies percentage discounts proportionally before GST and skips service charge on takeaway", () => {
    const result = calculateBill({
      items: [{ item_name: "Paneer Tikka", quantity: 2, unit_price: 300 }],
      discount_type: "percentage",
      discount_value: 10,
      order_type: "takeaway",
      tax: STANDARD_TAX,
    });

    // Subtotal = 600, 10% discount = 60, taxable = 540
    expect(result.subtotal).toBe(600);
    expect(result.discount_amount).toBe(60);
    expect(result.taxable_amount).toBe(540);
    // 5% GST on 540 = 27.00
    expect(result.tax_amount).toBe(27);
    expect(result.cgst_amount).toBe(13.5);
    expect(result.sgst_amount).toBe(13.5);
    // No service charge for takeaway by default
    expect(result.service_charge_amount).toBe(0);
    expect(result.total_amount).toBe(567);
  });

  it("clamps fixed discounts to subtotal so bill never goes negative", () => {
    const result = calculateBill({
      items: [{ item_name: "Lassi", quantity: 1, unit_price: 180 }],
      discount_type: "fixed",
      discount_value: 500,
      order_type: "takeaway",
      tax: STANDARD_TAX,
    });

    expect(result.subtotal).toBe(180);
    expect(result.discount_amount).toBe(180);
    expect(result.taxable_amount).toBe(0);
    expect(result.tax_amount).toBe(0);
    expect(result.total_amount).toBe(0);
  });

  it("extracts tax accurately in tax-inclusive pricing mode", () => {
    const result = calculateBill({
      items: [{ item_name: "Pizza", quantity: 1, unit_price: 525 }],
      discount_type: "none",
      discount_value: 0,
      order_type: "takeaway",
      tax: {
        ...STANDARD_TAX,
        tax_inclusive: true,
        service_charge_enabled: false,
        round_off_enabled: false,
      },
    });

    // 525 / 1.05 = 500 taxable + 25 tax = 525 total
    expect(result.taxable_amount).toBe(500);
    expect(result.tax_amount).toBe(25);
    expect(result.total_amount).toBe(525);
  });

  it("supports IGST mode and item-wise tax_rate_override", () => {
    const result = calculateBill({
      items: [
        { item_name: "Food Item", quantity: 1, unit_price: 100 }, // uses 5%
        { item_name: "Luxury Beverage", quantity: 1, unit_price: 200, tax_rate_override: 18 },
      ],
      discount_type: "none",
      discount_value: 0,
      order_type: "delivery",
      tax: {
        ...STANDARD_TAX,
        use_igst: true,
        service_charge_enabled: false,
        round_off_enabled: false,
      },
    });

    // Tax = 5 + 36 = 41
    expect(result.tax_amount).toBe(41);
    expect(result.igst_amount).toBe(41);
    expect(result.cgst_amount).toBe(0);
    expect(result.sgst_amount).toBe(0);
    expect(result.total_amount).toBe(341);
  });

  it("calculates round-off accurately when total has fractional currency", () => {
    const result = calculateBill({
      items: [{ item_name: "Starter", quantity: 1, unit_price: 295 }],
      discount_type: "none",
      discount_value: 0,
      order_type: "takeaway",
      tax: {
        ...STANDARD_TAX,
        service_charge_enabled: false,
        round_off_enabled: true,
      },
    });

    // 295 + 5% (14.75) = 309.75 -> rounds to 310 (+0.25)
    expect(result.pre_round_total).toBe(309.75);
    expect(result.total_amount).toBe(310);
    expect(result.round_off_amount).toBe(0.25);
    expect(roundMoney(result.pre_round_total + result.round_off_amount)).toBe(310);
  });
});

describe("Invoice Payment Status Computation", () => {
  it("tracks pending, partial, paid, and refunded states accurately", () => {
    expect(computeInvoicePaymentStatus(1000, 0, false)).toBe("pending");
    expect(computeInvoicePaymentStatus(1000, 400, false)).toBe("partial");
    expect(computeInvoicePaymentStatus(1000, 1000, false)).toBe("paid");
    expect(computeInvoicePaymentStatus(1000, 0, true)).toBe("refunded");
  });
});
