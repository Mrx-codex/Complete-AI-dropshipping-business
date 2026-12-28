import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Pause, Play, RefreshCw, ShieldCheck } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';

const WORKFLOWS = [
  { name: 'Daily Product Research Check', cadence: 'daily' as const },
  { name: 'Daily Supplier Stock & Price Sync', cadence: 'daily' as const },
  { name: 'Daily Organic Content Ideas', cadence: 'daily' as const },
  { name: 'Daily Order Monitoring', cadence: 'daily' as const },
  { name: 'Weekly Product Performance Report', cadence: 'weekly' as const },
  { name: 'Weekly Supplier & Profit Analysis', cadence: 'weekly' as const },
];

export function AutomationsView() {
  const { settings, saveSettings, automationRuns, addAutomationRun, integrations, showToast } = useWorkspace();

  const handleRunNow = async (wf: { name: string; cadence: 'daily' | 'weekly' }) => {
    if (settings?.automationsPaused) {
      await addAutomationRun({
        workflowName: wf.name,
        cadence: wf.cadence,
        status: 'paused',
        summary: 'Skipped because automations are paused globally by owner.',
      });
      showToast('info', 'Automations are paused.');
      return;
    }
    const needsCj = wf.name.includes('Supplier') || wf.name.includes('Order');
    const cjReady = integrations.some((i) => i.id === 'cjdropshipping' && i.configured);
    if (needsCj && !cjReady) {
      await addAutomationRun({
        workflowName: wf.name,
        cadence: wf.cadence,
        status: 'skipped_unconfigured',
        summary: 'Honest skip: CJ_API_KEY is not configured yet. No fake supplier checks executed.',
      });
      showToast('info', 'Recorded skipped run — CJ_API_KEY required for live supplier sync.');
      return;
    }
    await addAutomationRun({
      workflowName: wf.name,
      cadence: wf.cadence,
      status: 'completed',
      summary: 'Manual trigger logged. Ready for Cloud Scheduler binding in production deployment.',
    });
    showToast('success', `Workflow "${wf.name}" logged.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Automations</h1>
          <p className="text-sm text-slate-500 mt-1">
            Daily & weekly workflows with global pause control and honest execution logs
          </p>
        </div>
        <button
          type="button"
          onClick={() => saveSettings({ automationsPaused: !settings?.automationsPaused })}
          className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          {settings?.automationsPaused ? <Play className="w-4 h-4 text-emerald-700" /> : <Pause className="w-4 h-4 text-amber-700" />}
          {settings?.automationsPaused ? 'Resume Automations' : 'Pause All Automations'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {WORKFLOWS.map((wf) => (
          <div key={wf.name} className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900">{wf.name}</div>
              <div className="text-xs text-slate-500 capitalize mt-0.5">
                {wf.cadence} schedule · {settings?.automationsPaused ? 'Paused' : 'Active'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleRunNow(wf)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              Run Check
            </button>
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-3">Execution History</h2>
        {automationRuns.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No workflow executions logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {automationRuns.map((run) => (
              <div key={run.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-medium text-slate-900">{run.workflowName}</div>
                  <div className="text-xs text-slate-500">{run.summary}</div>
                </div>
                <span className="text-xs font-medium capitalize text-slate-600 whitespace-nowrap">
                  {run.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function IntegrationsView() {
  const { integrations, refreshIntegrations, showToast } = useWorkspace();
  const [testingId, setTestingId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/integrations/test', {
        method: 'POST',
        body: JSON.stringify({ integrationId: id }),
      });
      setResults((prev) => ({ ...prev, [id]: { ok: res.ok, message: res.message } }));
      showToast(res.ok ? 'success' : 'info', res.message);
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [id]: { ok: false, message: err instanceof Error ? err.message : 'Test failed' },
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Integrations & API Diagnostics</h1>
          <p className="text-sm text-slate-500 mt-1">
            All external API secrets live exclusively in server-side environment variables · Zero keys exposed to browser
          </p>
        </div>
        <button
          type="button"
          onClick={refreshIntegrations}
          className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh Status
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {integrations.map((item) => (
          <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{item.name}</h2>
                <div className="text-xs text-slate-500 capitalize mt-0.5">{item.category} · Mode: {item.mode}</div>
              </div>
              <span className={`text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap ${item.configured ? 'text-emerald-700' : 'text-amber-700'}`}>
                {item.configured && <CheckCircle2 className="w-3.5 h-3.5" />}
                {item.configured ? 'Configured' : 'Disconnected'}
              </span>
            </div>
            <p className="text-xs text-slate-600">{item.notes}</p>
            <div className="text-xs text-slate-500">
              Required server secrets: <span className="font-mono">{item.requiredEnvVars.join(', ')}</span>
            </div>
            {results[item.id] && (
              <div className={`text-xs rounded-lg px-3 py-2 border ${results[item.id].ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                {results[item.id].message}
              </div>
            )}
            <button
              type="button"
              onClick={() => handleTest(item.id)}
              disabled={testingId === item.id}
              className="mt-auto self-start px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              {testingId === item.id ? 'Testing…' : 'Run Diagnostic Test'}
            </button>
          </div>
        ))}
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-xs text-slate-700 space-y-2">
        <div className="font-semibold text-slate-900">Cost & Eligibility Notes (Zero Initial Budget)</div>
        <p>• <strong>Free / zero-cost to start:</strong> Independent built-in storefront, CJdropshipping developer account, Firebase Starter free tier, Gemini free tier (within daily quotas).</p>
        <p>• <strong>Requires merchant approval / eventual cost:</strong> Konnect merchant onboarding (percentage transaction fees), custom domain (~$10–$15/year optional), Shopify (optional paid subscription — not needed), supplier deposit funds to fulfill customer orders before payouts settle.</p>
      </div>
    </div>
  );
}

