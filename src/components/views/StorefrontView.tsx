import React, { useMemo, useState } from 'react';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiFetch } from '../../lib/api';
import { STOREFRONT_HERO_IMAGE } from '../../lib/demoData';
import { calculateProfit, createIdempotencyKey, formatMoney } from '../../lib/economics';
import { ProductImage } from '../ui/ProductImage';
import type { StorefrontProduct } from '../../types/domain';

type StorePage =
  | 'home'
  | 'shop'
  | 'categories'
  | 'product'
  | 'checkout'
  | 'about'
  | 'contact'
  | 'shipping'
  | 'returns'
  | 'privacy'
  | 'terms';

interface CartItem {
  product: StorefrontProduct;
  quantity: number;
}

export function StorefrontView() {
  const { storefrontProducts, products, settings, createOrder, showToast } = useWorkspace();
  const [page, setPage] = useState<StorePage>('home');
  const [currency, setCurrency] = useState<'USD' | 'EUR'>(settings?.defaultDisplayCurrency || 'USD');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedProduct, setSelectedProduct] = useState<StorefrontProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);

  // Checkout state
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [destinationCountry, setDestinationCountry] = useState('United States');
  const [shippingAddress, setShippingAddress] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);

  const storeName = settings?.storeName || 'Atlas Goods';
  const categories = useMemo(
    () => ['All', ...Array.from(new Set(storefrontProducts.map((p) => p.category)))],
    [storefrontProducts]
  );

  const visibleProducts = useMemo(
    () =>
      selectedCategory === 'All'
        ? storefrontProducts
        : storefrontProducts.filter((p) => p.category === selectedCategory),
    [selectedCategory, storefrontProducts]
  );

  const priceOf = (p: StorefrontProduct) => (currency === 'EUR' ? p.priceEur : p.priceUsd);
  const cartSubtotal = cart.reduce((sum, item) => sum + priceOf(item.product) * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const addToCart = (product: StorefrontProduct) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { product, quantity: 1 }];
    });
    setCartOpen(true);
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === productId ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0)
    );
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setCheckoutBusy(true);
    setCheckoutMessage(null);

    try {
      const first = cart[0];
      const internalMatch = products.find((p) => p.id === first.product.id);
      const revenueUsd = cart.reduce((sum, i) => sum + i.product.priceUsd * i.quantity, 0);
      const supplierCostUsd = internalMatch
        ? internalMatch.supplierCostUsd * first.quantity
        : 0;
      const shippingCostUsd = internalMatch
        ? internalMatch.shippingCostUsd
        : 0;
      const econ = calculateProfit({
        sellingPriceUsd: revenueUsd,
        supplierCostUsd,
        shippingCostUsd,
      });
      const orderNumber = `ORD-${Date.now().toString().slice(-6)}`;

      // Save order record as unpaid / pending_verification first (never mark paid client-side!)
      await createOrder({
        orderNumber,
        idempotencyKey: createIdempotencyKey('checkout'),
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        destinationCountry: destinationCountry.trim(),
        shippingAddress: shippingAddress.trim(),
        productId: first.product.id,
        productTitle:
          cart.length === 1 ? first.product.title : `${first.product.title} (+${cart.length - 1} more)`,
        supplierId: internalMatch?.supplierId || '',
        quantity: cart.reduce((s, i) => s + i.quantity, 0),
        displayCurrency: currency,
        totalRevenueUsd: revenueUsd,
        supplierCostUsd,
        shippingCostUsd,
        paymentFeeUsd: econ.paymentFeesUsd,
        expectedProfitUsd: econ.netProfitUsd,
        paymentStatus: 'pending_verification',
        fulfillmentStatus: 'awaiting_payment',
        isDemo: first.product.isDemo,
        notes: 'Created from independent storefront checkout. Awaiting server-verified Konnect webhook.',
      });

      // Attempt real Konnect initialization on backend
      try {
        const init = await apiFetch<{ payUrl?: string; notice?: string; mode?: string }>(
          '/api/payments/konnect/init',
          {
            method: 'POST',
            body: JSON.stringify({
              orderId: orderNumber,
              amountUsd: revenueUsd,
              description: `${storeName} order ${orderNumber}`,
              customerEmail: customerEmail.trim(),
              customerName: customerName.trim(),
            }),
          }
        );
        setCheckoutMessage(
          `Order ${orderNumber} saved as pending verification. Konnect (${init.mode}) initialized. Redirect URL ready. Payment confirms strictly via signed webhook.`
        );
      } catch (payErr) {
        setCheckoutMessage(
          `Order ${orderNumber} recorded safely as awaiting_payment. Konnect gateway note: ${
            payErr instanceof Error ? payErr.message : 'Not configured.'
          }`
        );
      }

      setCart([]);
      showToast('success', `Order ${orderNumber} created (pending payment verification).`);
    } catch (err) {
      setCheckoutMessage(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Slim announcement strip */}
      <div className="bg-slate-900 text-slate-200 text-xs px-6 py-2 flex items-center justify-between gap-4">
        <span>Storefront Preview · Shipping to USA & Europe</span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCurrency('USD')}
            className={`px-2 py-0.5 rounded text-xs cursor-pointer ${currency === 'USD' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'}`}
          >
            USD
          </button>
          <button
            type="button"
            onClick={() => setCurrency('EUR')}
            className={`px-2 py-0.5 rounded text-xs cursor-pointer ${currency === 'EUR' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:text-white'}`}
          >
            EUR
          </button>
        </div>
      </div>

      {/* Store Top Bar Contract: 3 zones */}
      <header className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => setPage('home')}
          className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {storeName}
        </button>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {[
            { id: 'home', label: 'Home' },
            { id: 'shop', label: 'Shop' },
            { id: 'categories', label: 'Categories' },
            { id: 'about', label: 'About' },
            { id: 'contact', label: 'Contact' },
          ].map((nav) => (
            <button
              key={nav.id}
              type="button"
              onClick={() => setPage(nav.id as StorePage)}
              className={`whitespace-nowrap shrink-0 hover:text-slate-900 cursor-pointer ${
                page === nav.id ? 'text-violet-700 underline underline-offset-4' : ''
              }`}
            >
              {nav.label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShoppingBag className="w-4 h-4" />
          Bag ({cartCount})
        </button>
      </header>

      {/* Main Storefront Content */}
      <div className="p-6 lg:p-8 min-h-[520px]">
        {page === 'home' && (
          <div className="space-y-12">
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
              <div className="flex flex-col justify-center py-6">
                <h2 className="text-3xl lg:text-4xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
                  Calm everyday essentials for home and travel
                </h2>
                <p className="text-base text-slate-600 mt-4 max-w-lg leading-relaxed">
                  Thoughtfully selected lighting, desk hardware, and travel carry shipped directly from verified partner warehouses to the United States and Europe.
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPage('shop')}
                    className="px-5 py-2.5 bg-violet-700 text-white text-sm font-medium rounded-lg hover:bg-violet-800 cursor-pointer"
                  >
                    Shop Collection
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage('shipping')}
                    className="px-5 py-2.5 border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Shipping Info
                  </button>
                </div>
              </div>
              <div className="rounded-xl overflow-hidden bg-slate-100 min-h-[280px]">
                <ProductImage
                  src={STOREFRONT_HERO_IMAGE}
                  alt="Minimalist home and travel essentials"
                  className="w-full h-full object-cover min-h-[280px] max-h-[380px]"
                />
              </div>
            </section>

            <section className="space-y-6">
              <div className="flex items-end justify-between">
                <h3 className="text-xl font-semibold text-slate-900">Featured Essentials</h3>
                <button
                  type="button"
                  onClick={() => setPage('shop')}
                  className="text-sm font-medium text-violet-700 hover:underline cursor-pointer"
                >
                  View all →
                </button>
              </div>
              {storefrontProducts.length === 0 ? (
                <div className="border border-dashed border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No published products yet. Approve and publish products from Product Catalog to populate the storefront.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {storefrontProducts.slice(0, 3).map((item) => (
                    <article key={item.id} className="group flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProduct(item);
                          setPage('product');
                        }}
                        className="rounded-lg overflow-hidden bg-slate-100 aspect-[4/3] block text-left cursor-pointer"
                      >
                        <ProductImage
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        />
                      </button>
                      <div className="mt-3 flex flex-col flex-1">
                        <div className="text-xs text-slate-500">
                          {item.category}
                          {item.isDemo ? ' · Demo' : ''}
                        </div>
                        <h4 className="text-base font-semibold text-slate-900 mt-0.5">{item.title}</h4>
                        <div className="mt-2 pt-2 flex items-center justify-between">
                          <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                            {formatMoney(priceOf(item), currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                            className="text-xs font-medium text-violet-700 hover:text-violet-900 cursor-pointer"
                          >
                            Add to Bag
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {(page === 'shop' || page === 'categories') && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h2 className="text-2xl font-semibold text-slate-900">
                {page === 'categories' ? 'Browse by Category' : 'All Products'}
              </h2>
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                      selectedCategory === cat ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {visibleProducts.map((item) => (
                <article key={item.id} className="flex flex-col border border-slate-200 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProduct(item);
                      setPage('product');
                    }}
                    className="aspect-[4/3] bg-slate-100 cursor-pointer"
                  >
                    <ProductImage src={item.imageUrl} alt={item.title} className="w-full h-full object-cover" />
                  </button>
                  <div className="p-4 flex flex-col flex-1">
                    <div className="text-xs text-slate-500">{item.category}{item.isDemo ? ' · Demo' : ''}</div>
                    <h3 className="text-base font-semibold text-slate-900 mt-1">{item.title}</h3>
                    <div className="mt-auto pt-4 flex items-center justify-between">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoney(priceOf(item), currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToCart(item)}
                        className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        Add to Bag
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {page === 'product' && selectedProduct && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            <div className="rounded-xl overflow-hidden bg-slate-100 aspect-[4/3]">
              <ProductImage
                src={selectedProduct.imageUrl}
                alt={selectedProduct.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="space-y-4">
              <div className="text-xs text-slate-500">
                {selectedProduct.category} · {selectedProduct.inStock ? 'In stock' : 'Check availability'}
                {selectedProduct.isDemo ? ' · Demo listing' : ''}
              </div>
              <h2 className="text-3xl font-semibold text-slate-900">{selectedProduct.title}</h2>
              <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {formatMoney(priceOf(selectedProduct), currency)}
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{selectedProduct.description}</p>
              {selectedProduct.variantsSummary && (
                <div className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <strong>Options:</strong> {selectedProduct.variantsSummary}
                </div>
              )}
              <div className="text-xs text-slate-500">
                Estimated supplier transit: {selectedProduct.deliveryDaysMin ?? 7}–{selectedProduct.deliveryDaysMax ?? 14} business days to USA & Europe (confirmed at dispatch).
              </div>
              <button
                type="button"
                onClick={() => addToCart(selectedProduct)}
                className="w-full sm:w-auto px-8 py-3 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                Add to Bag
              </button>
              <p className="text-xs text-slate-500">
                Prices may be displayed in USD or EUR for convenience; payment settlement currency depends on the configured merchant payment gateway (Konnect).
              </p>
            </div>
          </div>
        )}

        {page === 'checkout' && (
          <div className="max-w-2xl mx-auto space-y-6">
            <h2 className="text-2xl font-semibold text-slate-900">Checkout</h2>
            <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
              Display currency (<strong>{currency}</strong>) may differ from the payment settlement currency configured in Konnect. Payment confirmation happens strictly through verified server-side webhook events — never from browser redirects.
            </div>
            <form onSubmit={handleCheckoutSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Full Name</span>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">Email</span>
                  <input
                    required
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Destination Country</span>
                <select
                  value={destinationCountry}
                  onChange={(e) => setDestinationCountry(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  <option>United States</option>
                  <option>France</option>
                  <option>Germany</option>
                  <option>Spain</option>
                  <option>Italy</option>
                  <option>Netherlands</option>
                  <option>United Kingdom</option>
                  <option>Canada</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Shipping Address</span>
                <input
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Street, city, postal code"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <div className="border-t border-slate-200 pt-4 flex items-center justify-between">
                <span className="text-sm text-slate-600">Total ({cartCount} item(s))</span>
                <span className="text-xl font-semibold font-mono tabular-nums text-slate-900">
                  {formatMoney(cartSubtotal, currency)}
                </span>
              </div>
              <button
                type="submit"
                disabled={checkoutBusy || cart.length === 0}
                className="w-full py-3 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {checkoutBusy ? 'Initializing Payment…' : 'Place Order via Konnect'}
              </button>
            </form>
            {checkoutMessage && (
              <div className="text-sm bg-slate-50 border border-slate-200 rounded-lg p-4 text-slate-800">
                {checkoutMessage}
              </div>
            )}
          </div>
        )}

        {['about', 'contact', 'shipping', 'returns', 'privacy', 'terms'].includes(page) && (
          <div className="max-w-2xl space-y-4">
            <h2 className="text-2xl font-semibold text-slate-900 capitalize">
              {page === 'returns' ? 'Return Policy' : page === 'shipping' ? 'Shipping Policy' : page === 'privacy' ? 'Privacy Policy' : page === 'terms' ? 'Terms & Conditions' : page}
            </h2>
            {page === 'about' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                {storeName} curates minimalist, durable home and travel essentials for customers in the United States and Europe. Orders ship directly from verified supplier fulfillment partners, eliminating excess warehousing while keeping prices transparent.
              </p>
            )}
            {page === 'contact' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                For order inquiries, tracking questions, or return requests, include your order number and email our support desk. All refund and escalation requests are reviewed by a human team member.
              </p>
            )}
            {page === 'shipping' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                Orders are dispatched directly by partner suppliers after server-side payment verification. Typical processing is 2–4 business days. Exact transit windows depend on destination country and confirmed carrier quote.
              </p>
            )}
            {page === 'returns' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                Unused items in original packaging may be requested for return within 14 days of confirmed delivery. Do not send items back without authorization from support so we can provide the correct return warehouse.
              </p>
            )}
            {page === 'privacy' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                Customer names, email addresses, and shipping details are strictly access-controlled and used solely for fulfillment and order notifications. We never store payment card numbers.
              </p>
            )}
            {page === 'terms' && (
              <p className="text-sm text-slate-600 leading-relaxed">
                Displayed currencies (USD and EUR) are provided for shopping convenience. The final payment settlement currency depends on our verified payment processor configuration.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Storefront Footer */}
      <footer className="border-t border-slate-200 px-6 py-6 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
        <span>© {new Date().getFullYear()} {storeName} · USA & Europe Delivery</span>
        <div className="flex flex-wrap gap-4">
          {(['shipping', 'returns', 'privacy', 'terms', 'contact'] as StorePage[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPage(p)}
              className="hover:text-slate-900 capitalize cursor-pointer"
            >
              {p === 'returns' ? 'Returns' : p === 'terms' ? 'Terms' : p}
            </button>
          ))}
        </div>
      </footer>

      {/* Cart Slide-Over Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="w-full max-w-sm bg-white h-full shadow-xl flex flex-col p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">Your Bag ({cartCount})</h3>
              <button type="button" onClick={() => setCartOpen(false)} className="text-slate-500 hover:text-slate-900 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {cart.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">Your shopping bag is empty.</p>
              ) : (
                cart.map((item) => (
                  <div key={item.product.id} className="flex gap-3">
                    <ProductImage
                      src={item.product.imageUrl}
                      alt={item.product.title}
                      className="w-16 h-16 rounded-lg object-cover shrink-0 bg-slate-100"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{item.product.title}</div>
                      <div className="text-xs font-mono tabular-nums text-slate-600 mt-0.5">
                        {formatMoney(priceOf(item.product), currency)}
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, -1)}
                          className="w-6 h-6 border border-slate-200 rounded flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-mono tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, 1)}
                          className="w-6 h-6 border border-slate-200 rounded flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-600">Subtotal ({currency})</span>
                <span className="font-semibold font-mono tabular-nums text-slate-900">
                  {formatMoney(cartSubtotal, currency)}
                </span>
              </div>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() => {
                  setCartOpen(false);
                  setPage('checkout');
                }}
                className="w-full py-2.5 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg disabled:opacity-40 cursor-pointer"
              >
                Proceed to Checkout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
