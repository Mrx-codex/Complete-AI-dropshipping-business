import React, { useState } from 'react';
import { CheckCircle2, Plus, Search, Truck } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';
import { formatMoney } from '../../lib/economics';

interface CjSearchResult {
  supplierProductId: string;
  name: string;
  category: string;
  imageUrl: string;
  sellPriceUsd: number;
  variantsCount: number;
}

export function SuppliersView() {
  const { suppliers, upsertSupplier, integrations, upsertProduct, settings, showToast } = useWorkspace();
  const cjIntegration = integrations.find((i) => i.id === 'cjdropshipping');
  const cjConfigured = Boolean(cjIntegration?.configured);

  const [cjQuery, setCjQuery] = useState('');
  const [cjLoading, setCjLoading] = useState(false);
  const [cjError, setCjError] = useState<string | null>(null);
  const [cjResults, setCjResults] = useState<CjSearchResult[]>([]);

  const [newName, setNewName] = useState('');
  const [newRegions, setNewRegions] = useState('USA, Europe');
  const [newLead, setNewLead] = useState('7-14 days');
  const [newType, setNewType] = useState<'cjdropshipping' | 'custom_api' | 'manual'>('manual');
  const [showAdd, setShowAdd] = useState(false);

  const handleCjSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cjQuery.trim()) return;
    setCjLoading(true);
    setCjError(null);
    try {
      const res = await apiFetch<{ products: CjSearchResult[] }>(
        `/api/suppliers/cj/search?q=${encodeURIComponent(cjQuery.trim())}`
      );
      setCjResults(res.products || []);
    } catch (err) {
      setCjError(err instanceof Error ? err.message : 'CJdropshipping search failed.');
    } finally {
      setCjLoading(false);
    }
  };

  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2) return;
    await upsertSupplier({
      name: newName.trim(),
      providerType: newType,
      status: newType === 'cjdropshipping' && cjConfigured ? 'connected' : 'pending_credentials',
      allowed: false,
      regions: newRegions.trim(),
      avgLeadDays: newLead.trim(),
      balanceUsd: 0,
      notes: 'Added via Supplier Connector abstraction layer. Enable "Allowed" only after verifying terms.',
    });
    setNewName('');
    setShowAdd(false);
  };

  const handleImportCj = async (item: CjSearchResult) => {
    const suggestedPrice = Math.max(19, Math.round(item.sellPriceUsd * 2.7 * 100) / 100);
    await upsertProduct({
      title: item.name,
      description: 'Imported from CJdropshipping official API. Enrich SEO description before approving.',
      category: item.category || 'General',
      supplierName: 'CJdropshipping',
      supplierProductId: item.supplierProductId,
      imageUrl: item.imageUrl,
      supplierCostUsd: item.sellPriceUsd,
      shippingCostUsd: 6.5,
      priceUsd: suggestedPrice,
      priceEur: Math.round(suggestedPrice * (settings?.eurPerUsd ?? 0.92) * 100) / 100,
      stockQuantity: 0,
      approvalStatus: 'pending_approval',
      published: false,
      isDemo: false,
      variantsSummary: `${item.variantsCount} supplier variant(s) — verify stock & freight quote`,
    });
    showToast('success', 'Imported CJ item to catalog (pending stock & freight verification).');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Suppliers & CJdropshipping</h1>
          <p className="text-sm text-slate-500 mt-1">
            Official supplier connector abstraction layer · Never submits orders without live inventory, price & shipping checks
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg flex items-center gap-2 whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Supplier
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAddSupplier} className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Supplier name"
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            required
          />
          <select
            value={newType}
            onChange={(e) => setNewType(e.target.value as 'cjdropshipping' | 'custom_api' | 'manual')}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
          >
            <option value="cjdropshipping">CJdropshipping API</option>
            <option value="custom_api">Custom Supplier API</option>
            <option value="manual">Manual Wholesale</option>
          </select>
          <input
            type="text"
            value={newRegions}
            onChange={(e) => setNewRegions(e.target.value)}
            placeholder="Ship-to regions"
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={newLead}
              onChange={(e) => setNewLead(e.target.value)}
              placeholder="Lead time"
              className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-violet-700 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* CJdropshipping Official Connector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Truck className="w-5 h-5 text-violet-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">CJdropshipping Live Catalog Search</h2>
              <p className="text-xs text-slate-500">Official v2.0 API proxied through Node.js backend</p>
            </div>
          </div>
          <span className={`text-xs font-medium ${cjConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
            {cjConfigured ? 'Connected (CJ_API_KEY present)' : 'Disconnected — CJ_API_KEY not set'}
          </span>
        </div>

        <form onSubmit={handleCjSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cjQuery}
              onChange={(e) => setCjQuery(e.target.value)}
              placeholder="Search live CJdropshipping SKU catalog (e.g. desk lamp, diffuser)"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
          <button
            type="submit"
            disabled={cjLoading || !cjConfigured}
            className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {cjLoading ? 'Searching…' : 'Search CJ API'}
          </button>
        </form>

        {!cjConfigured && (
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
            To query live supplier stock, variants, and freight rates, add <span className="font-mono">CJ_API_KEY</span> (from your CJdropshipping developer account) in <strong>Settings → Secrets</strong>. We never simulate live CJ inventory.
          </p>
        )}

        {cjError && (
          <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {cjError}
          </div>
        )}

        {cjResults.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {cjResults.map((item) => (
              <div key={item.supplierProductId} className="border border-slate-200 rounded-lg p-3.5 flex flex-col gap-2">
                <div className="text-xs text-slate-500 font-mono">{item.supplierProductId}</div>
                <div className="text-sm font-medium text-slate-900 line-clamp-2">{item.name}</div>
                <div className="text-xs text-slate-500">{item.category} · {item.variantsCount} variants</div>
                <div className="mt-auto pt-2 flex items-center justify-between">
                  <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                    {formatMoney(item.sellPriceUsd)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleImportCj(item)}
                    className="text-xs font-medium text-violet-700 hover:text-violet-900 cursor-pointer"
                  >
                    Import Draft →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Supplier Registry Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Registered Suppliers & Spending Allowlist</h2>
        {suppliers.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No suppliers registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Supplier</th>
                  <th className="py-2 px-4 font-medium">Connector</th>
                  <th className="py-2 px-4 font-medium">Regions / Lead Time</th>
                  <th className="py-2 px-4 font-medium text-right">Balance</th>
                  <th className="py-2 pl-4 font-medium text-right">Allowlist</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((sup) => (
                  <tr key={sup.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900">{sup.name}</div>
                      {sup.notes && <div className="text-xs text-slate-500 max-w-md truncate">{sup.notes}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 capitalize">{sup.providerType.replace('_', ' ')}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {sup.regions || '—'} · {sup.avgLeadDays || 'TBD'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatMoney(sup.balanceUsd)}
                    </td>
                    <td className="py-3 pl-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          upsertSupplier(
                            {
                              name: sup.name,
                              providerType: sup.providerType,
                              status: sup.status,
                              allowed: !sup.allowed,
                              regions: sup.regions,
                              avgLeadDays: sup.avgLeadDays,
                              balanceUsd: sup.balanceUsd,
                              notes: sup.notes,
                            },
                            sup.id
                          )
                        }
                        className={`text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                          sup.allowed ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {sup.allowed && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {sup.allowed ? 'Allowed' : 'Blocked'}
                      </button>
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
