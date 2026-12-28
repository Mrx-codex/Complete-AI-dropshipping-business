import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, PauseCircle, ShieldAlert, XCircle } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';
import { createIdempotencyKey, evaluateFulfillmentGate, formatMoney } from '../../lib/economics';
import type { FulfillmentEvaluation, Order } from '../../types/domain';

const ORDER_STEPS = [
  'Order record created',
  'Payment verified server-side',
  'Supplier availability checked',
  'Supplier price recalculated',
  'Shipping freight confirmed',
  'Destination validated',
  'Expected profit checked',
  'Spending limits checked',
  'Owner approval obtained',
  'Supplier order created',
  'Supplier confirmation tracked',
  'Shipment monitored',
  'Customer notified',
];

function RefundConfirmButton({ orderNumber, onConfirm }: { orderNumber: string; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-2">
        <p className="text-xs text-red-900">
          Confirm refund decision for <span className="font-mono">{orderNumber}</span>?
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              onConfirm();
              setConfirming(false);
            }}
            className="flex-1 py-1.5 text-xs font-medium bg-red-600 text-white rounded hover:bg-red-700 cursor-pointer"
          >
            Confirm Refund
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="flex-1 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      className="w-full py-2 text-xs font-medium border border-red-200 text-red-700 rounded-lg hover:bg-red-50 cursor-pointer"
    >
      Record Refund (Human Confirmation)
    </button>
  );
}

