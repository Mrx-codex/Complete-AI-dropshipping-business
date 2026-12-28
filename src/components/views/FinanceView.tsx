import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Plus } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatMoney } from '../../lib/economics';
import type { LedgerEntry } from '../../types/domain';

export function FinanceView() {
  const { ledgerEntries, suppliers, addLedgerEntry } = useWorkspace();
  const [entryType, setEntryType] = useState<LedgerEntry['entryType']>('operating_cost');
  const [amountUsd, setAmountUsd] = useState('');
  const [description, setDescription] = useState('');
  const [isEstimated, setIsEstimated] = useState(false);

  const summary = useMemo(() => {
    const compute = (rows: LedgerEntry[]) => {
      const sum = (t: LedgerEntry['entryType']) => rows.filter((r) => r.entryType === t).reduce((s, r) => s + r.amountUsd, 0);
      const revenue = sum('revenue');
      const supplier = sum('supplier_cost');
      const shipping = sum('shipping');
      const fees = sum('payment_fee');
      const refunds = sum('refund');
      const taxes = sum('tax');
      const operating = sum('operating_cost');
      const net = revenue - supplier - shipping - fees - refunds - taxes - operating;
      return { revenue, supplier, shipping, fees, refunds, taxes, operating, net };
    };
    return {
      actual: compute(ledgerEntries.filter((e) => !e.isEstimated)),
      estimated: compute(ledgerEntries.filter((e) => e.isEstimated)),
      supplierBalance: suppliers.reduce((s, sup) => s + sup.balanceUsd, 0),
    };
  }, [ledgerEntries, suppliers]);

  const barData = [
    { name: 'Revenue', actual: summary.actual.revenue, estimated: summary.estimated.revenue },
    { name: 'Supplier', actual: summary.actual.supplier, estimated: summary.estimated.supplier },
    { name: 'Shipping', actual: summary.actual.shipping, estimated: summary.estimated.shipping },
    { name: 'Fees/Refunds', actual: summary.actual.fees + summary.actual.refunds, estimated: summary.estimated.fees + summary.estimated.refunds },
    { name: 'Net Profit', actual: summary.actual.net, estimated: summary.estimated.net },
  ];

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amountUsd);
    if (!Number.isFinite(num) || num <= 0 || !description.trim()) return;
    await addLedgerEntry({
      entryType,
      amountUsd: num,
      description: description.trim(),
      isEstimated,
      isDemo: false,
      entryDate: new Date().toISOString().slice(0, 10),
    });
    setAmountUsd('');
    setDescription('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Financial Ledger</h1>
        <p className="text-sm text-slate-500 mt-1">
          Revenue − Supplier Cost − Shipping − Payment Fees − Refunds − Taxes − Operating Costs = Net Profit
        </p>
      </div>

      {/* Actual vs Estimated Split */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Actual Gross Revenue</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">{formatMoney(summary.actual.revenue)}</div>
          <div className="text-xs text-slate-500 mt-1">Pending / Estimated: <span className="font-mono">{formatMoney(summary.estimated.revenue)}</span></div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Actual Expenses & Fees</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {formatMoney(summary.actual.supplier + summary.actual.shipping + summary.actual.fees + summary.actual.refunds + summary.actual.taxes + summary.actual.operating)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Refunds: <span className="font-mono">{formatMoney(summary.actual.refunds)}</span></div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Actual Net Profit</div>
          <div className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${summary.actual.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
            {formatMoney(summary.actual.net)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Estimated Net: <span className="font-mono">{formatMoney(summary.estimated.net)}</span></div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Recorded Supplier Balance</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">{formatMoney(summary.supplierBalance)}</div>
          <div className="text-xs text-slate-500 mt-1">Manual top-ups only</div>
        </div>
      </div>

      {/* Chart + Add Entry */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-4">Actual vs Estimated Breakdown</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} tickFormatter={(v) => `$${v}`} />
                <Tooltip formatter={(value: unknown) => formatMoney(Number(value))} />
                <Bar dataKey="actual" name="Actual" fill="#6d28d9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="estimated" name="Estimated" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <form onSubmit={handleAdd} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Record Ledger Entry</h2>
          <select
            value={entryType}
            onChange={(e) => setEntryType(e.target.value as LedgerEntry['entryType'])}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          >
            <option value="revenue">Revenue</option>
            <option value="supplier_cost">Supplier Cost</option>
            <option value="shipping">Shipping</option>
            <option value="payment_fee">Payment Fee</option>
            <option value="refund">Refund</option>
            <option value="tax">Tax</option>
            <option value="operating_cost">Operating Cost</option>
          </select>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={amountUsd}
            onChange={(e) => setAmountUsd(e.target.value)}
            placeholder="Amount (USD)"
            className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
          />
          <input
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={isEstimated}
              onChange={(e) => setIsEstimated(e.target.checked)}
              className="accent-violet-700"
            />
            Mark as Estimated (keep separate from verified Actual ledger)
          </label>
          <button
            type="submit"
            className="w-full py-2.5 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Entry
          </button>
        </form>
      </div>

      {/* Entries Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Ledger Entries (Append-Only)</h2>
        {ledgerEntries.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No ledger entries yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 px-4 font-medium">Type</th>
                  <th className="py-2 px-4 font-medium">Basis</th>
                  <th className="py-2 px-4 font-medium">Description</th>
                  <th className="py-2 pl-4 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledgerEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{entry.entryDate}</td>
                    <td className="py-2.5 px-4 text-xs capitalize text-slate-800">{entry.entryType.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 text-xs">
                      <span className={entry.isEstimated ? 'text-amber-700' : 'text-emerald-700 font-medium'}>
                        {entry.isEstimated ? 'Estimated' : 'Actual'}{entry.isDemo ? ' · Demo' : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{entry.description}</td>
                    <td className="py-2.5 pl-4 text-right font-mono tabular-nums text-slate-900">
                      {entry.entryType === 'revenue' ? '+' : '-'}{formatMoney(entry.amountUsd)}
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
