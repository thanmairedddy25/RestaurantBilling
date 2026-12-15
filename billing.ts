import type { DiscountType, OrderType } from "@/types/database";

export interface BillLineInput {
  menu_item_id?: string | null;
  item_name: string;
  category_name?: string;
  quantity: number;
  unit_price: number;
  tax_rate_override?: number | null;
  special_instructions?: string;
}

export interface TaxConfigInput {
  gst_rate: number;
  cgst_rate?: number;
  sgst_rate?: number;
  igst_rate?: number;
  use_igst: boolean;
  tax_inclusive: boolean;
  service_charge_enabled: boolean;
  service_charge_rate: number;
  round_off_enabled: boolean;
}

export const DEFAULT_TAX_CONFIG: TaxConfigInput = {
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

export interface BillCalculationInput {
  items: BillLineInput[];
  discount_type: DiscountType;
  discount_value: number;
  order_type?: OrderType;
  apply_service_charge?: boolean;
  tax: TaxConfigInput;
}

export interface CalculatedLineItem {
  menu_item_id: string | null;
  item_name: string;
  category_name: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  tax_amount: number;
  line_subtotal: number;
  line_total: number;
  special_instructions: string;
}

export interface BillCalculationResult {
  items: CalculatedLineItem[];
  subtotal: number;
  discount_type: DiscountType;
  discount_value: number;
  discount_amount: number;
  taxable_amount: number;
  tax_rate: number;
  tax_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  service_charge_amount: number;
  pre_round_total: number;
  round_off_amount: number;
  total_amount: number;
  tax_inclusive: boolean;
  use_igst: boolean;
}

/** Round to 2 decimal places using standard half-up currency precision */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Pure deterministic billing & GST engine used by BOTH POS frontend and API routes.
 * Guarantees 100% calculation consistency across cart preview, order creation, and invoices.
 */
export function calculateBill(input: BillCalculationInput): BillCalculationResult {
  const safeItems = input.items.filter((i) => i.quantity > 0 && i.unit_price >= 0);

  // 1. Raw item subtotals (before discount)
  const rawLineSubtotals = safeItems.map((item) =>
    roundMoney(item.quantity * item.unit_price)
  );
  const grossSubtotal = roundMoney(
    rawLineSubtotals.reduce((sum, val) => sum + val, 0)
  );

  // 2. Compute discount
  const rawDiscountVal = Math.max(0, Number(input.discount_value || 0));
  let discountAmount = 0;
  if (grossSubtotal > 0) {
    if (input.discount_type === "percentage") {
      const cappedPct = Math.min(100, rawDiscountVal);
      discountAmount = roundMoney((grossSubtotal * cappedPct) / 100);
    } else if (input.discount_type === "fixed") {
      discountAmount = roundMoney(Math.min(grossSubtotal, rawDiscountVal));
    }
  }

  // Discount ratio applied proportionally across line items for accurate item-wise GST
  const netFactor =
    grossSubtotal > 0 ? Math.max(0, (grossSubtotal - discountAmount) / grossSubtotal) : 1;

  // 3. Item-wise tax calculation
  let totalTaxable = 0;
  let totalTax = 0;

  const calculatedItems: CalculatedLineItem[] = safeItems.map((item, idx) => {
    const lineGross = rawLineSubtotals[idx];
    const effectiveRate =
      item.tax_rate_override !== undefined && item.tax_rate_override !== null
        ? Math.max(0, Number(item.tax_rate_override))
        : Math.max(0, Number(input.tax.gst_rate));

    const discountedLineAmount = lineGross * netFactor;

    let lineTaxable = 0;
    let lineTax = 0;
    let lineTotal = 0;

    if (input.tax.tax_inclusive) {
      // Price already includes GST: taxable = amount / (1 + r/100)
      const divisor = 1 + effectiveRate / 100;
      lineTaxable = roundMoney(discountedLineAmount / divisor);
      lineTax = roundMoney(discountedLineAmount - lineTaxable);
      lineTotal = roundMoney(discountedLineAmount);
    } else {
      lineTaxable = roundMoney(discountedLineAmount);
      lineTax = roundMoney((lineTaxable * effectiveRate) / 100);
      lineTotal = roundMoney(lineTaxable + lineTax);
    }

    totalTaxable = roundMoney(totalTaxable + lineTaxable);
    totalTax = roundMoney(totalTax + lineTax);

    return {
      menu_item_id: item.menu_item_id ?? null,
      item_name: item.item_name,
      category_name: item.category_name ?? "",
      quantity: item.quantity,
      unit_price: roundMoney(item.unit_price),
      tax_rate: effectiveRate,
      tax_amount: lineTax,
      line_subtotal: lineGross,
      line_total: lineTotal,
      special_instructions: item.special_instructions ?? "",
    };
  });

  // 4. Split GST into CGST/SGST or IGST cleanly without penny drift
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (input.tax.use_igst) {
    igstAmount = totalTax;
  } else {
    const cgstWeight = Number(input.tax.cgst_rate ?? input.tax.gst_rate / 2);
    const sgstWeight = Number(input.tax.sgst_rate ?? input.tax.gst_rate / 2);
    const weightSum = cgstWeight + sgstWeight;
    if (weightSum > 0) {
      cgstAmount = roundMoney((totalTax * cgstWeight) / weightSum);
      sgstAmount = roundMoney(totalTax - cgstAmount);
    } else {
      cgstAmount = roundMoney(totalTax / 2);
      sgstAmount = roundMoney(totalTax - cgstAmount);
    }
  }

  // 5. Service charge (enabled globally and typically for dine-in unless explicitly overridden)
  const shouldApplyServiceCharge =
    input.tax.service_charge_enabled &&
    (input.apply_service_charge !== undefined
      ? input.apply_service_charge
      : input.order_type !== "takeaway" && input.order_type !== "delivery");

  const serviceChargeAmount = shouldApplyServiceCharge
    ? roundMoney((totalTaxable * Math.max(0, Number(input.tax.service_charge_rate))) / 100)
    : 0;

  // 6. Final payable & optional round-off
  const preRoundTotal = roundMoney(
    totalTaxable + totalTax + serviceChargeAmount
  );

  const totalAmount = input.tax.round_off_enabled
    ? Math.round(preRoundTotal)
    : preRoundTotal;

  const roundOffAmount = roundMoney(totalAmount - preRoundTotal);

  return {
    items: calculatedItems,
    subtotal: grossSubtotal,
    discount_type: discountAmount > 0 ? input.discount_type : "none",
    discount_value: discountAmount > 0 ? rawDiscountVal : 0,
    discount_amount: discountAmount,
    taxable_amount: totalTaxable,
    tax_rate: Number(input.tax.gst_rate),
    tax_amount: totalTax,
    cgst_amount: cgstAmount,
    sgst_amount: sgstAmount,
    igst_amount: igstAmount,
    service_charge_amount: serviceChargeAmount,
    pre_round_total: preRoundTotal,
    round_off_amount: roundOffAmount,
    total_amount: Math.max(0, totalAmount),
    tax_inclusive: input.tax.tax_inclusive,
    use_igst: input.tax.use_igst,
  };
}

/** Compute payment status from invoice total and completed payments/refunds */
export function computeInvoicePaymentStatus(
  totalAmount: number,
  netPaidAmount: number,
  hasRefund: boolean
): "pending" | "partial" | "paid" | "refunded" {
  const paid = roundMoney(netPaidAmount);
  const total = roundMoney(totalAmount);

  if (hasRefund && paid <= 0) {
    return "refunded";
  }
  if (paid <= 0) {
    return "pending";
  }
  if (paid + 0.01 >= total) {
    return "paid";
  }
  return "partial";
}
