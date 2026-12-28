import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Globe, Search, Sparkles, Trash2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';
import { calculateProfit, formatMoney } from '../../lib/economics';
import { ProductImage } from '../ui/ProductImage';
import type { Product } from '../../types/domain';

export function CatalogView() {
  const { products, settings, upsertProduct, publishProductToStore, deleteProduct, showToast } = useWorkspace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Product['approvalStatus']>('all');
  const [enrichingId, setEnrichingId] = useState<string | null>(null);

  // Profit calculator state
  const [calcPrice, setCalcPrice] = useState(49);
  const [calcCost, setCalcCost] = useState(14.5);
  const [calcShip, setCalcShip] = useState(7.2);
  const [calcFeePct, setCalcFeePct] = useState(3.5);
  const [calcRefundPct, setCalcRefundPct] = useState(4);
  const [calcTaxPct, setCalcTaxPct] = useState(0);

  const calc = useMemo(
    () =>
      calculateProfit({
        sellingPriceUsd: calcPrice,
        supplierCostUsd: calcCost,
        shippingCostUsd: calcShip,
        paymentFeePct: calcFeePct,
        refundReservePct: calcRefundPct,
        taxPct: calcTaxPct,
      }),
    [calcCost, calcFeePct, calcPrice, calcRefundPct, calcShip, calcTaxPct]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchesStatus = statusFilter === 'all' || p.approvalStatus === statusFilter;
      const matchesText =
        !q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return matchesStatus && matchesText;
    });
  }, [products, search, statusFilter]);

  const handleEnrich = async (product: Product) => {
    setEnrichingId(product.id);
    try {
      const res = await apiFetch<{
        enriched: {
          title: string;
          description: string;
          seoTitle: string;
          seoDescription: string;
          category: string;
          recommendedPriceUsd: number;
          variantsSummary: string;
        };
      }>('/api/ai/enrich-product', {
        method: 'POST',
        body: JSON.stringify({
          title: product.title,
          category: product.category,
          supplierCostUsd: product.supplierCostUsd,
          shippingCostUsd: product.shippingCostUsd,
          notes: product.variantsSummary,
        }),
      });
      const e = res.enriched;
      const eurRate = settings?.eurPerUsd ?? 0.92;
      await upsertProduct(
        {
          ...product,
          title: e.title,
          description: e.description,
          seoTitle: e.seoTitle,
          seoDescription: e.seoDescription,
          category: e.category,
          priceUsd: e.recommendedPriceUsd,
          priceEur: Math.round(e.recommendedPriceUsd * eurRate * 100) / 100,
          variantsSummary: e.variantsSummary,
        },
        product.id
      );
      showToast('success', 'SEO copy and recommended pricing generated via Gemini.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'AI enrichment failed.');
    } finally {
      setEnrichingId(null);
    }
  };

  const handleApprove = async (product: Product) => {
    await upsertProduct({ ...product, approvalStatus: 'approved' }, product.id);
    showToast('success', 'Product approved. You can now publish it to the Online Store.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Product Catalog & Profit Calculator</h1>
        <p className="text-sm text-slate-500 mt-1">
          Approval is required before publication · Supplier costs stay private and never appear in the public storefront
        </p>
      </div>

      {/* Interactive Profit Calculator */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Calculator className="w-4 h-4 text-violet-700" />
          <h2 className="text-base font-semibold text-slate-900">Unit Economics Calculator</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Retail Price ($)', value: calcPrice, set: setCalcPrice },
            { label: 'Supplier Cost ($)', value: calcCost, set: setCalcCost },
            { label: 'Shipping ($)', value: calcShip, set: setCalcShip },
            { label: 'Payment Fee (%)', value: calcFeePct, set: setCalcFeePct },
            { label: 'Refund Reserve (%)', value: calcRefundPct, set: setCalcRefundPct },
            { label: 'Taxes (%)', value: calcTaxPct, set: setCalcTaxPct },
          ].map((field) => (
            <label key={field.label} className="block">
              <span className="text-xs text-slate-500">{field.label}</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={field.value}
                onChange={(e) => field.set(Number(e.target.value) || 0)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Payment Fees + Refund Reserve</div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-800">
              {formatMoney(calc.paymentFeesUsd + calc.refundReserveUsd + calc.taxUsd)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Net Profit per Unit</div>
            <div className={`text-lg font-semibold font-mono tabular-nums ${calc.netProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
              {formatMoney(calc.netProfitUsd)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Net Margin / ROI</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {calc.profitMarginPct}% · {calc.roiPct}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Break-Even ROAS</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {calc.breakevenRoas ? `${calc.breakevenRoas}x` : 'N/A'}
            </div>
          </div>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products or categories…"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['all', 'pending_approval', 'approved', 'draft'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? 'All' : st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No products match your filter. Import products from AI Product Research or CJdropshipping.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Product</th>
                  <th className="py-2 px-3 font-medium text-right">Cost + Ship</th>
                  <th className="py-2 px-3 font-medium text-right">USD / EUR</th>
                  <th className="py-2 px-3 font-medium text-right">Est. Net Profit</th>
                  <th className="py-2 px-3 font-medium">Approval</th>
                  <th className="py-2 pl-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((product) => {
                  const econ = calculateProfit({
                    sellingPriceUsd: product.priceUsd,
                    supplierCostUsd: product.supplierCostUsd,
                    shippingCostUsd: product.shippingCostUsd,
                    paymentFeePct: product.paymentFeePct,
                    refundReservePct: product.refundReservePct,
                    taxPct: product.taxPct,
                  });
                  return (
                    <tr key={product.id} className="hover:bg-slate-50 align-middle">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <ProductImage
                            src={product.imageUrl}
                            alt={product.title}
                            className="w-12 h-10 rounded-md object-cover shrink-0 border border-slate-200"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate max-w-[240px]">
                              {product.title}
                            </div>
                            <div className="text-xs text-slate-500">
                              {product.category}
                              {product.isDemo ? ' · Demo' : ''}
                              {product.score ? ` · Score ${product.score}/100` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatMoney(product.supplierCostUsd + product.shippingCostUsd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatMoney(product.priceUsd)} / {formatMoney(product.priceEur, 'EUR')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className={econ.netProfitUsd >= 0 ? 'text-emerald-700 font-medium' : 'text-red-600 font-medium'}>
                          {formatMoney(econ.netProfitUsd)}
                        </span>
                        <div className="text-xs text-slate-500">{econ.profitMarginPct}%</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        {product.approvalStatus === 'approved' ? (
                          <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {product.published ? 'Published' : 'Approved'}
                          </span>
                        ) : (
                          <span className="text-amber-700 capitalize">{product.approvalStatus.replace('_', ' ')}</span>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEnrich(product)}
                            disabled={enrichingId === product.id}
                            title="Enrich SEO copy with Gemini"
                            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {enrichingId === product.id ? 'Writing…' : 'AI SEO'}
                          </button>
                          {product.approvalStatus !== 'approved' ? (
                            <button
                              type="button"
                              onClick={() => handleApprove(product)}
                              className="px-2.5 py-1.5 text-xs font-medium bg-violet-700 text-white rounded-md hover:bg-violet-800 cursor-pointer"
                            >
                              Approve
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => publishProductToStore(product, !product.published)}
                              className="px-2.5 py-1.5 text-xs font-medium border border-violet-300 text-violet-800 rounded-md hover:bg-violet-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              {product.published ? 'Unpublish' : 'Publish'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteProduct(product.id)}
                            aria-label={`Delete ${product.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
