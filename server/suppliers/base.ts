export interface SupplierProductSummary {
  supplierProductId: string;
  name: string;
  category: string;
  imageUrl: string;
  sellPriceUsd: number;
  variantsCount: number;
  sourceWarehouse?: string;
}

export interface SupplierVariantDetail {
  variantId: string;
  sku: string;
  name: string;
  priceUsd: number;
  weightGrams?: number;
  stockQuantity: number | null;
}

export interface SupplierProductDetail {
  supplierProductId: string;
  name: string;
  description: string;
  category: string;
  imageUrl: string;
  variants: SupplierVariantDetail[];
}

export interface FreightQuoteRequest {
  startCountryCode: string;
  endCountryCode: string;
  products: Array<{ vid: string; quantity: number }>;
}

export interface FreightQuoteOption {
  logisticName: string;
  logisticPriceUsd: number;
  logisticAging: string;
}

export interface SupplierOrderPayload {
  orderNumber: string;
  idempotencyKey: string;
  shippingCountryCode: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingCustomerName: string;
  shippingZip: string;
  shippingPhone: string;
  logisticName: string;
  fromCountryCode: string;
  products: Array<{ vid: string; quantity: number }>;
}

export interface SupplierConnector {
  readonly providerId: string;
  readonly displayName: string;
  isConfigured(): boolean;
  searchProducts(keyword: string, page?: number, pageSize?: number): Promise<SupplierProductSummary[]>;
  getProductDetails(productId: string): Promise<SupplierProductDetail>;
  checkInventory(variantId: string): Promise<{ available: boolean; quantity: number; raw?: unknown }>;
  quoteFreight(req: FreightQuoteRequest): Promise<FreightQuoteOption[]>;
  createOrder(payload: SupplierOrderPayload): Promise<{ supplierOrderId: string; status: string; raw?: unknown }>;
  getOrderStatus(supplierOrderId: string): Promise<{ status: string; trackingNumber?: string; raw?: unknown }>;
}
