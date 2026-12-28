import React, { useState } from 'react';
import { CheckCircle2, Info, Plus, Search, Sparkles } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { calculateProfit, formatMoney } from '../../lib/economics';

interface ResearchResult {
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

export function ResearchView() {
  const { researchReports, saveResearchReport, markReportImported, upsertProduct, settings, showToast } = useWorkspace();
  const [query, setQuery] = useState('');
  const [targetMarkets, setTargetMarkets] = useState('USA and Europe');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<{
    report: ResearchResult;
    dataSource: string;
    savedId?: string;
  } | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ report: ResearchResult; dataSource: string }>('/api/ai/research', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim(), targetMarkets, useLiveSupplierSearch: true }),
      });
      const savedId = await saveResearchReport({
        query: query.trim(),
        productName: res.report.productName,
        category: res.report.category,
        totalScore: res.report.totalScore,
        confidence: res.report.confidence,
        dataSource: res.dataSource,
        estimatedPriceUsd: res.report.estimatedPriceUsd,
        estimatedCostUsd: res.report.estimatedCostUsd,
        estimatedShippingUsd: res.report.estimatedShippingUsd,
        summary: res.report.summary,
        evidenceNotes: res.report.evidenceNotes,
        marketingAngles: res.report.marketingAngles.join(' | '),
        imported: false,
      });
      setCurrentResult({ report: res.report, dataSource: res.dataSource, savedId });
      showToast('success', 'AI research completed and saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleImportCurrent = async () => {
    if (!currentResult) return;
    const r = currentResult.report;
    const eurRate = settings?.eurPerUsd ?? 0.92;
    await upsertProduct({
      title: r.productName,
      description: r.summary,
      category: r.category || 'General',
      supplierCostUsd: Number(r.estimatedCostUsd || 0),
      shippingCostUsd: Number(r.estimatedShippingUsd || 0),
      priceUsd: Number(r.estimatedPriceUsd || 0),
      priceEur: Math.round(Number(r.estimatedPriceUsd || 0) * eurRate * 100) / 100,
      paymentFeePct: 3.5,
      refundReservePct: 4,
      taxPct: 0,
      stockQuantity: 0,
      deliveryDaysMin: 7,
      deliveryDaysMax: 14,
      score: Math.round(r.totalScore),
      approvalStatus: 'pending_approval',
      published: false,
      isDemo: currentResult.dataSource !== 'cjdropshipping_live_plus_gemini',
      variantsSummary: 'Verify variants with live supplier before approving',
    });
    if (currentResult.savedId) {
      await markReportImported(currentResult.savedId);
    }
    showToast('success', 'Imported to Product Catalog as pending approval.');
  };

  const profitPreview = currentResult
    ? calculateProfit({
        sellingPriceUsd: currentResult.report.estimatedPriceUsd,
        supplierCostUsd: currentResult.report.estimatedCostUsd,
        shippingCostUsd: currentResult.report.estimatedShippingUsd,
      })
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">AI Product Research</h1>
        <p className="text-sm text-slate-500 mt-1">
          Transparent 100-point rubric powered by Gemini · Never fabricates live sales volume or unverified market statistics
        </p>
      </div>

      <form onSubmit={handleSearch} className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. cordless minimalist desk lamp, compact travel cable pouch"
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
              required
            />
          </div>
          <div className="md:col-span-3">
            <input
              type="text"
              value={targetMarkets}
              onChange={(e) => setTargetMarkets(e.target.value)}
              placeholder="Target markets"
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {loading ? 'Analyzing…' : 'Analyze'}
            </button>
          </div>
        </div>
        {error && (
          <div className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </div>
        )}
      </form>

      {currentResult && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="text-xs text-slate-500">
                {currentResult.report.category} · Confidence: <span className="capitalize font-medium text-slate-700">{currentResult.report.confidence}</span> · Source: {currentResult.dataSource === 'cjdropshipping_live_plus_gemini' ? 'CJdropshipping Live + Gemini' : 'AI estimate (no live supplier catalog connected)'}
              </div>
              <h2 className="text-xl font-semibold text-slate-900 mt-1">{currentResult.report.productName}</h2>
              <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">{currentResult.report.summary}</p>
            </div>
            <div className="flex items-center gap-5 shrink-0">
              <div className="text-right">
                <div className="text-xs text-slate-500">Transparent Score</div>
                <div className="text-3xl font-semibold text-violet-700 font-mono tabular-nums">
                  {currentResult.report.totalScore}/100
                </div>
              </div>
              <button
                type="button"
                onClick={handleImportCurrent}
                className="px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Import Draft
              </button>
            </div>
          </div>

          {currentResult.dataSource !== 'cjdropshipping_live_plus_gemini' && (
            <div className="flex items-start gap-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                No live CJdropshipping catalog key is configured on the server. All cost, shipping, and scoring inputs below are marked unverified and must be checked against real supplier quotes before importing to the storefront.
              </span>
            </div>
          )}

          {/* Score Breakdown Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Criterion</th>
                  <th className="py-2 px-4 font-medium text-right">Score</th>
                  <th className="py-2 px-4 font-medium">Verification</th>
                  <th className="py-2 pl-4 font-medium">Evidence & Assumptions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {currentResult.report.scoreBreakdown.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-3 pr-4 font-medium text-slate-800 whitespace-nowrap">{row.criterion}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {row.points} / {row.maxPoints}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {row.verified ? (
                        <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Estimate</span>
                      )}
                    </td>
                    <td className="py-3 pl-4 text-slate-600">{row.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {profitPreview && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-4 border-t border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Est. Retail Price</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900">{formatMoney(profitPreview.revenueUsd)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Supplier Cost</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900">{formatMoney(profitPreview.supplierCostUsd)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Shipping</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900">{formatMoney(profitPreview.shippingCostUsd)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Net Profit</div>
                <div className={`text-base font-semibold font-mono tabular-nums ${profitPreview.netProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                  {formatMoney(profitPreview.netProfitUsd)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Margin</div>
                <div className="text-base font-semibold font-mono tabular-nums text-slate-900">{profitPreview.profitMarginPct}%</div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Organic Marketing Angles</h3>
              <ul className="space-y-1.5 text-sm text-slate-600 list-disc pl-5">
                {currentResult.report.marketingAngles.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">Risks & Pre-Launch Checks</h3>
              <ul className="space-y-1.5 text-sm text-slate-600 list-disc pl-5">
                {currentResult.report.risksAndChecks.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Saved Reports History */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Saved Research Reports</h2>
        {researchReports.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No saved research reports yet. Run a query above to evaluate a product opportunity.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Product</th>
                  <th className="py-2 px-4 font-medium">Source</th>
                  <th className="py-2 px-4 font-medium">Confidence</th>
                  <th className="py-2 px-4 font-medium text-right">Score</th>
                  <th className="py-2 pl-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {researchReports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900">{rep.productName}</div>
                      <div className="text-xs text-slate-500">{rep.query}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {rep.dataSource === 'cjdropshipping_live_plus_gemini' ? 'CJ Live + AI' : 'AI Estimate'}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-700">{rep.confidence}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-violet-700">
                      {rep.totalScore}/100
                    </td>
                    <td className="py-3 pl-4 text-right text-xs text-slate-600">
                      {rep.imported ? 'Imported to catalog' : 'Saved'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
