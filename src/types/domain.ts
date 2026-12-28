export type NavSection =
  | 'overview'
  | 'research'
  | 'suppliers'
  | 'catalog'
  | 'storefront'
  | 'orders'
  | 'fulfillment'
  | 'marketing'
  | 'tiktok'
  | 'instagram'
  | 'customers'
  | 'finance'
  | 'automations'
  | 'integrations'
  | 'settings';

export type ApprovalStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'archived';

export type PaymentStatus =
  | 'unpaid'
  | 'pending_verification'
  | 'verified_paid'
  | 'failed'
  | 'refunded';

export type FulfillmentStatus =
  | 'awaiting_payment'
  | 'awaiting_approval'
  | 'ready_to_submit'
  | 'paused_spending_limit'
  | 'paused_stock'
  | 'submitted_to_supplier'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export interface Product {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  category: string;
  supplierId?: string;
  supplierName?: string;
  supplierProductId?: string;
  supplierVariantId?: string;
  imageUrl?: string;
  supplierCostUsd: number;
  shippingCostUsd: number;
  priceUsd: number;
  priceEur: number;
  paymentFeePct?: number;
  refundReservePct?: number;
  taxPct?: number;
  stockQuantity?: number;
  deliveryDaysMin?: number;
  deliveryDaysMax?: number;
  score?: number;
  approvalStatus: ApprovalStatus;
  published: boolean;
  isDemo: boolean;
  variantsSummary?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StorefrontProduct {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  category: string;
  imageUrl?: string;
  priceUsd: number;
  priceEur: number;
  inStock: boolean;
  deliveryDaysMin?: number;
  deliveryDaysMax?: number;
  variantsSummary?: string;
  published: boolean;
  isDemo: boolean;
  updatedAt?: unknown;
}

export interface Supplier {
  id: string;
  ownerId: string;
  name: string;
  providerType: 'cjdropshipping' | 'custom_api' | 'manual';
  status: 'connected' | 'disconnected' | 'pending_credentials' | 'paused';
  allowed: boolean;
  regions?: string;
  avgLeadDays?: string;
  balanceUsd: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResearchReport {
  id: string;
  ownerId: string;
  query: string;
  productName: string;
  category?: string;
  totalScore: number;
  confidence: 'low' | 'medium' | 'high';
  dataSource: string;
  estimatedPriceUsd?: number;
  estimatedCostUsd?: number;
  estimatedShippingUsd?: number;
  summary?: string;
  evidenceNotes?: string;
  marketingAngles?: string;
  imported: boolean;
  createdAt?: unknown;
}

export interface Order {
  id: string;
  ownerId: string;
  orderNumber: string;
  idempotencyKey: string;
  customerName: string;
  customerEmail: string;
  destinationCountry: string;
  shippingAddress?: string;
  productId?: string;
  productTitle: string;
  supplierId?: string;
  quantity: number;
  displayCurrency: 'USD' | 'EUR';
  totalRevenueUsd: number;
  supplierCostUsd: number;
  shippingCostUsd: number;
  paymentFeeUsd: number;
  expectedProfitUsd: number;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  trackingNumber?: string;
  supplierOrderId?: string;
  isDemo: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingCampaign {
  id: string;
  ownerId: string;
  productId?: string;
  productTitle: string;
  channel: 'tiktok' | 'instagram' | 'youtube_shorts' | 'pinterest';
  title: string;
  hook?: string;
  scriptBody?: string;
  caption?: string;
  hashtags?: string;
  cta?: string;
  scheduledDate?: string;
  status: 'draft' | 'pending_approval' | 'approved' | 'scheduled' | 'published_external';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerEntry {
  id: string;
  ownerId: string;
  entryType: 'revenue' | 'supplier_cost' | 'shipping' | 'payment_fee' | 'refund' | 'tax' | 'operating_cost';
  amountUsd: number;
  description: string;
  orderNumber?: string;
  isEstimated: boolean;
  isDemo: boolean;
  entryDate: string;
  createdAt?: unknown;
}

export interface AutomationRun {
  id: string;
  ownerId: string;
  workflowName: string;
  cadence: 'daily' | 'weekly' | 'manual';
  status: 'completed' | 'skipped_unconfigured' | 'paused' | 'failed';
  summary: string;
  createdAt?: unknown;
}

export interface SupportTicket {
  id: string;
  ownerId: string;
  customerName: string;
  orderNumber?: string;
  question: string;
  aiDraftReply?: string;
  status: 'open' | 'draft_ready' | 'escalated' | 'resolved';
  createdAt?: unknown;
}

export interface WorkspaceSettings {
  ownerId: string;
  maxSupplierOrderCostUsd: number;
  maxDailySpendingUsd: number;
  maxWeeklySpendingUsd: number;
  minExpectedProfitUsd: number;
  minProfitMarginPct: number;
  maxRefundExposureUsd: number;
  requireHumanApproval: boolean;
  demoModeEnabled: boolean;
  automationsPaused: boolean;
  defaultDisplayCurrency: 'USD' | 'EUR';
  eurPerUsd: number;
  storeName: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actorEmail: string;
  category: 'payment' | 'order' | 'refund' | 'supplier' | 'product_publish' | 'settings' | 'marketing' | 'auth';
  action: string;
  details: string;
  targetId?: string;
  createdAt?: unknown;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  category: 'ai' | 'supplier' | 'payment' | 'social' | 'store';
  configured: boolean;
  mode: 'live' | 'sandbox' | 'disconnected';
  requiredEnvVars: string[];
  missingEnvVars: string[];
  notes: string;
}

export interface ProfitBreakdown {
  revenueUsd: number;
  supplierCostUsd: number;
  shippingCostUsd: number;
  paymentFeesUsd: number;
  refundReserveUsd: number;
  taxUsd: number;
  operatingCostUsd: number;
  netProfitUsd: number;
  profitMarginPct: number;
  roiPct: number;
  breakevenRoas: number | null;
}

export interface FulfillmentEvaluation {
  eligible: boolean;
  requiresApproval: boolean;
  checks: {
    id: string;
    label: string;
    passed: boolean;
    detail: string;
  }[];
  blockingReasons: string[];
}