export function SettingsView() {
  const { settings, saveSettings, auditLogs } = useWorkspace();
  const [form, setForm] = useState(settings);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  if (!form) {
    return <p className="text-sm text-slate-500">Loading spending controls…</p>;
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings({
      maxSupplierOrderCostUsd: Number(form.maxSupplierOrderCostUsd),
      maxDailySpendingUsd: Number(form.maxDailySpendingUsd),
      maxWeeklySpendingUsd: Number(form.maxWeeklySpendingUsd),
      minExpectedProfitUsd: Number(form.minExpectedProfitUsd),
      minProfitMarginPct: Number(form.minProfitMarginPct),
      maxRefundExposureUsd: Number(form.maxRefundExposureUsd),
      requireHumanApproval: Boolean(form.requireHumanApproval),
      demoModeEnabled: Boolean(form.demoModeEnabled),
      defaultDisplayCurrency: form.defaultDisplayCurrency,
      eurPerUsd: Number(form.eurPerUsd),
      storeName: form.storeName,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Settings & Spending Controller</h1>
        <p className="text-sm text-slate-500 mt-1">
          Enforced deterministically in backend code · Immutable audit trail records every change
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Lock className="w-4 h-4 text-violet-700" />
          <h2 className="text-base font-semibold text-slate-900">Independent Spending Limits</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { label: 'Max Supplier Order Cost ($)', key: 'maxSupplierOrderCostUsd' as const },
            { label: 'Max Daily Spending ($)', key: 'maxDailySpendingUsd' as const },
            { label: 'Max Weekly Spending ($)', key: 'maxWeeklySpendingUsd' as const },
            { label: 'Min Expected Profit ($)', key: 'minExpectedProfitUsd' as const },
            { label: 'Min Profit Margin (%)', key: 'minProfitMarginPct' as const },
            { label: 'Max Refund Exposure ($)', key: 'maxRefundExposureUsd' as const },
          ].map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-medium text-slate-600">{f.label}</span>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Storefront Brand Name</span>
            <input
              value={form.storeName}
              onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Default Display Currency</span>
            <select
              value={form.defaultDisplayCurrency}
              onChange={(e) => setForm({ ...form, defaultDisplayCurrency: e.target.value as 'USD' | 'EUR' })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Display EUR per 1 USD</span>
            <input
              type="number"
              step="0.01"
              min="0.5"
              max="2"
              value={form.eurPerUsd}
              onChange={(e) => setForm({ ...form, eurPerUsd: Number(e.target.value) })}
              className="mt-1 w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </label>
        </div>

        <div className="space-y-2.5 pt-2">
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.requireHumanApproval}
              onChange={(e) => setForm({ ...form, requireHumanApproval: e.target.checked })}
              className="accent-violet-700"
            />
            Require explicit human approval before every supplier purchase & refund (Recommended)
          </label>
          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.demoModeEnabled}
              onChange={(e) => setForm({ ...form, demoModeEnabled: e.target.checked })}
              className="accent-violet-700"
            />
            Allow clearly labeled Demo Mode sandbox actions
          </label>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg cursor-pointer"
        >
          Save Spending Controls
        </button>
      </form>

      {/* Immutable Audit Log */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">Immutable Audit Log</h2>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No audit events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 px-3 font-medium">Action</th>
                  <th className="py-2 px-3 font-medium">Actor</th>
                  <th className="py-2 pl-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.slice(0, 25).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 capitalize text-slate-700 whitespace-nowrap">{log.category.replace('_', ' ')}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{log.actorEmail}</td>
                    <td className="py-2.5 pl-3 text-slate-600">{log.details}</td>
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