export function OrdersView() {
  const { orders, products, suppliers, createOrder, updateOrderState, showToast } = useWorkspace();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || orders[0] || null;

  const handleCreateDemoOrder = async () => {
    const sampleProduct = products[0];
    if (!sampleProduct) {
      showToast('error', 'Import or load a product first before creating a demo order.');
      return;
    }
    const orderNumber = `DEMO-${Date.now().toString().slice(-5)}`;
    const revenue = sampleProduct.priceUsd;
    const fee = Math.round((revenue * 0.035 + 0.35) * 100) / 100;
    const profit = Math.round((revenue - sampleProduct.supplierCostUsd - sampleProduct.shippingCostUsd - fee) * 100) / 100;

    await createOrder({
      orderNumber,
      idempotencyKey: createIdempotencyKey('demo'),
      customerName: 'Demo Customer',
      customerEmail: 'demo.customer@example.com',
      destinationCountry: 'France',
      shippingAddress: 'Demo Address Only, Lyon 69001',
      productId: sampleProduct.id,
      productTitle: sampleProduct.title,
      supplierId: sampleProduct.supplierId || suppliers[0]?.id || '',
      quantity: 1,
      displayCurrency: 'EUR',
      totalRevenueUsd: revenue,
      supplierCostUsd: sampleProduct.supplierCostUsd,
      shippingCostUsd: sampleProduct.shippingCostUsd,
      paymentFeeUsd: fee,
      expectedProfitUsd: profit,
      paymentStatus: 'pending_verification',
      fulfillmentStatus: 'awaiting_payment',
      isDemo: true,
      notes: 'Created explicitly as a DEMO order to test the verification and approval pipeline.',
    });
    showToast('success', `Demo order ${orderNumber} created.`);
  };

  const completedStepCount = (ord: Order) => {
    if (ord.fulfillmentStatus === 'delivered') return 13;
    if (ord.fulfillmentStatus === 'in_transit') return 12;
    if (ord.fulfillmentStatus === 'submitted_to_supplier') return 10;
    if (ord.fulfillmentStatus === 'ready_to_submit') return 9;
    if (ord.fulfillmentStatus === 'awaiting_approval') return 8;
    if (ord.paymentStatus === 'verified_paid') return 2;
    return 1;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Orders</h1>
          <p className="text-sm text-slate-500 mt-1">
            Idempotency-protected order pipeline · Only verified server-side payments mark orders paid
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateDemoOrder}
          className="px-4 py-2 border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer"
        >
          + Create Demo Test Order
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          {orders.length === 0 ? (
            <p className="text-sm text-slate-500 py-10 text-center">
              No customer orders yet. Real orders appear after storefront checkout. Use the button above only for clearly labeled Demo tests.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-2 pr-3 font-medium">Order</th>
                    <th className="py-2 px-3 font-medium">Product</th>
                    <th className="py-2 px-3 font-medium">Payment</th>
                    <th className="py-2 px-3 font-medium">Fulfillment</th>
                    <th className="py-2 pl-3 font-medium text-right">Total / Est. Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.map((ord) => (
                    <tr
                      key={ord.id}
                      onClick={() => setSelectedOrderId(ord.id)}
                      className={`cursor-pointer hover:bg-slate-50 ${
                        selectedOrder?.id === ord.id ? 'bg-violet-50/60' : ''
                      }`}
                    >
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-900">{ord.orderNumber}</div>
                        <div className="text-xs text-slate-500">
                          {ord.destinationCountry}{ord.isDemo ? ' · Demo' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-[180px] truncate">{ord.productTitle}</td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        <span className={ord.paymentStatus === 'verified_paid' ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                          {ord.paymentStatus.replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {ord.fulfillmentStatus.replaceAll('_', ' ')}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-900 font-medium">{formatMoney(ord.totalRevenueUsd)}</div>
                        <div className={`text-xs ${ord.expectedProfitUsd >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                          {formatMoney(ord.expectedProfitUsd)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 13-Step Lifecycle Inspector */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">13-Step Order Lifecycle</h2>
          {!selectedOrder ? (
            <p className="text-sm text-slate-500">Select an order to inspect verification and fulfillment progress.</p>
          ) : (
            <>
              <div className="text-xs text-slate-600 space-y-1 border-b border-slate-100 pb-3">
                <div><strong>Order:</strong> <span className="font-mono">{selectedOrder.orderNumber}</span></div>
                <div><strong>Idempotency Key:</strong> <span className="font-mono">{selectedOrder.idempotencyKey}</span></div>
                <div><strong>Customer:</strong> {selectedOrder.customerName}</div>
                {selectedOrder.trackingNumber && (
                  <div><strong>Tracking:</strong> <span className="font-mono">{selectedOrder.trackingNumber}</span></div>
                )}
              </div>

              <ol className="space-y-1.5 text-xs">
                {ORDER_STEPS.map((label, idx) => {
                  const done = idx < completedStepCount(selectedOrder);
                  return (
                    <li key={label} className={`flex items-center gap-2 ${done ? 'text-emerald-800 font-medium' : 'text-slate-400'}`}>
                      {done ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" /> : <span className="w-3.5 h-3.5 inline-flex items-center justify-center font-mono">{idx + 1}</span>}
                      <span>{label}</span>
                    </li>
                  );
                })}
              </ol>

              {selectedOrder.isDemo && selectedOrder.paymentStatus !== 'verified_paid' && (
                <button
                  type="button"
                  onClick={() =>
                    updateOrderState(selectedOrder.id, {
                      paymentStatus: 'verified_paid',
                      fulfillmentStatus: 'awaiting_approval',
                    })
                  }
                  className="w-full py-2 text-xs font-medium border border-violet-300 text-violet-800 rounded-lg hover:bg-violet-50 cursor-pointer"
                >
                  Simulate Verified Webhook (Demo Only)
                </button>
              )}

              {selectedOrder.paymentStatus !== 'refunded' && (
                <RefundConfirmButton
                  orderNumber={selectedOrder.orderNumber}
                  onConfirm={() =>
                    updateOrderState(selectedOrder.id, {
                      paymentStatus: 'refunded',
                      fulfillmentStatus: 'cancelled',
                    })
                  }
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function FulfillmentView() {
  const { orders, products, suppliers, settings, updateOrderState, showToast } = useWorkspace();
  const [selectedId, setSelectedId] = useState<string>('');
  const [humanConfirm, setHumanConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);

  const activeOrder = orders.find((o) => o.id === selectedId) || orders[0] || null;
  const activeSupplier = activeOrder ? suppliers.find((s) => s.id === activeOrder.supplierId) || suppliers[0] : undefined;
  const linkedProduct = activeOrder ? products.find((p) => p.id === activeOrder.productId) : undefined;

  const dailySpendUsd = useMemo(
    () =>
      orders
        .filter((o) => o.fulfillmentStatus === 'submitted_to_supplier' || o.fulfillmentStatus === 'in_transit')
        .reduce((sum, o) => sum + o.supplierCostUsd + o.shippingCostUsd, 0),
    [orders]
  );

  const evaluation: FulfillmentEvaluation | null = useMemo(() => {
    if (!activeOrder || !settings) return null;
    return evaluateFulfillmentGate({
      order: activeOrder,
      supplier: activeSupplier,
      settings,
      hasProductMapping: Boolean(linkedProduct?.supplierProductId),
      confirmedStock: Boolean(activeOrder.isDemo && (linkedProduct?.stockQuantity ?? 0) >= activeOrder.quantity),
      confirmedShipping: activeOrder.shippingCostUsd >= 0 && Boolean(activeOrder.isDemo || linkedProduct?.supplierVariantId),
      dailySpendUsd,
      weeklySpendUsd: dailySpendUsd,
    });
  }, [activeOrder, activeSupplier, dailySpendUsd, linkedProduct, settings]);

  const handleSubmit = async () => {
    if (!activeOrder || !settings || !evaluation) return;
    setSubmitting(true);
    setSubmitMessage(null);
    try {
      const res = await apiFetch<{ submitted: boolean; supplierOrderId?: string; mode?: string }>('/api/fulfillment/submit', {
        method: 'POST',
        body: JSON.stringify({
          order: activeOrder,
          supplier: activeSupplier,
          settings,
          humanConfirmed: humanConfirm,
          hasProductMapping: Boolean(linkedProduct?.supplierProductId),
          confirmedStock: Boolean(activeOrder.isDemo && (linkedProduct?.stockQuantity ?? 0) >= activeOrder.quantity),
          confirmedShipping: activeOrder.shippingCostUsd >= 0 && Boolean(activeOrder.isDemo || linkedProduct?.supplierVariantId),
          dailySpendUsd,
          weeklySpendUsd: dailySpendUsd,
        }),
      });
      if (res.submitted && res.supplierOrderId) {
        await updateOrderState(activeOrder.id, {
          fulfillmentStatus: 'submitted_to_supplier',
          supplierOrderId: res.supplierOrderId,
        });
        setSubmitMessage(`Submitted (${res.mode}) · Supplier Order ID: ${res.supplierOrderId}`);
        showToast('success', 'Supplier order submitted after passing all 8 backend checks.');
      }
    } catch (err) {
      setSubmitMessage(err instanceof Error ? err.message : 'Submission blocked by backend controls.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Automated Fulfillment Gate</h1>
        <p className="text-sm text-slate-500 mt-1">
          All 8 conditions enforced in backend code · Never auto-funds supplier balances · Gemini cannot override spending caps
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No orders in queue. Once orders arrive, each one passes through this 8-condition pre-flight safety check before any supplier purchase occurs.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <h2 className="text-sm font-semibold text-slate-900 px-2 py-1">Order Queue</h2>
            {orders.map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => {
                  setSelectedId(ord.id);
                  setHumanConfirm(false);
                  setSubmitMessage(null);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                  activeOrder?.id === ord.id
                    ? 'border-violet-400 bg-violet-50'
                    : 'border-slate-100 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-slate-900">{ord.orderNumber}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-700">
                    {formatMoney(ord.supplierCostUsd + ord.shippingCostUsd)}
                  </span>
                </div>
                <div className="text-xs text-slate-500 truncate mt-0.5">{ord.productTitle}</div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            {activeOrder && evaluation && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {activeOrder.orderNumber} · {activeOrder.productTitle}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Supplier cost + shipping: <span className="font-mono tabular-nums">{formatMoney(activeOrder.supplierCostUsd + activeOrder.shippingCostUsd)}</span> · Expected profit: <span className="font-mono tabular-nums">{formatMoney(activeOrder.expectedProfitUsd)}</span>
                    </p>
                  </div>
                  <span className={`text-xs font-semibold inline-flex items-center gap-1.5 ${evaluation.eligible ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {evaluation.eligible ? <CheckCircle2 className="w-4 h-4" /> : <PauseCircle className="w-4 h-4" />}
                    {evaluation.eligible ? 'Eligible (Approval Required)' : 'Paused — Gate Blocked'}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {evaluation.checks.map((chk) => (
                    <div key={chk.id} className="py-3 flex items-start justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-slate-900">{chk.label}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{chk.detail}</div>
                      </div>
                      <span className={`text-xs font-medium shrink-0 inline-flex items-center gap-1 ${chk.passed ? 'text-emerald-700' : 'text-red-600'}`}>
                        {chk.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                        {chk.passed ? 'Pass' : 'Fail'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={humanConfirm}
                      onChange={(e) => setHumanConfirm(e.target.checked)}
                      className="mt-0.5 accent-violet-700"
                    />
                    <span>
                      I confirm as the store owner that I have reviewed the supplier price, shipping quote, profit margin, and destination before authorizing fulfillment.
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={submitting || !evaluation.eligible || !humanConfirm}
                      className="px-4 py-2 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 disabled:opacity-40 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      {submitting ? 'Submitting…' : 'Authorize & Submit to Supplier'}
                    </button>
                    {!evaluation.eligible && (
                      <span className="text-xs text-amber-800 inline-flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Fix failing backend checks above to unlock.
                      </span>
                    )}
                  </div>
                  {submitMessage && (
                    <div className="text-xs text-slate-800 bg-white border border-slate-200 rounded px-3 py-2">
                      {submitMessage}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
