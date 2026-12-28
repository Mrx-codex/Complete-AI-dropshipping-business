import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from './server/auth.ts';
import {
  enrichProductAI,
  generateMarketingPackAI,
  generateSupportReplyAI,
  runProductResearchAI,
} from './server/ai.ts';
import { cjConnector } from './server/suppliers/cjdropshipping.ts';
import {
  getKonnectPaymentStatus,
  getKonnectStatus,
  initKonnectPayment,
  verifyKonnectWebhookSignature,
} from './server/payments/konnect.ts';
import { calculateProfit, evaluateFulfillmentGate } from './src/lib/economics.ts';
import type { IntegrationStatus, Order, Supplier, WorkspaceSettings } from './src/types/domain.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// In-memory processed webhook/order idempotency registry for current process lifecycle
const processedIdempotencyKeys = new Set<string>();

function buildIntegrationStatuses(): IntegrationStatus[] {
  const geminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const cjKey = Boolean(process.env.CJ_API_KEY?.trim());
  const konnect = getKonnectStatus();
  const tiktokMissing = ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_ACCESS_TOKEN'].filter(
    (k) => !process.env[k]?.trim()
  );
  const metaMissing = ['META_APP_ID', 'META_APP_SECRET', 'META_ACCESS_TOKEN', 'META_IG_USER_ID'].filter(
    (k) => !process.env[k]?.trim()
  );
  const shopifyMissing = ['SHOPIFY_STORE_DOMAIN', 'SHOPIFY_ACCESS_TOKEN'].filter(
    (k) => !process.env[k]?.trim()
  );

  return [
    {
      id: 'gemini',
      name: 'Gemini AI (Server-Side)',
      category: 'ai',
      configured: geminiKey,
      mode: geminiKey ? 'live' : 'disconnected',
      requiredEnvVars: ['GEMINI_API_KEY'],
      missingEnvVars: geminiKey ? [] : ['GEMINI_API_KEY'],
      notes: geminiKey
        ? 'Server-side Interactions API active with gemini-helium.'
        : 'Set GEMINI_API_KEY in Settings > Secrets to enable AI research, enrichment, marketing, and support.',
    },
    {
      id: 'cjdropshipping',
      name: 'CJdropshipping Official API',
      category: 'supplier',
      configured: cjKey,
      mode: cjKey ? 'live' : 'disconnected',
      requiredEnvVars: ['CJ_API_KEY', 'CJ_WEBHOOK_SECRET'],
      missingEnvVars: [
        ...(cjKey ? [] : ['CJ_API_KEY']),
        ...(process.env.CJ_WEBHOOK_SECRET?.trim() ? [] : ['CJ_WEBHOOK_SECRET']),
      ],
      notes: cjKey
        ? 'Live catalog search, inventory checks, freight quotes, and order submission enabled.'
        : 'Free CJdropshipping account required. Add CJ_API_KEY in Settings > Secrets for real supplier data.',
    },
    {
      id: 'konnect',
      name: 'Konnect Payment API',
      category: 'payment',
      configured: konnect.configured,
      mode: konnect.configured ? (konnect.mode === 'production' ? 'live' : 'sandbox') : 'disconnected',
      requiredEnvVars: ['KONNECT_API_KEY', 'KONNECT_WALLET_ID', 'KONNECT_WEBHOOK_SECRET'],
      missingEnvVars: [
        ...konnect.missingVars,
        ...(process.env.KONNECT_WEBHOOK_SECRET?.trim() ? [] : ['KONNECT_WEBHOOK_SECRET']),
      ],
      notes: konnect.configured
        ? `Mode: ${konnect.mode} · Settlement: ${konnect.settlementCurrency} · Production eligible: ${konnect.productionEligible ? 'Yes' : 'No (blocked)'}`
        : 'Requires Konnect merchant onboarding and approval. Production mode stays locked until KONNECT_PRODUCTION_CONFIRMED=true.',
    },
    {
      id: 'tiktok',
      name: 'TikTok Content Posting API',
      category: 'social',
      configured: tiktokMissing.length === 0,
      mode: tiktokMissing.length === 0 ? 'live' : 'disconnected',
      requiredEnvVars: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_ACCESS_TOKEN'],
      missingEnvVars: tiktokMissing,
      notes: 'Requires TikTok for Developers app review and video.publish OAuth scope before automated posting.',
    },
    {
      id: 'meta',
      name: 'Meta / Instagram Graph API',
      category: 'social',
      configured: metaMissing.length === 0,
      mode: metaMissing.length === 0 ? 'live' : 'disconnected',
      requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET', 'META_ACCESS_TOKEN', 'META_IG_USER_ID'],
      missingEnvVars: metaMissing,
      notes: 'Requires Instagram Business account linked to a Facebook Page and approved content_publish permission.',
    },
    {
      id: 'shopify',
      name: 'Shopify Admin API (Optional)',
      category: 'store',
      configured: shopifyMissing.length === 0,
      mode: shopifyMissing.length === 0 ? 'live' : 'disconnected',
      requiredEnvVars: ['SHOPIFY_STORE_DOMAIN', 'SHOPIFY_ACCESS_TOKEN'],
      missingEnvVars: shopifyMissing,
      notes: 'Optional paid external store connector. Your built-in independent storefront works at zero software cost.',
    },
  ];
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for webhook HMAC verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: Request & { rawBody?: string }, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Security headers compatible with iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public health & non-secret integration readiness check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/integrations/status', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({
      integrations: buildIntegrationStatuses(),
      konnect: getKonnectStatus(),
      cjConfigured: cjConnector.isConfigured(),
    });
  });

  app.post('/api/integrations/test', requireAuth, async (req: AuthedRequest, res: Response) => {
    const schema = z.object({ integrationId: z.enum(['gemini', 'cjdropshipping', 'konnect', 'tiktok', 'meta', 'shopify']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid integration ID.' });
      return;
    }
    const status = buildIntegrationStatuses().find((i) => i.id === parsed.data.integrationId);
    if (!status) {
      res.status(404).json({ error: 'Integration not found.' });
      return;
    }
    if (!status.configured) {
      res.json({
        ok: false,
        integrationId: status.id,
        mode: 'disconnected',
        message: `Missing required server secrets: ${status.missingEnvVars.join(', ')}.`,
      });
      return;
    }
    try {
      if (status.id === 'cjdropshipping') {
        const items = await cjConnector.searchProducts('lamp', 1, 1);
        res.json({
          ok: true,
          integrationId: status.id,
          mode: 'live',
          message: `CJdropshipping API authenticated successfully. Sample query returned ${items.length} item(s).`,
        });
        return;
      }
      if (status.id === 'konnect') {
        const ks = getKonnectStatus();
        res.json({
          ok: true,
          integrationId: status.id,
          mode: ks.mode,
          message: `Konnect credentials present (${ks.mode} mode). Settlement currency: ${ks.settlementCurrency}. Production eligible: ${ks.productionEligible ? 'Yes' : 'No'}.`,
        });
        return;
      }
      res.json({
        ok: true,
        integrationId: status.id,
        mode: status.mode,
        message: `${status.name} environment credentials are present on the server.`,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        integrationId: status.id,
        mode: 'error',
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    }
  });

  // --- AI Routes (Server-Side Gemini via @google/genai) ---
  app.post('/api/ai/research', requireAuth, async (req: AuthedRequest, res: Response) => {
    const schema = z.object({
      query: z.string().min(2).max(200),
      targetMarkets: z.string().min(2).max(120).default('USA and Europe'),
      useLiveSupplierSearch: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid product research query (2-200 characters).' });
      return;
    }

    let liveSupplierItems: Array<{ name: string; sellPriceUsd: number; category: string; supplierProductId: string }> = [];
    let dataSource = 'ai_analysis_no_live_catalog';

    if (parsed.data.useLiveSupplierSearch && cjConnector.isConfigured()) {
      try {
        const found = await cjConnector.searchProducts(parsed.data.query, 1, 5);
        liveSupplierItems = found.map((f) => ({
          name: f.name,
          sellPriceUsd: f.sellPriceUsd,
          category: f.category,
          supplierProductId: f.supplierProductId,
        }));
        if (liveSupplierItems.length > 0) {
          dataSource = 'cjdropshipping_live_plus_gemini';
        }
      } catch (err) {
        console.warn('CJ live search failed during research, continuing with explicit unverified note:', err);
      }
    }

    try {
      const result = await runProductResearchAI({
        query: parsed.data.query,
        targetMarkets: parsed.data.targetMarkets,
        liveSupplierItems,
      });
      res.json({
        report: result,
        dataSource,
        liveSupplierItems,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini product research failed.',
      });
    }
  });

  app.post('/api/ai/enrich-product', requireAuth, async (req: AuthedRequest, res: Response) => {
    const schema = z.object({
      title: z.string().min(2).max(180),
      category: z.string().min(1).max(80),
      supplierCostUsd: z.number().min(0).max(100000),
      shippingCostUsd: z.number().min(0).max(100000),
      notes: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid product enrichment payload.' });
      return;
    }
    try {
      const enriched = await enrichProductAI(parsed.data);
      res.json({ enriched });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Product enrichment failed.',
      });
    }
  });

  app.post('/api/ai/marketing', requireAuth, async (req: AuthedRequest, res: Response) => {
    const schema = z.object({
      productTitle: z.string().min(2).max(180),
      category: z.string().max(80).default('Lifestyle'),
      priceUsd: z.number().min(0).max(100000),
      description: z.string().max(2000).default(''),
      targetAudience: z.string().max(200).default('USA and European online shoppers'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid marketing pack request.' });
      return;
    }
    try {
      const pack = await generateMarketingPackAI(parsed.data);
      res.json({ pack });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Marketing content generation failed.',
      });
    }
  });

  app.post('/api/ai/support', requireAuth, async (req: AuthedRequest, res: Response) => {
    const schema = z.object({
      customerName: z.string().min(1).max(120),
      question: z.string().min(2).max(1500),
      orderContext: z
        .object({
          orderNumber: z.string().max(64),
          productTitle: z.string().max(180),
          paymentStatus: z.string().max(40),
          fulfillmentStatus: z.string().max(60),
          trackingNumber: z.string().max(120).optional(),
          destinationCountry: z.string().max(60),
        })
        .nullable()
        .optional(),
      storePolicies: z.string().max(3000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid customer support request.' });
      return;
    }
    try {
      const result = await generateSupportReplyAI(parsed.data);
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Customer support AI draft failed.',
      });
    }
  });

  // --- Supplier Connector Routes (CJdropshipping) ---
  app.get('/api/suppliers/cj/search', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!cjConnector.isConfigured()) {
      res.status(422).json({
        configured: false,
        error: 'CJdropshipping API key (CJ_API_KEY) is not configured on the server.',
      });
      return;
    }
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      res.status(400).json({ error: 'Provide a search term of at least 2 characters.' });
      return;
    }
    try {
      const products = await cjConnector.searchProducts(q, Number(req.query.page || 1), 12);
      res.json({ configured: true, products });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'CJ search failed.' });
    }
  });

  app.get('/api/suppliers/cj/product/:pid', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!cjConnector.isConfigured()) {
      res.status(422).json({ configured: false, error: 'CJ_API_KEY is not configured.' });
      return;
    }
    try {
      const detail = await cjConnector.getProductDetails(String(req.params.pid));
      res.json({ detail });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'CJ product detail failed.' });
    }
  });

  app.post('/api/suppliers/cj/freight', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!cjConnector.isConfigured()) {
      res.status(422).json({ configured: false, error: 'CJ_API_KEY is not configured.' });
      return;
    }
    const schema = z.object({
      startCountryCode: z.string().min(2).max(4).default('CN'),
      endCountryCode: z.string().min(2).max(4),
      products: z.array(z.object({ vid: z.string().min(1), quantity: z.number().int().min(1).max(100) })).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid freight quotation payload.' });
      return;
    }
    try {
      const options = await cjConnector.quoteFreight(parsed.data);
      res.json({ options });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Freight quote failed.' });
    }
  });

  // --- Backend-Enforced Profit & Spending Control Gate ---
  app.post('/api/economics/calculate', (_req: Request, res: Response) => {
    const schema = z.object({
      sellingPriceUsd: z.number().min(0),
      supplierCostUsd: z.number().min(0),
      shippingCostUsd: z.number().min(0),
      paymentFeePct: z.number().min(0).max(50).optional(),
      paymentFeeFixedUsd: z.number().min(0).max(20).optional(),
      refundReservePct: z.number().min(0).max(50).optional(),
      taxPct: z.number().min(0).max(60).optional(),
      operatingCostUsd: z.number().min(0).optional(),
    });
    const parsed = schema.safeParse(_req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profit calculation inputs.' });
      return;
    }
    res.json(calculateProfit(parsed.data));
  });

  app.post('/api/fulfillment/evaluate', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      order?: Order;
      supplier?: Supplier;
      settings?: WorkspaceSettings;
      hasProductMapping?: boolean;
      confirmedStock?: boolean;
      confirmedShipping?: boolean;
      dailySpendUsd?: number;
      weeklySpendUsd?: number;
    };
    if (!body.order || !body.settings) {
      res.status(400).json({ error: 'Order and spending settings are required.' });
      return;
    }
    const evaluation = evaluateFulfillmentGate({
      order: body.order,
      supplier: body.supplier,
      settings: body.settings,
      hasProductMapping: Boolean(body.hasProductMapping),
      confirmedStock: Boolean(body.confirmedStock),
      confirmedShipping: Boolean(body.confirmedShipping),
      dailySpendUsd: Number(body.dailySpendUsd || 0),
      weeklySpendUsd: Number(body.weeklySpendUsd || 0),
    });
    res.json(evaluation);
  });

  app.post('/api/fulfillment/submit', requireAuth, async (req: AuthedRequest, res: Response) => {
    const schema = z.object({
      order: z.any(),
      supplier: z.any(),
      settings: z.any(),
      humanConfirmed: z.boolean(),
      hasProductMapping: z.boolean(),
      confirmedStock: z.boolean(),
      confirmedShipping: z.boolean(),
      dailySpendUsd: z.number().min(0),
      weeklySpendUsd: z.number().min(0),
      cjPayload: z
        .object({
          vid: z.string().min(1),
          shippingProvince: z.string().min(1),
          shippingCity: z.string().min(1),
          shippingZip: z.string().min(1),
          shippingPhone: z.string().min(4),
          logisticName: z.string().min(1),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid fulfillment submission payload.' });
      return;
    }
    const { order, supplier, settings, humanConfirmed, hasProductMapping, confirmedStock, confirmedShipping, dailySpendUsd, weeklySpendUsd, cjPayload } =
      parsed.data;

    if (processedIdempotencyKeys.has(order.idempotencyKey)) {
      res.status(409).json({ error: 'Duplicate submission blocked by idempotency key.' });
      return;
    }

    const evaluation = evaluateFulfillmentGate({
      order: order as Order,
      supplier: supplier as Supplier,
      settings: settings as WorkspaceSettings,
      hasProductMapping,
      confirmedStock,
      confirmedShipping,
      dailySpendUsd,
      weeklySpendUsd,
    });

    if (!evaluation.eligible) {
      res.status(422).json({
        submitted: false,
        evaluation,
        error: `Fulfillment paused by backend spending controls: ${evaluation.blockingReasons.join('; ')}.`,
      });
      return;
    }

    if (evaluation.requiresApproval && !humanConfirmed) {
      res.status(403).json({
        submitted: false,
        evaluation,
        error: 'Explicit human confirmation is required before submitting a real supplier purchase.',
      });
      return;
    }

    if (order.isDemo) {
      processedIdempotencyKeys.add(order.idempotencyKey);
      res.json({
        submitted: true,
        mode: 'demo',
        supplierOrderId: `DEMO-CJ-${Date.now().toString().slice(-6)}`,
        status: 'demo_submitted',
        evaluation,
      });
      return;
    }

    if (!cjConnector.isConfigured()) {
      res.status(422).json({
        submitted: false,
        evaluation,
        error: 'CJdropshipping API key (CJ_API_KEY) is not configured. Order remains safely paused.',
      });
      return;
    }

    if (!cjPayload) {
      res.status(400).json({ error: 'Missing verified CJ variant and shipping details.' });
      return;
    }

    try {
      const stock = await cjConnector.checkInventory(cjPayload.vid);
      if (!stock.available || stock.quantity < order.quantity) {
        res.status(422).json({
          submitted: false,
          error: `Insufficient live supplier stock (available: ${stock.quantity}, needed: ${order.quantity}).`,
        });
        return;
      }
      const created = await cjConnector.createOrder({
        orderNumber: order.orderNumber,
        idempotencyKey: order.idempotencyKey,
        shippingCountryCode: order.destinationCountry.slice(0, 2).toUpperCase(),
        shippingProvince: cjPayload.shippingProvince,
        shippingCity: cjPayload.shippingCity,
        shippingAddress: order.shippingAddress || '',
        shippingCustomerName: order.customerName,
        shippingZip: cjPayload.shippingZip,
        shippingPhone: cjPayload.shippingPhone,
        logisticName: cjPayload.logisticName,
        fromCountryCode: 'CN',
        products: [{ vid: cjPayload.vid, quantity: order.quantity }],
      });
      processedIdempotencyKeys.add(order.idempotencyKey);
      res.json({ submitted: true, mode: 'live', ...created, evaluation });
    } catch (err) {
      res.status(502).json({
        submitted: false,
        error: err instanceof Error ? err.message : 'Supplier order creation failed.',
      });
    }
  });

  // --- Konnect Official Payment API ---
  app.post('/api/payments/konnect/init', async (req: Request, res: Response) => {
    const schema = z.object({
      orderId: z.string().min(2).max(64),
      amountUsd: z.number().positive().max(100000),
      description: z.string().min(2).max(200),
      customerEmail: z.string().email(),
      customerName: z.string().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment initialization request.' });
      return;
    }
    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    try {
      const settlementRate = process.env.KONNECT_SETTLEMENT_CURRENCY === 'TND' ? 3.1 : 1;
      const minorMultiplier = process.env.KONNECT_SETTLEMENT_CURRENCY === 'TND' ? 1000 : 100;
      const result = await initKonnectPayment({
        amountMinorUnits: parsed.data.amountUsd * settlementRate * minorMultiplier,
        orderId: parsed.data.orderId,
        description: parsed.data.description,
        customerEmail: parsed.data.customerEmail,
        customerName: parsed.data.customerName,
        webhookUrl: `${appUrl}/api/webhooks/konnect`,
        successUrl: `${appUrl}/?payment=pending_verification&order=${encodeURIComponent(parsed.data.orderId)}`,
        failUrl: `${appUrl}/?payment=failed&order=${encodeURIComponent(parsed.data.orderId)}`,
      });
      res.json({
        ...result,
        notice: 'Browser redirects never confirm payment. Order marks paid only after verified server-side webhook or status check.',
      });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : 'Konnect initialization failed.',
      });
    }
  });

  app.get('/api/payments/konnect/status/:ref', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const status = await getKonnectPaymentStatus(String(req.params.ref));
      res.json(status);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to verify Konnect payment.' });
    }
  });

  // Signed webhook receivers (never trust unsigned payloads!)
  app.post('/api/webhooks/konnect', (req: Request & { rawBody?: string }, res: Response) => {
    const signature = req.header('x-konnect-signature') || req.header('x-webhook-signature');
    const verified = verifyKonnectWebhookSignature(req.rawBody || '', signature);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or missing webhook signature.' });
      return;
    }
    res.json({ received: true, verified: true, paymentRef: req.body?.payment_ref || null });
  });

  app.post('/api/webhooks/cj', (req: Request & { rawBody?: string }, res: Response) => {
    const signature = req.header('x-cj-signature') || req.header('x-webhook-signature');
    const verified = cjConnector.verifyWebhookSignature(req.rawBody || '', signature);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or missing CJ webhook signature.' });
      return;
    }
    res.json({ received: true, verified: true });
  });

  // --- Vite / Static Frontend Serving ---
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Dropshipping Autopilot server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
