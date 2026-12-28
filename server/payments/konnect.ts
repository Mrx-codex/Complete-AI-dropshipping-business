import crypto from 'node:crypto';

export interface KonnectConfigStatus {
  configured: boolean;
  mode: 'sandbox' | 'production';
  productionEligible: boolean;
  settlementCurrency: string;
  missingVars: string[];
}

export function getKonnectStatus(): KonnectConfigStatus {
  const apiKey = process.env.KONNECT_API_KEY?.trim() || '';
  const walletId = process.env.KONNECT_WALLET_ID?.trim() || '';
  const mode = process.env.KONNECT_MODE === 'production' ? 'production' : 'sandbox';
  const productionEligible = process.env.KONNECT_PRODUCTION_CONFIRMED === 'true';
  const missingVars: string[] = [];
  if (!apiKey) missingVars.push('KONNECT_API_KEY');
  if (!walletId) missingVars.push('KONNECT_WALLET_ID');
  return {
    configured: missingVars.length === 0,
    mode,
    productionEligible,
    settlementCurrency: process.env.KONNECT_SETTLEMENT_CURRENCY || 'TND',
    missingVars,
  };
}

function getKonnectBaseUrl(mode: 'sandbox' | 'production'): string {
  return mode === 'production'
    ? 'https://api.konnect.network/api/v2'
    : 'https://api.sandbox.konnect.network/api/v2';
}

export interface KonnectInitParams {
  amountMinorUnits: number;
  orderId: string;
  description: string;
  customerEmail: string;
  customerName: string;
  webhookUrl: string;
  successUrl: string;
  failUrl: string;
}

export async function initKonnectPayment(params: KonnectInitParams): Promise<{
  payUrl: string;
  paymentRef: string;
  mode: 'sandbox' | 'production';
  settlementCurrency: string;
}> {
  const status = getKonnectStatus();
  if (!status.configured) {
    throw new Error(
      `Konnect payment API is not configured (missing: ${status.missingVars.join(', ')}). Configure official Konnect credentials in Settings > Secrets.`
    );
  }
  if (status.mode === 'production' && !status.productionEligible) {
    throw new Error(
      'Production Konnect payments are blocked until merchant eligibility is confirmed (set KONNECT_PRODUCTION_CONFIRMED=true).'
    );
  }

  const baseUrl = getKonnectBaseUrl(status.mode);
  const resp = await fetch(`${baseUrl}/payments/init-payment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.KONNECT_API_KEY!.trim(),
    },
    body: JSON.stringify({
      receiverWalletId: process.env.KONNECT_WALLET_ID!.trim(),
      token: status.settlementCurrency,
      amount: Math.round(params.amountMinorUnits),
      type: 'immediate',
      description: params.description.slice(0, 200),
      orderId: params.orderId,
      webhook: params.webhookUrl,
      successUrl: params.successUrl,
      failUrl: params.failUrl,
      email: params.customerEmail,
      firstName: params.customerName.split(' ')[0] || 'Customer',
      lastName: params.customerName.split(' ').slice(1).join(' ') || '',
      acceptedPaymentMethods: ['wallet', 'bank_card', 'e-DINAR'],
    }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Konnect init-payment failed (${resp.status}): ${text.slice(0, 200)}`);
  }

  const json = (await resp.json()) as { payUrl?: string; paymentRef?: string };
  if (!json.payUrl || !json.paymentRef) {
    throw new Error('Konnect response missing payUrl or paymentRef.');
  }

  return {
    payUrl: json.payUrl,
    paymentRef: json.paymentRef,
    mode: status.mode,
    settlementCurrency: status.settlementCurrency,
  };
}

export async function getKonnectPaymentStatus(paymentRef: string): Promise<{
  verifiedPaid: boolean;
  status: string;
  amount: number;
  currency: string;
  raw: unknown;
}> {
  const status = getKonnectStatus();
  if (!status.configured) {
    throw new Error('Konnect payment API is not configured.');
  }
  const baseUrl = getKonnectBaseUrl(status.mode);
  const resp = await fetch(`${baseUrl}/payments/${encodeURIComponent(paymentRef)}`, {
    method: 'GET',
    headers: { 'x-api-key': process.env.KONNECT_API_KEY!.trim() },
  });
  if (!resp.ok) {
    throw new Error(`Konnect status check HTTP ${resp.status}`);
  }
  const json = (await resp.json()) as {
    payment?: { status?: string; amount?: number; token?: string };
  };
  const payment = json.payment;
  const paymentStatus = payment?.status || 'unknown';
  return {
    verifiedPaid: paymentStatus === 'completed',
    status: paymentStatus,
    amount: Number(payment?.amount || 0),
    currency: payment?.token || status.settlementCurrency,
    raw: json,
  };
}

export function verifyKonnectWebhookSignature(rawBody: string, signatureHeader: string | undefined): boolean {
  const secret = process.env.KONNECT_WEBHOOK_SECRET?.trim();
  if (!secret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
