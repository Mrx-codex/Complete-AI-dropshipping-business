import React, { useMemo, useState } from 'react';
import { MessageSquare, ShieldAlert, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';
import { STORE_POLICIES_TEXT } from '../../lib/demoData';

export function CustomersView() {
  const { orders, supportTickets, addSupportTicket, updateSupportTicket, showToast } = useWorkspace();

  const [customerName, setCustomerName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);

  const customers = useMemo(() => {
    const map = new Map<string, { name: string; email: string; country: string; orderCount: number; totalUsd: number }>();
    for (const ord of orders) {
      const key = ord.customerEmail;
      const existing = map.get(key) || {
        name: ord.customerName,
        email: ord.customerEmail,
        country: ord.destinationCountry,
        orderCount: 0,
        totalUsd: 0,
      };
      existing.orderCount += 1;
      existing.totalUsd += ord.totalRevenueUsd;
      map.set(key, existing);
    }
    return Array.from(map.values());
  }, [orders]);

  const handleDraftSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !question.trim()) return;
    setLoading(true);
    try {
      const matchedOrder = orderNumber.trim()
        ? orders.find((o) => o.orderNumber.toLowerCase() === orderNumber.trim().toLowerCase()) || null
        : null;
      const res = await apiFetch<{ reply: string; shouldEscalate: boolean; escalationReason: string }>(
        '/api/ai/support',
        {
          method: 'POST',
          body: JSON.stringify({
            customerName: customerName.trim(),
            question: question.trim(),
            orderContext: matchedOrder
              ? {
                  orderNumber: matchedOrder.orderNumber,
                  productTitle: matchedOrder.productTitle,
                  paymentStatus: matchedOrder.paymentStatus,
                  fulfillmentStatus: matchedOrder.fulfillmentStatus,
                  trackingNumber: matchedOrder.trackingNumber,
                  destinationCountry: matchedOrder.destinationCountry,
                }
              : null,
            storePolicies: STORE_POLICIES_TEXT,
          }),
        }
      );
      await addSupportTicket({
        customerName: customerName.trim(),
        orderNumber: orderNumber.trim(),
        question: question.trim(),
        aiDraftReply: res.reply,
        status: res.shouldEscalate ? 'escalated' : 'draft_ready',
      });
      setCustomerName('');
      setOrderNumber('');
      setQuestion('');
      showToast(
        res.shouldEscalate ? 'info' : 'success',
        res.shouldEscalate
          ? `Escalated for human review: ${res.escalationReason}`
          : 'AI support reply drafted using verified records only.'
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Support draft failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Customers & AI Support</h1>
        <p className="text-sm text-slate-500 mt-1">
          PII strictly isolated by owner security rules · AI never invents tracking numbers or unconfirmed delivery dates
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Customer Directory */}
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-slate-900 mb-3">Customer Directory</h2>
          {customers.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No customer records yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {customers.map((c) => (
                <div key={c.email} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{c.name}</div>
                    <div className="text-xs text-slate-500 truncate">{c.email} · {c.country}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-mono tabular-nums font-medium text-slate-900">${c.totalUsd.toFixed(2)}</div>
                    <div className="text-xs text-slate-500">{c.orderCount} order(s)</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Support Assistant */}
        <form onSubmit={handleDraftSupport} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-violet-700" />
            <h2 className="text-base font-semibold text-slate-900">Draft Support Response (Gemini)</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Customer name"
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="Order number (optional)"
              className="px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <textarea
            required
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Paste customer message (shipping status, return request, product question)…"
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Drafting…' : 'Draft Grounded Reply'}
          </button>
        </form>
      </div>

      {/* Tickets */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Support Queue & Escalations</h2>
        {supportTickets.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No support threads logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {supportTickets.map((t) => (
              <div key={t.id} className="py-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {t.customerName} {t.orderNumber ? `· ${t.orderNumber}` : ''}
                  </div>
                  <span className={`text-xs font-medium inline-flex items-center gap-1 ${t.status === 'escalated' ? 'text-amber-700' : t.status === 'resolved' ? 'text-emerald-700' : 'text-slate-600'}`}>
                    {t.status === 'escalated' && <ShieldAlert className="w-3.5 h-3.5" />}
                    {t.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-slate-600"><strong>Customer:</strong> {t.question}</p>
                {t.aiDraftReply && (
                  <p className="text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <strong>Draft Reply (Review before sending):</strong> {t.aiDraftReply}
                  </p>
                )}
                {t.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => updateSupportTicket(t.id, { aiDraftReply: t.aiDraftReply, status: 'resolved' })}
                    className="text-xs font-medium text-violet-700 hover:underline cursor-pointer"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
