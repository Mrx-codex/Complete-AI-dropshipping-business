import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatMoney } from '../../lib/economics';
import type { NavSection } from '../../types/domain';

export function OverviewView({ onNavigate }: { onNavigate: (section: NavSection) => void }) {
  const {
    products,
    orders,
    ledgerEntries,
    integrations,
    settings,
    seedDemoWorkspace,
    loadingData,
  } = useWorkspace();

  const metrics = useMemo(() => {
    const actual = ledgerEntries.filter((e) => !e.isEstimated);
    const estimated = ledgerEntries.filter((e) => e.isEstimated);

    const sumType = (rows: typeof ledgerEntries, type: string) =>
      rows.filter((r) => r.entryType === type).reduce((acc, r) => acc + r.amountUsd, 0);

    const actualRevenue = sumType(actual, 'revenue');
    const actualExpenses =
      sumType(actual, 'supplier_cost') +
      sumType(actual, 'shipping') +
      sumType(actual, 'payment_fee') +
      sumType(actual, 'refund') +
      sumType(actual, 'tax') +
      sumType(actual, 'operating_cost');

    const estimatedRevenue = sumType(estimated, 'revenue');
    const pendingProducts = products.filter((p) => p.approvalStatus === 'pending_approval').length;
    const awaitingApprovalOrders = orders.filter(
      (o) => o.fulfillmentStatus === 'awaiting_approval' || o.fulfillmentStatus === 'paused_spending_limit'
    ).length;
    const connectedIntegrations = integrations.filter((i) => i.configured).length;
    const demoRecords = products.filter((p) => p.isDemo).length + orders.filter((o) => o.isDemo).length;

    return {
      actualRevenue,
      actualNetProfit: actualRevenue - actualExpenses,
      estimatedRevenue,
      pendingProducts,
      awaitingApprovalOrders,
      connectedIntegrations,
      totalIntegrations: integrations.length || 6,
      demoRecords,
    };
  }, [integrations, ledgerEntries, orders, products]);

  const chartData = useMemo(() => {
    const byDate = new Map<string, { date: string; actualRevenue: number; estimatedRevenue: number; expenses: number }>();
    for (const entry of ledgerEntries) {
      const key = entry.entryDate || 'Unknown';
      const current = byDate.get(key) || { date: key, actualRevenue: 0, estimatedRevenue: 0, expenses: 0 };
      if (entry.entryType === 'revenue') {
        if (entry.isEstimated) current.estimatedRevenue += entry.amountUsd;
        else current.actualRevenue += entry.amountUsd;
      } else {
        current.expenses += entry.amountUsd;
      }
      byDate.set(key, current);
    }
    return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [ledgerEntries]);

  const isEmpty = products.length === 0 && orders.length === 0 && ledgerEntries.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Operations Overview
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tunisia to USA & Europe · Supplier-fulfilled · Human approval required by default
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {isEmpty && (
            <button
              type="button"
              onClick={seedDemoWorkspace}
              disabled={loadingData}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              Load Demo Data
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-violet-700 text-white hover:bg-violet-800 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Research Product
          </button>
        </div>
      </div>

      {metrics.demoRecords > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5 text-sm text-amber-900">
            <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              <strong>Demo Mode records present ({metrics.demoRecords})</strong> — Not live business sales. Real orders and payments require live CJdropshipping and Konnect credentials.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className="text-xs font-semibold text-amber-900 underline whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            Check Live Diagnostics
          </button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Actual Verified Revenue</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
            {formatMoney(metrics.actualRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            Estimated pending: <span className="font-mono tabular-nums">{formatMoney(metrics.estimatedRevenue)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Actual Net Profit</div>
          <div
            className={`text-2xl font-semibold mt-1.5 font-mono tabular-nums ${
              metrics.actualNetProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatMoney(metrics.actualNetProfit)}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            After COGS, shipping, fees & refunds
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Pending Approvals</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
            {metrics.pendingProducts + metrics.awaitingApprovalOrders}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            {metrics.pendingProducts} products · {metrics.awaitingApprovalOrders} orders
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Server Integrations Configured</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1.5 font-mono tabular-nums">
            {metrics.connectedIntegrations} / {metrics.totalIntegrations}
          </div>
          <div className="text-xs text-slate-500 mt-2">
            Spending cap: <span className="font-mono tabular-nums">{formatMoney(settings?.maxDailySpendingUsd ?? 150)}</span>/day
          </div>
        </div>
      </div>

      {/* Main Analytics Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Revenue & Expense Ledger</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Actual verified figures separated from estimated entries
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-medium text-violet-700 hover:text-violet-900 flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              Open Ledger
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {chartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-lg p-6">
              <p className="text-sm font-medium text-slate-700">No ledger entries recorded yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                Add verified transactions in Finance or load the clearly labeled demo dataset to inspect analytics.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    formatter={(value: unknown) => formatMoney(Number(value))}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: 'none',
                      borderRadius: '8px',
                      color: '#fff',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="actualRevenue"
                    name="Actual Revenue"
                    stroke="#6d28d9"
                    fill="#ede9fe"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="estimatedRevenue"
                    name="Estimated Revenue"
                    stroke="#0284c7"
                    fill="#e0f2fe"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="#dc2626"
                    fill="#fee2e2"
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Readiness Checklist */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900">Live Launch Readiness</h2>
            <span className="text-xs font-mono text-slate-500">Not live yet</span>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {integrations.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-800 truncate">{item.name}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {item.configured ? `Mode: ${item.mode}` : `Missing: ${item.missingEnvVars.join(', ')}`}
                  </div>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1 ${
                    item.configured ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {item.configured && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {item.configured ? 'Configured' : 'Disconnected'}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('integrations')}
            className="mt-4 w-full py-2 text-sm font-medium border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Inspect API Diagnostics
          </button>
        </div>
      </div>

      {/* Approval Queue Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold text-slate-900">Action Queue</h2>
          <span className="text-xs text-slate-500">Human confirmation enforced</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          <button
            type="button"
            onClick={() => onNavigate('catalog')}
            className="text-left py-2 md:pr-4 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <div className="text-xs text-slate-500">Product Catalog</div>
            <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {metrics.pendingProducts} awaiting approval
            </div>
            <div className="text-xs text-violet-700 mt-1">Review & publish to store →</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('fulfillment')}
            className="text-left py-2 md:px-4 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <div className="text-xs text-slate-500">Supplier Fulfillment</div>
            <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {metrics.awaitingApprovalOrders} orders held
            </div>
            <div className="text-xs text-violet-700 mt-1">Inspect 8-point safety gate →</div>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('storefront')}
            className="text-left py-2 md:pl-4 hover:opacity-80 transition-opacity cursor-pointer"
          >
            <div className="text-xs text-slate-500">Independent Storefront</div>
            <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {products.filter((p) => p.published).length} published SKUs
            </div>
            <div className="text-xs text-violet-700 mt-1">Preview live customer store →</div>
          </button>
        </div>
      </div>
    </div>
  );
}
