import crypto from 'node:crypto';
import type {
  FreightQuoteOption,
  FreightQuoteRequest,
  SupplierConnector,
  SupplierOrderPayload,
  SupplierProductDetail,
  SupplierProductSummary,
} from './base.ts';

const CJ_BASE_URL = 'https://developers.cjdropshipping.com/api2.0/v1';

interface CjResponse<T> {
  result: boolean;
  code: number;
  message: string;
  data: T;
}

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

export class CJdropshippingConnector implements SupplierConnector {
  readonly providerId = 'cjdropshipping';
  readonly displayName = 'CJdropshipping';

  isConfigured(): boolean {
    return Boolean(process.env.CJ_API_KEY && process.env.CJ_API_KEY.trim().length > 0);
  }

  private assertConfigured(): string {
    const key = process.env.CJ_API_KEY?.trim();
    if (!key) {
      throw new Error(
        'CJdropshipping API key (CJ_API_KEY) is not configured in Settings > Secrets. Add your official CJ API key to enable live catalog search, inventory checks, freight quotes, and order submission.'
      );
    }
    return key;
  }

  private async getAccessToken(): Promise<string> {
    const apiKey = this.assertConfigured();
    if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now()) {
      return cachedAccessToken.token;
    }
    const resp = await fetch(`${CJ_BASE_URL}/authentication/getAccessToken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    if (!resp.ok) {
      throw new Error(`CJ authentication HTTP ${resp.status}`);
    }
    const json = (await resp.json()) as CjResponse<{ accessToken?: string; accessTokenExpiryDate?: string }>;
    if (!json.result || !json.data?.accessToken) {
      throw new Error(`CJ authentication failed: ${json.message || 'Unknown error'}`);
    }
    const expiry = json.data.accessTokenExpiryDate
      ? new Date(json.data.accessTokenExpiryDate).getTime() - 60_000
      : Date.now() + 12 * 3600_000;
    cachedAccessToken = { token: json.data.accessToken, expiresAt: expiry };
    return json.data.accessToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getAccessToken();
    const resp = await fetch(`${CJ_BASE_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'CJ-Access-Token': token,
        ...(init.headers || {}),
      },
    });
    if (!resp.ok) {
      throw new Error(`CJdropshipping API HTTP ${resp.status} on ${path}`);
    }
    const json = (await resp.json()) as CjResponse<T>;
    if (!json.result) {
      throw new Error(`CJdropshipping API error (${json.code}): ${json.message || 'Request failed'}`);
    }
    return json.data;
  }

  async searchProducts(keyword: string, page = 1, pageSize = 12): Promise<SupplierProductSummary[]> {
    const params = new URLSearchParams({
      productNameEn: keyword,
      pageNum: String(page),
      pageSize: String(Math.min(Math.max(1, pageSize), 24)),
    });
    const data = await this.request<{
      list?: Array<{
        pid: string;
        productNameEn: string;
        categoryName?: string;
        productImage?: string;
        sellPrice?: string | number;
        variants?: unknown[];
      }>;
    }>(`/product/list?${params.toString()}`, { method: 'GET' });

    return (data?.list || []).map((item) => ({
      supplierProductId: item.pid,
      name: item.productNameEn,
      category: item.categoryName || 'General',
      imageUrl: item.productImage || '',
      sellPriceUsd: Number(String(item.sellPrice || '0').split('-')[0]) || 0,
      variantsCount: Array.isArray(item.variants) ? item.variants.length : 0,
    }));
  }

  async getProductDetails(productId: string): Promise<SupplierProductDetail> {
    const data = await this.request<{
      pid: string;
      productNameEn: string;
      description?: string;
      categoryName?: string;
      productImage?: string;
      variants?: Array<{
        vid: string;
        variantSku: string;
        variantNameEn?: string;
        variantSellPrice?: number;
        variantWeight?: number;
        variantVolume?: number;
      }>;
    }>(`/product/query?pid=${encodeURIComponent(productId)}`, { method: 'GET' });

    return {
      supplierProductId: data.pid,
      name: data.productNameEn,
      description: data.description || '',
      category: data.categoryName || 'General',
      imageUrl: data.productImage || '',
      variants: (data.variants || []).map((v) => ({
        variantId: v.vid,
        sku: v.variantSku,
        name: v.variantNameEn || v.variantSku,
        priceUsd: Number(v.variantSellPrice || 0),
        weightGrams: v.variantWeight,
        stockQuantity: null,
      })),
    };
  }

  async checkInventory(variantId: string): Promise<{ available: boolean; quantity: number; raw?: unknown }> {
    const data = await this.request<Array<{ totalInventoryNum?: number; storageNum?: number }>>(
      `/product/stock/queryByVid?vid=${encodeURIComponent(variantId)}`,
      { method: 'GET' }
    );
    const total = Array.isArray(data)
      ? data.reduce((sum, row) => sum + Number(row.totalInventoryNum ?? row.storageNum ?? 0), 0)
      : 0;
    return { available: total > 0, quantity: total, raw: data };
  }

  async quoteFreight(req: FreightQuoteRequest): Promise<FreightQuoteOption[]> {
    const data = await this.request<Array<{
      logisticName: string;
      logisticPrice: string | number;
      logisticAging: string;
    }>>('/logistic/freightCalculate', {
      method: 'POST',
      body: JSON.stringify(req),
    });
    return (data || []).map((row) => ({
      logisticName: row.logisticName,
      logisticPriceUsd: Number(row.logisticPrice || 0),
      logisticAging: row.logisticAging || 'Unknown',
    }));
  }

  async createOrder(payload: SupplierOrderPayload): Promise<{ supplierOrderId: string; status: string; raw?: unknown }> {
    const data = await this.request<{ orderId?: string; orderNum?: string; orderStatus?: string }>(
      '/shopping/order/createOrderV2',
      {
        method: 'POST',
        body: JSON.stringify({
          orderNumber: payload.orderNumber,
          shippingCountryCode: payload.shippingCountryCode,
          shippingProvince: payload.shippingProvince,
          shippingCity: payload.shippingCity,
          shippingAddress: payload.shippingAddress,
          shippingCustomerName: payload.shippingCustomerName,
          shippingZip: payload.shippingZip,
          shippingPhone: payload.shippingPhone,
          logisticName: payload.logisticName,
          fromCountryCode: payload.fromCountryCode || 'CN',
          products: payload.products,
        }),
      }
    );
    return {
      supplierOrderId: data?.orderId || data?.orderNum || '',
      status: data?.orderStatus || 'CREATED',
      raw: data,
    };
  }

  async getOrderStatus(supplierOrderId: string): Promise<{ status: string; trackingNumber?: string; raw?: unknown }> {
    const data = await this.request<{ orderStatus?: string; trackNumber?: string }>(
      `/shopping/order/getOrderDetail?orderId=${encodeURIComponent(supplierOrderId)}`,
      { method: 'GET' }
    );
    return {
      status: data?.orderStatus || 'UNKNOWN',
      trackingNumber: data?.trackNumber || undefined,
      raw: data,
    };
  }

  verifyWebhookSignature(rawBody: string, providedSignature: string | undefined): boolean {
    const secret = process.env.CJ_WEBHOOK_SECRET?.trim();
    if (!secret || !providedSignature) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(providedSignature, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

export const cjConnector = new CJdropshippingConnector();
