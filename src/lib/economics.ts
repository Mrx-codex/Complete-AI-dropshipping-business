import type {
  FulfillmentEvaluation,
  Order,
  ProfitBreakdown,
  Supplier,
  WorkspaceSettings,
} from '../types/domain.ts';

export const DEFAULT_SETTINGS_VALUES: Omit<WorkspaceSettings, 'ownerId' | 'updatedAt'> = {
  maxSupplierOrderCostUsd: 75,
  maxDailySpendingUsd: 150,
  maxWeeklySpendingUsd: 500,
  minExpectedProfitUsd: 8,
  minProfitMarginPct: 20,
  maxRefundExposureUsd: 200,
  requireHumanApproval: true,
  demoModeEnabled: true,
  automationsPaused: false,
  defaultDisplayCurrency: 'USD',
  eurPerUsd: 0.92,
  storeName: 'Atlas Goods',
};

export function roundMoney(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function formatMoney(amount: number, currency: 'USD' | 'EUR' = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function calculateProfit(input: {
  sellingPriceUsd: number;
  supplierCostUsd: number;
  shippingCostUsd: number;
  paymentFeePct?: number;
  paymentFeeFixedUsd?: number;
  refundReservePct?: number;
  taxPct?: number;
  operatingCostUsd?: number;
}): ProfitBreakdown {
  const revenueUsd = Math.max(0, input.sellingPriceUsd || 0);
  const supplierCostUsd = Math.max(0, input.supplierCostUsd || 0);
  const shippingCostUsd = Math.max(0, input.shippingCostUsd || 0);
  const paymentFeePct = Math.max(0, input.paymentFeePct ?? 3.5);
  const paymentFeeFixedUsd = Math.max(0, input.paymentFeeFixedUsd ?? 0.35);
  const refundReservePct = Math.max(0, input.refundReservePct ?? 4);
  const taxPct = Math.max(0, input.taxPct ?? 0);
  const operatingCostUsd = Math.max(0, input.operatingCostUsd || 0);

  const paymentFeesUsd = roundMoney((revenueUsd * paymentFeePct) / 100 + (revenueUsd > 0 ? paymentFeeFixedUsd : 0));
  const refundReserveUsd = roundMoney((revenueUsd * refundReservePct) / 100);
  const taxUsd = roundMoney((revenueUsd * taxPct) / 100);

  const totalCost = supplierCostUsd + shippingCostUsd + paymentFeesUsd + refundReserveUsd + taxUsd + operatingCostUsd;
  const netProfitUsd = roundMoney(revenueUsd - totalCost);
  const profitMarginPct = revenueUsd > 0 ? roundMoney((netProfitUsd / revenueUsd) * 100) : 0;
  const directCost = supplierCostUsd + shippingCostUsd;
  const roiPct = directCost > 0 ? roundMoney((netProfitUsd / directCost) * 100) : 0;
  const breakevenRoas = netProfitUsd > 0 && revenueUsd > 0 ? roundMoney(revenueUsd / netProfitUsd) : null;

  return {
    revenueUsd: roundMoney(revenueUsd),
    supplierCostUsd: roundMoney(supplierCostUsd),
    shippingCostUsd: roundMoney(shippingCostUsd),
    paymentFeesUsd,
    refundReserveUsd,
    taxUsd,
    operatingCostUsd: roundMoney(operatingCostUsd),
    netProfitUsd,
    profitMarginPct,
    roiPct,
    breakevenRoas,
  };
}

export const SUPPORTED_DESTINATIONS = new Set([
  'US', 'USA', 'United States',
  'FR', 'France', 'DE', 'Germany', 'ES', 'Spain', 'IT', 'Italy',
  'NL', 'Netherlands', 'BE', 'Belgium', 'PT', 'Portugal', 'AT', 'Austria',
  'SE', 'Sweden', 'DK', 'Denmark', 'FI', 'Finland', 'IE', 'Ireland',
  'PL', 'Poland', 'GB', 'UK', 'United Kingdom', 'CA', 'Canada', 'CH', 'Switzerland',
]);

export function evaluateFulfillmentGate(input: {
  order: Order;
  supplier: Supplier | undefined;
  settings: WorkspaceSettings;
  hasProductMapping: boolean;
  confirmedStock: boolean;
  confirmedShipping: boolean;
  dailySpendUsd: number;
  weeklySpendUsd: number;
}): FulfillmentEvaluation {
  const { order, supplier, settings, hasProductMapping, confirmedStock, confirmedShipping, dailySpendUsd, weeklySpendUsd } = input;
  const orderCost = roundMoney(order.supplierCostUsd + order.shippingCostUsd);
  const marginPct = order.totalRevenueUsd > 0
    ? roundMoney((order.expectedProfitUsd / order.totalRevenueUsd) * 100)
    : 0;

  const destinationSupported = SUPPORTED_DESTINATIONS.has(order.destinationCountry.trim());
  const supplierAllowed = Boolean(supplier && supplier.allowed);
  const balanceSufficient = Boolean(supplier && supplier.balanceUsd >= orderCost);
  const profitOk =
    order.expectedProfitUsd >= settings.minExpectedProfitUsd &&
    marginPct >= settings.minProfitMarginPct;
  const spendingLimitsOk =
    orderCost <= settings.maxSupplierOrderCostUsd &&
    dailySpendUsd + orderCost <= settings.maxDailySpendingUsd &&
    weeklySpendUsd + orderCost <= settings.maxWeeklySpendingUsd;

  const checks = [
    {
      id: 'payment',
      label: 'Verified customer payment',
      passed: order.paymentStatus === 'verified_paid',
      detail: order.paymentStatus === 'verified_paid'
        ? 'Server-verified payment confirmed.'
        : `Current payment state is "${order.paymentStatus.replaceAll('_', ' ')}". Browser redirects are never trusted.`,
    },
    {
      id: 'mapping',
      label: 'Verified supplier product mapping',
      passed: hasProductMapping,
      detail: hasProductMapping
        ? 'Linked to a catalog SKU and supplier record.'
        : 'Missing verified supplier product ID / variant mapping.',
    },
    {
      id: 'stock',
      label: 'Confirmed supplier stock',
      passed: confirmedStock,
      detail: confirmedStock
        ? 'Inventory verified available.'
        : 'Stock not yet confirmed by live supplier API.',
    },
    {
      id: 'shipping',
      label: 'Confirmed shipping price',
      passed: confirmedShipping && order.shippingCostUsd >= 0,
      detail: confirmedShipping
        ? `Quoted shipping: ${formatMoney(order.shippingCostUsd)}.`
        : 'Shipping freight quote missing or expired.',
    },
    {
      id: 'profit',
      label: 'Positive permitted profit & margin',
      passed: profitOk,
      detail: `${formatMoney(order.expectedProfitUsd)} (${marginPct}%) vs min ${formatMoney(settings.minExpectedProfitUsd)} / ${settings.minProfitMarginPct}%.`,
    },
    {
      id: 'balance',
      label: 'Available supplier balance (no auto top-up)',
      passed: balanceSufficient,
      detail: supplier
        ? `Available ${formatMoney(supplier.balanceUsd)} vs order cost ${formatMoney(orderCost)}.`
        : 'Supplier record not found.',
    },
    {
      id: 'limits',
      label: 'Backend spending limits respected',
      passed: spendingLimitsOk && supplierAllowed,
      detail: !supplierAllowed
        ? 'Supplier is not on the allowed supplier list.'
        : `Order ${formatMoney(orderCost)} / max ${formatMoney(settings.maxSupplierOrderCostUsd)} · Daily ${formatMoney(dailySpendUsd + orderCost)} / ${formatMoney(settings.maxDailySpendingUsd)}.`,
    },
    {
      id: 'destination',
      label: 'Destination supported (USA / Europe)',
      passed: destinationSupported,
      detail: destinationSupported
        ? `Destination "${order.destinationCountry}" is in allowed shipping zones.`
        : `Destination "${order.destinationCountry}" requires manual carrier verification.`,
    },
  ];

  const blockingReasons = checks.filter((c) => !c.passed).map((c) => c.label);

  return {
    eligible: blockingReasons.length === 0,
    requiresApproval: settings.requireHumanApproval || blockingReasons.length > 0,
    checks,
    blockingReasons,
  };
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || 'item';
}

export function createIdempotencyKey(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now()}-${random}`;
}
