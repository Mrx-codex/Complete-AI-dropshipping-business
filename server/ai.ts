import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface ProductResearchOutput {
  productName: string;
  category: string;
  totalScore: number;
  confidence: 'low' | 'medium' | 'high';
  scoreBreakdown: Array<{
    criterion: string;
    points: number;
    maxPoints: number;
    evidence: string;
    verified: boolean;
  }>;
  estimatedPriceUsd: number;
  estimatedCostUsd: number;
  estimatedShippingUsd: number;
  deliveryDaysEstimate: string;
  summary: string;
  evidenceNotes: string;
  risksAndChecks: string[];
  marketingAngles: string[];
}

export async function runProductResearchAI(input: {
  query: string;
  targetMarkets: string;
  liveSupplierItems?: Array<{ name: string; sellPriceUsd: number; category: string; supplierProductId: string }>;
}): Promise<ProductResearchOutput> {
  const ai = getClient();
  const hasLiveCatalog = Boolean(input.liveSupplierItems && input.liveSupplierItems.length > 0);
  const catalogContext = hasLiveCatalog
    ? `LIVE SUPPLIER CATALOG ITEMS FROM CJDROPSHIPPING:\n${JSON.stringify(input.liveSupplierItems, null, 2)}`
    : 'NO LIVE SUPPLIER CATALOG CONNECTED. You MUST mark confidence as "low" or "medium" and explicitly state that supplier cost, stock, and sales demand figures are estimates requiring live CJdropshipping verification. NEVER invent sales volume numbers, revenue stats, or fake customer review counts.';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an honest ecommerce product research analyst advising a dropshipping founder based in Tunisia selling to USA and Europe with zero initial marketing/software budget. Evaluate products transparently on a 100-point rubric (Demand Signal 20, Competition & Differentiation 15, Margin Headroom 20, Shipping & Fragility 15, Quality/Return Risk 15, Organic Content Potential 15). Never fabricate live sales numbers, search volumes, or review counts. Explicitly label what is unverified vs verified from the supplier catalog.',
    input: `Research query: ${input.query}\nTarget markets: ${input.targetMarkets}\n${catalogContext}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          productName: { type: 'string' },
          category: { type: 'string' },
          totalScore: { type: 'integer' },
          confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
          scoreBreakdown: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                criterion: { type: 'string' },
                points: { type: 'integer' },
                maxPoints: { type: 'integer' },
                evidence: { type: 'string' },
                verified: { type: 'boolean' },
              },
              required: ['criterion', 'points', 'maxPoints', 'evidence', 'verified'],
            },
          },
          estimatedPriceUsd: { type: 'number' },
          estimatedCostUsd: { type: 'number' },
          estimatedShippingUsd: { type: 'number' },
          deliveryDaysEstimate: { type: 'string' },
          summary: { type: 'string' },
          evidenceNotes: { type: 'string' },
          risksAndChecks: { type: 'array', items: { type: 'string' } },
          marketingAngles: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'productName',
          'category',
          'totalScore',
          'confidence',
          'scoreBreakdown',
          'estimatedPriceUsd',
          'estimatedCostUsd',
          'estimatedShippingUsd',
          'deliveryDaysEstimate',
          'summary',
          'evidenceNotes',
          'risksAndChecks',
          'marketingAngles',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim() || '{}';
  return JSON.parse(raw) as ProductResearchOutput;
}

export async function enrichProductAI(input: {
  title: string;
  category: string;
  supplierCostUsd: number;
  shippingCostUsd: number;
  notes?: string;
}): Promise<{
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  category: string;
  recommendedPriceUsd: number;
  variantsSummary: string;
}> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an ecommerce merchandising specialist. Write crisp, honest, conversion-focused product copy for US and European buyers. Do not fabricate certifications, warranties, or fake reviews. Suggest a healthy retail price targeting 30%+ net margin after payment fees (~3.5%) and refund reserve (~4%).',
    input: JSON.stringify(input),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          seoTitle: { type: 'string' },
          seoDescription: { type: 'string' },
          category: { type: 'string' },
          recommendedPriceUsd: { type: 'number' },
          variantsSummary: { type: 'string' },
        },
        required: ['title', 'description', 'seoTitle', 'seoDescription', 'category', 'recommendedPriceUsd', 'variantsSummary'],
      },
    },
  });

  return JSON.parse(interaction.output_text?.trim() || '{}');
}

export interface MarketingPackOutput {
  tiktokConcepts: Array<{
    number: number;
    title: string;
    hook: string;
    scenes: string;
    voiceover: string;
    caption: string;
    hashtags: string;
    cta: string;
  }>;
  instagramReelsScripts: Array<{ title: string; hook: string; script: string; caption: string; cta: string }>;
  youtubeShortsScripts: Array<{ title: string; hook: string; script: string; cta: string }>;
  pinterestIdeas: Array<{ pinTitle: string; description: string; board: string }>;
}

export async function generateMarketingPackAI(input: {
  productTitle: string;
  category: string;
  priceUsd: number;
  description: string;
  targetAudience: string;
}): Promise<MarketingPackOutput> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an organic social media strategist specializing in zero-budget dropshipping growth to USA and Europe. Produce authentic, policy-compliant scripts without deceptive urgency, fake testimonials, or unverified medical/performance claims. Generate exactly 10 TikTok concepts with complete scripts, scenes, voiceovers, captions, hashtags, and CTAs, plus 3 Instagram Reels scripts, 3 YouTube Shorts scripts, and 3 Pinterest pin ideas.',
    input: JSON.stringify(input),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          tiktokConcepts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                number: { type: 'integer' },
                title: { type: 'string' },
                hook: { type: 'string' },
                scenes: { type: 'string' },
                voiceover: { type: 'string' },
                caption: { type: 'string' },
                hashtags: { type: 'string' },
                cta: { type: 'string' },
              },
              required: ['number', 'title', 'hook', 'scenes', 'voiceover', 'caption', 'hashtags', 'cta'],
            },
          },
          instagramReelsScripts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                hook: { type: 'string' },
                script: { type: 'string' },
                caption: { type: 'string' },
                cta: { type: 'string' },
              },
              required: ['title', 'hook', 'script', 'caption', 'cta'],
            },
          },
          youtubeShortsScripts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                hook: { type: 'string' },
                script: { type: 'string' },
                cta: { type: 'string' },
              },
              required: ['title', 'hook', 'script', 'cta'],
            },
          },
          pinterestIdeas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                pinTitle: { type: 'string' },
                description: { type: 'string' },
                board: { type: 'string' },
              },
              required: ['pinTitle', 'description', 'board'],
            },
          },
        },
        required: ['tiktokConcepts', 'instagramReelsScripts', 'youtubeShortsScripts', 'pinterestIdeas'],
      },
    },
  });

  return JSON.parse(interaction.output_text?.trim() || '{}') as MarketingPackOutput;
}

export async function generateSupportReplyAI(input: {
  customerName: string;
  question: string;
  orderContext?: {
    orderNumber: string;
    productTitle: string;
    paymentStatus: string;
    fulfillmentStatus: string;
    trackingNumber?: string;
    destinationCountry: string;
  } | null;
  storePolicies: string;
}): Promise<{ reply: string; shouldEscalate: boolean; escalationReason: string }> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are a careful ecommerce customer support specialist. Use ONLY the verified order record and policy text provided. NEVER invent tracking numbers, NEVER promise delivery dates not confirmed by the supplier, and ALWAYS mark shouldEscalate=true for refunds, chargebacks, damaged goods, or angry complaints so a human owner reviews before sending.',
    input: JSON.stringify(input),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          shouldEscalate: { type: 'boolean' },
          escalationReason: { type: 'string' },
        },
        required: ['reply', 'shouldEscalate', 'escalationReason'],
      },
    },
  });

  return JSON.parse(interaction.output_text?.trim() || '{}');
}
