import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType, testConnection } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import { DEFAULT_SETTINGS_VALUES, sanitizeId } from '../lib/economics';
import { DEMO_LEDGER, DEMO_ORDERS, DEMO_PRODUCTS, DEMO_SUPPLIERS } from '../lib/demoData';
import type {
  AuditLog,
  AutomationRun,
  IntegrationStatus,
  LedgerEntry,
  MarketingCampaign,
  Order,
  Product,
  ResearchReport,
  StorefrontProduct,
  Supplier,
  SupportTicket,
  WorkspaceSettings,
} from '../types/domain';

interface WorkspaceContextValue {
  user: User | null;
  authReady: boolean;
  loadingData: boolean;
  dataError: string | null;
  toast: { type: 'success' | 'error' | 'info'; message: string } | null;
  showToast: (type: 'success' | 'error' | 'info', message: string) => void;
  clearToast: () => void;
  signInGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;

  settings: WorkspaceSettings | null;
  products: Product[];
  storefrontProducts: StorefrontProduct[];
  suppliers: Supplier[];
  researchReports: ResearchReport[];
  orders: Order[];
  campaigns: MarketingCampaign[];
  ledgerEntries: LedgerEntry[];
  automationRuns: AutomationRun[];
  supportTickets: SupportTicket[];
  auditLogs: AuditLog[];
  integrations: IntegrationStatus[];

  refreshAll: () => Promise<void>;
  refreshIntegrations: () => Promise<void>;
  seedDemoWorkspace: () => Promise<void>;
  saveSettings: (patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'updatedAt'>>) => Promise<void>;
  appendAuditLog: (
    category: AuditLog['category'],
    action: string,
    details: string,
    targetId?: string
  ) => Promise<void>;

  upsertProduct: (product: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<string>;
  publishProductToStore: (product: Product, publish: boolean) => Promise<void>;
  deleteProduct: (productId: string) => Promise<void>;

  upsertSupplier: (supplier: Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<void>;
  saveResearchReport: (report: Omit<ResearchReport, 'id' | 'ownerId' | 'createdAt'>) => Promise<string>;
  markReportImported: (reportId: string) => Promise<void>;

  createOrder: (order: Omit<Order, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateOrderState: (
    orderId: string,
    patch: Partial<Pick<Order, 'paymentStatus' | 'fulfillmentStatus' | 'trackingNumber' | 'supplierOrderId' | 'notes'>>
  ) => Promise<void>;

  createCampaign: (campaign: Omit<MarketingCampaign, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateCampaign: (
    id: string,
    patch: Partial<Pick<MarketingCampaign, 'status' | 'scheduledDate' | 'title' | 'hook' | 'scriptBody' | 'caption' | 'hashtags' | 'cta'>>
  ) => Promise<void>;

  addLedgerEntry: (entry: Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  addAutomationRun: (run: Omit<AutomationRun, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  addSupportTicket: (ticket: Omit<SupportTicket, 'id' | 'ownerId' | 'createdAt'>) => Promise<void>;
  updateSupportTicket: (id: string, patch: Pick<SupportTicket, 'aiDraftReply' | 'status'>) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function makeId(prefix: string): string {
  return sanitizeId(`${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [settings, setSettings] = useState<WorkspaceSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [storefrontProducts, setStorefrontProducts] = useState<StorefrontProduct[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [researchReports, setResearchReports] = useState<ResearchReport[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [automationRuns, setAutomationRuns] = useState<AutomationRun[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const clearToast = useCallback(() => setToast(null), []);

  const appendAuditLog = useCallback(
    async (category: AuditLog['category'], action: string, details: string, targetId?: string) => {
      const activeUser = auth.currentUser;
      if (!activeUser) return;
      const logId = makeId('audit');
      const path = `auditLogs/${logId}`;
      try {
        const payload: Record<string, unknown> = {
          ownerId: activeUser.uid,
          actorEmail: (activeUser.email || 'operator').slice(0, 200),
          category,
          action: action.slice(0, 160),
          details: details.slice(0, 1500),
          createdAt: serverTimestamp(),
        };
        if (targetId) payload.targetId = sanitizeId(targetId);
        await setDoc(doc(db, 'auditLogs', logId), payload);
        setAuditLogs((prev) => [
          {
            id: logId,
            ownerId: activeUser.uid,
            actorEmail: activeUser.email || 'operator',
            category,
            action,
            details,
            targetId,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    []
  );

  const refreshIntegrations = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const res = await apiFetch<{ integrations: IntegrationStatus[] }>('/api/integrations/status');
      setIntegrations(res.integrations || []);
    } catch (err) {
      console.warn('Could not load integration diagnostics:', err);
    }
  }, []);

  const loadPublicStorefront = useCallback(async () => {
    try {
      const q = query(collection(db, 'storefrontProducts'), where('published', '==', true), limit(50));
      const snap = await getDocs(q);
      setStorefrontProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StorefrontProduct, 'id'>) })));
    } catch (err) {
      console.warn('Storefront read deferred:', err);
    }
  }, []);

  const ensureUserAndSettings = useCallback(async (u: User): Promise<WorkspaceSettings> => {
    const userRef = doc(db, 'users', u.uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid: u.uid,
        email: (u.email || '').slice(0, 200),
        displayName: (u.displayName || 'Store Owner').slice(0, 120),
        photoURL: (u.photoURL || '').slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const settingsRef = doc(db, 'settings', u.uid);
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      const initial = {
        ownerId: u.uid,
        ...DEFAULT_SETTINGS_VALUES,
        updatedAt: serverTimestamp(),
      };
      await setDoc(settingsRef, initial);
      return { ownerId: u.uid, ...DEFAULT_SETTINGS_VALUES };
    }
    return settingsSnap.data() as WorkspaceSettings;
  }, []);

  const refreshAll = useCallback(async () => {
    await loadPublicStorefront();
    const u = auth.currentUser;
    if (!u) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const loadedSettings = await ensureUserAndSettings(u);
      setSettings(loadedSettings);

      const loadScoped = async <T,>(colName: string): Promise<Array<T & { id: string }>> => {
        try {
          const q = query(collection(db, colName), where('ownerId', '==', u.uid), limit(100));
          const snap = await getDocs(q);
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, colName);
        }
      };

      const [
        prods,
        sups,
        reports,
        ords,
        camps,
        ledger,
        runs,
        tickets,
        logs,
      ] = await Promise.all([
        loadScoped<Omit<Product, 'id'>>('products'),
        loadScoped<Omit<Supplier, 'id'>>('suppliers'),
        loadScoped<Omit<ResearchReport, 'id'>>('researchReports'),
        loadScoped<Omit<Order, 'id'>>('orders'),
        loadScoped<Omit<MarketingCampaign, 'id'>>('marketingCampaigns'),
        loadScoped<Omit<LedgerEntry, 'id'>>('ledgerEntries'),
        loadScoped<Omit<AutomationRun, 'id'>>('automationRuns'),
        loadScoped<Omit<SupportTicket, 'id'>>('supportTickets'),
        loadScoped<Omit<AuditLog, 'id'>>('auditLogs'),
      ]);

      setProducts(prods);
      setSuppliers(sups);
      setResearchReports(reports);
      setOrders(ords);
      setCampaigns(camps);
      setLedgerEntries(ledger);
      setAutomationRuns(runs);
      setSupportTickets(tickets);
      setAuditLogs(logs);
      await refreshIntegrations();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load workspace data.';
      setDataError(message);
    } finally {
      setLoadingData(false);
    }
  }, [ensureUserAndSettings, loadPublicStorefront, refreshIntegrations]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        await testConnection();
        await refreshAll();
      } else {
        setProducts([]);
        setSuppliers([]);
        setOrders([]);
        setLedgerEntries([]);
        setResearchReports([]);
        setCampaigns([]);
        setAutomationRuns([]);
        setSupportTickets([]);
        setAuditLogs([]);
        setSettings(null);
        await loadPublicStorefront();
      }
    });
    return unsubscribe;
  }, [loadPublicStorefront, refreshAll]);

  const signInGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('success', 'Signed in with Google.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    showToast('info', 'Signed out.');
  }, [showToast]);

  const seedDemoWorkspace = useCallback(async () => {
    const u = auth.currentUser;
    if (!u) return;
    try {
      const batch = writeBatch(db);
      for (const sup of DEMO_SUPPLIERS) {
        const docId = sanitizeId(`${sup.id}_${u.uid.slice(0, 8)}`);
        batch.set(doc(db, 'suppliers', docId), {
          ownerId: u.uid,
          name: sup.name,
          providerType: sup.providerType,
          status: sup.status,
          allowed: sup.allowed,
          regions: sup.regions,
          avgLeadDays: sup.avgLeadDays,
          balanceUsd: sup.balanceUsd,
          notes: sup.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const prod of DEMO_PRODUCTS) {
        const docId = sanitizeId(`${prod.id}_${u.uid.slice(0, 8)}`);
        const supId = sanitizeId(`${prod.supplierId}_${u.uid.slice(0, 8)}`);
        batch.set(doc(db, 'products', docId), {
          ownerId: u.uid,
          title: prod.title,
          description: prod.description,
          seoTitle: prod.seoTitle,
          seoDescription: prod.seoDescription,
          category: prod.category,
          supplierId: supId,
          supplierName: prod.supplierName,
          supplierProductId: prod.supplierProductId,
          supplierVariantId: prod.supplierVariantId,
          imageUrl: prod.imageUrl,
          supplierCostUsd: prod.supplierCostUsd,
          shippingCostUsd: prod.shippingCostUsd,
          priceUsd: prod.priceUsd,
          priceEur: prod.priceEur,
          paymentFeePct: prod.paymentFeePct,
          refundReservePct: prod.refundReservePct,
          taxPct: prod.taxPct,
          stockQuantity: prod.stockQuantity,
          deliveryDaysMin: prod.deliveryDaysMin,
          deliveryDaysMax: prod.deliveryDaysMax,
          score: prod.score,
          approvalStatus: prod.approvalStatus,
          published: prod.published,
          isDemo: true,
          variantsSummary: prod.variantsSummary,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (prod.published) {
          batch.set(doc(db, 'storefrontProducts', docId), {
            ownerId: u.uid,
            title: prod.title,
            description: prod.description,
            category: prod.category,
            imageUrl: prod.imageUrl,
            priceUsd: prod.priceUsd,
            priceEur: prod.priceEur,
            inStock: prod.stockQuantity > 0,
            deliveryDaysMin: prod.deliveryDaysMin,
            deliveryDaysMax: prod.deliveryDaysMax,
            variantsSummary: prod.variantsSummary,
            published: true,
            isDemo: true,
            updatedAt: serverTimestamp(),
          });
        }
      }
      for (const ord of DEMO_ORDERS) {
        const docId = sanitizeId(`${ord.id}_${u.uid.slice(0, 8)}`);
        const prodId = sanitizeId(`${ord.productId}_${u.uid.slice(0, 8)}`);
        const supId = sanitizeId(`${ord.supplierId}_${u.uid.slice(0, 8)}`);
        batch.set(doc(db, 'orders', docId), {
          ownerId: u.uid,
          orderNumber: ord.orderNumber,
          idempotencyKey: ord.idempotencyKey,
          customerName: ord.customerName,
          customerEmail: ord.customerEmail,
          destinationCountry: ord.destinationCountry,
          shippingAddress: ord.shippingAddress,
          productId: prodId,
          productTitle: ord.productTitle,
          supplierId: supId,
          quantity: ord.quantity,
          displayCurrency: ord.displayCurrency,
          totalRevenueUsd: ord.totalRevenueUsd,
          supplierCostUsd: ord.supplierCostUsd,
          shippingCostUsd: ord.shippingCostUsd,
          paymentFeeUsd: ord.paymentFeeUsd,
          expectedProfitUsd: ord.expectedProfitUsd,
          paymentStatus: ord.paymentStatus,
          fulfillmentStatus: ord.fulfillmentStatus,
          isDemo: true,
          notes: ord.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const entry of DEMO_LEDGER) {
        const docId = sanitizeId(`${entry.id}_${u.uid.slice(0, 8)}`);
        batch.set(doc(db, 'ledgerEntries', docId), {
          ownerId: u.uid,
          entryType: entry.entryType,
          amountUsd: entry.amountUsd,
          description: entry.description,
          orderNumber: entry.orderNumber,
          isEstimated: entry.isEstimated,
          isDemo: true,
          entryDate: entry.entryDate,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await appendAuditLog(
        'settings',
        'Loaded clearly labeled demo dataset',
        'Seeded 2 supplier records, 4 demo products (3 published), 2 demo orders, and 7 demo ledger lines.'
      );
      await refreshAll();
      showToast('success', 'Demo data loaded (labeled DEMO across all records).');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'demoSeed');
    }
  }, [appendAuditLog, refreshAll, showToast]);

  const saveSettings = useCallback(
    async (patch: Partial<Omit<WorkspaceSettings, 'ownerId' | 'updatedAt'>>) => {
      const u = auth.currentUser;
      if (!u || !settings) return;
      const merged: WorkspaceSettings = {
        ...settings,
        ...patch,
        ownerId: u.uid,
      };
      try {
        await updateDoc(doc(db, 'settings', u.uid), {
          maxSupplierOrderCostUsd: Number(merged.maxSupplierOrderCostUsd),
          maxDailySpendingUsd: Number(merged.maxDailySpendingUsd),
          maxWeeklySpendingUsd: Number(merged.maxWeeklySpendingUsd),
          minExpectedProfitUsd: Number(merged.minExpectedProfitUsd),
          minProfitMarginPct: Number(merged.minProfitMarginPct),
          maxRefundExposureUsd: Number(merged.maxRefundExposureUsd),
          requireHumanApproval: Boolean(merged.requireHumanApproval),
          demoModeEnabled: Boolean(merged.demoModeEnabled),
          automationsPaused: Boolean(merged.automationsPaused),
          defaultDisplayCurrency: merged.defaultDisplayCurrency,
          eurPerUsd: Number(merged.eurPerUsd),
          storeName: merged.storeName.slice(0, 100),
          updatedAt: serverTimestamp(),
        });
        setSettings(merged);
        await appendAuditLog(
          'settings',
          'Updated spending controls & workspace settings',
          `Changed fields: ${Object.keys(patch).join(', ')}`,
          u.uid
        );
        showToast('success', 'Settings saved and recorded in audit log.');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `settings/${u.uid}`);
      }
    },
    [appendAuditLog, settings, showToast]
  );

  const upsertProduct = useCallback(
    async (product: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const u = auth.currentUser;
      if (!u) throw new Error('Sign in required.');
      const id = existingId ? sanitizeId(existingId) : makeId('prod');
      const payload: Record<string, unknown> = {
        ownerId: u.uid,
        title: product.title.slice(0, 180),
        description: (product.description || '').slice(0, 4000),
        seoTitle: (product.seoTitle || '').slice(0, 120),
        seoDescription: (product.seoDescription || '').slice(0, 320),
        category: product.category.slice(0, 80),
        supplierId: (product.supplierId || '').slice(0, 128),
        supplierName: (product.supplierName || '').slice(0, 120),
        supplierProductId: (product.supplierProductId || '').slice(0, 128),
        supplierVariantId: (product.supplierVariantId || '').slice(0, 128),
        imageUrl: (product.imageUrl || '').slice(0, 500),
        supplierCostUsd: Number(product.supplierCostUsd),
        shippingCostUsd: Number(product.shippingCostUsd),
        priceUsd: Number(product.priceUsd),
        priceEur: Number(product.priceEur),
        paymentFeePct: Number(product.paymentFeePct ?? 3.5),
        refundReservePct: Number(product.refundReservePct ?? 4),
        taxPct: Number(product.taxPct ?? 0),
        stockQuantity: Math.max(0, Math.round(Number(product.stockQuantity ?? 0))),
        deliveryDaysMin: Math.max(0, Math.round(Number(product.deliveryDaysMin ?? 7))),
        deliveryDaysMax: Math.max(0, Math.round(Number(product.deliveryDaysMax ?? 14))),
        score: Math.min(100, Math.max(0, Math.round(Number(product.score ?? 0)))),
        approvalStatus: product.approvalStatus,
        published: Boolean(product.published),
        isDemo: Boolean(product.isDemo),
        variantsSummary: (product.variantsSummary || '').slice(0, 500),
        updatedAt: serverTimestamp(),
      };
      try {
        if (existingId) {
          delete payload.ownerId;
          delete payload.isDemo;
          await updateDoc(doc(db, 'products', id), payload);
        } else {
          payload.createdAt = serverTimestamp();
          await setDoc(doc(db, 'products', id), payload);
        }
        await refreshAll();
        return id;
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `products/${id}`);
      }
    },
    [refreshAll]
  );

  const publishProductToStore = useCallback(
    async (product: Product, publish: boolean) => {
      const u = auth.currentUser;
      if (!u) return;
      if (publish && product.approvalStatus !== 'approved') {
        showToast('error', 'Approve this product before publishing to the storefront.');
        return;
      }
      try {
        await updateDoc(doc(db, 'products', product.id), {
          published: publish,
          updatedAt: serverTimestamp(),
        });
        const pubRef = doc(db, 'storefrontProducts', product.id);
        if (publish) {
          await setDoc(pubRef, {
            ownerId: u.uid,
            title: product.title.slice(0, 180),
            description: (product.description || '').slice(0, 4000),
            category: product.category.slice(0, 80),
            imageUrl: (product.imageUrl || '').slice(0, 500),
            priceUsd: Number(product.priceUsd),
            priceEur: Number(product.priceEur),
            inStock: (product.stockQuantity ?? 0) > 0,
            deliveryDaysMin: Math.max(0, Math.round(Number(product.deliveryDaysMin ?? 7))),
            deliveryDaysMax: Math.max(0, Math.round(Number(product.deliveryDaysMax ?? 14))),
            variantsSummary: (product.variantsSummary || '').slice(0, 500),
            published: true,
            isDemo: product.isDemo,
            updatedAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(pubRef);
        }
        await appendAuditLog(
          'product_publish',
          publish ? 'Published product to storefront' : 'Unpublished product from storefront',
          `${product.title} ($${product.priceUsd.toFixed(2)})`,
          product.id
        );
        await refreshAll();
        showToast('success', publish ? 'Product published to Online Store.' : 'Product removed from Online Store.');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `storefrontProducts/${product.id}`);
      }
    },
    [appendAuditLog, refreshAll, showToast]
  );

  const deleteProduct = useCallback(
    async (productId: string) => {
      try {
        await deleteDoc(doc(db, 'products', productId));
        try {
          await deleteDoc(doc(db, 'storefrontProducts', productId));
        } catch {
          // May not be published
        }
        await appendAuditLog('product_publish', 'Deleted catalog product', `Removed ${productId}`, productId);
        await refreshAll();
        showToast('info', 'Product deleted.');
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
      }
    },
    [appendAuditLog, refreshAll, showToast]
  );

  const upsertSupplier = useCallback(
    async (supplier: Omit<Supplier, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, existingId?: string) => {
      const u = auth.currentUser;
      if (!u) return;
      const id = existingId ? sanitizeId(existingId) : makeId('sup');
      try {
        if (existingId) {
          await updateDoc(doc(db, 'suppliers', id), {
            name: supplier.name.slice(0, 120),
            providerType: supplier.providerType,
            status: supplier.status,
            allowed: Boolean(supplier.allowed),
            regions: (supplier.regions || '').slice(0, 200),
            avgLeadDays: (supplier.avgLeadDays || '').slice(0, 40),
            balanceUsd: Number(supplier.balanceUsd),
            notes: (supplier.notes || '').slice(0, 1000),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'suppliers', id), {
            ownerId: u.uid,
            name: supplier.name.slice(0, 120),
            providerType: supplier.providerType,
            status: supplier.status,
            allowed: Boolean(supplier.allowed),
            regions: (supplier.regions || '').slice(0, 200),
            avgLeadDays: (supplier.avgLeadDays || '').slice(0, 40),
            balanceUsd: Number(supplier.balanceUsd),
            notes: (supplier.notes || '').slice(0, 1000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await appendAuditLog(
          'supplier',
          existingId ? 'Updated supplier record' : 'Added supplier record',
          `${supplier.name} · Allowed: ${supplier.allowed ? 'Yes' : 'No'} · Balance: $${supplier.balanceUsd}`,
          id
        );
        await refreshAll();
        showToast('success', 'Supplier saved.');
      } catch (error) {
        handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, `suppliers/${id}`);
      }
    },
    [appendAuditLog, refreshAll, showToast]
  );

  const saveResearchReport = useCallback(
    async (report: Omit<ResearchReport, 'id' | 'ownerId' | 'createdAt'>) => {
      const u = auth.currentUser;
      if (!u) throw new Error('Sign in required.');
      const id = makeId('res');
      try {
        await setDoc(doc(db, 'researchReports', id), {
          ownerId: u.uid,
          query: report.query.slice(0, 200),
          productName: report.productName.slice(0, 180),
          category: (report.category || 'General').slice(0, 80),
          totalScore: Math.min(100, Math.max(0, Math.round(report.totalScore))),
          confidence: report.confidence,
          dataSource: report.dataSource.slice(0, 120),
          estimatedPriceUsd: Number(report.estimatedPriceUsd || 0),
          estimatedCostUsd: Number(report.estimatedCostUsd || 0),
          estimatedShippingUsd: Number(report.estimatedShippingUsd || 0),
          summary: (report.summary || '').slice(0, 2500),
          evidenceNotes: (report.evidenceNotes || '').slice(0, 2500),
          marketingAngles: (report.marketingAngles || '').slice(0, 1500),
          imported: Boolean(report.imported),
          createdAt: serverTimestamp(),
        });
        await refreshAll();
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `researchReports/${id}`);
      }
    },
    [refreshAll]
  );

  const markReportImported = useCallback(async (reportId: string) => {
    try {
      await updateDoc(doc(db, 'researchReports', reportId), { imported: true });
      setResearchReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, imported: true } : r)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `researchReports/${reportId}`);
    }
  }, []);

  const createOrder = useCallback(
    async (order: Omit<Order, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const u = auth.currentUser;
      if (!u) throw new Error('Sign in required.');
      const id = makeId('ord');
      try {
        await setDoc(doc(db, 'orders', id), {
          ownerId: u.uid,
          orderNumber: order.orderNumber.slice(0, 64),
          idempotencyKey: order.idempotencyKey.slice(0, 128),
          customerName: order.customerName.slice(0, 120),
          customerEmail: order.customerEmail.slice(0, 200),
          destinationCountry: order.destinationCountry.slice(0, 60),
          shippingAddress: (order.shippingAddress || '').slice(0, 400),
          productId: (order.productId || '').slice(0, 128),
          productTitle: order.productTitle.slice(0, 180),
          supplierId: (order.supplierId || '').slice(0, 128),
          quantity: Math.max(1, Math.round(order.quantity)),
          displayCurrency: order.displayCurrency,
          totalRevenueUsd: Number(order.totalRevenueUsd),
          supplierCostUsd: Number(order.supplierCostUsd),
          shippingCostUsd: Number(order.shippingCostUsd),
          paymentFeeUsd: Number(order.paymentFeeUsd),
          expectedProfitUsd: Number(order.expectedProfitUsd),
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          isDemo: Boolean(order.isDemo),
          notes: (order.notes || '').slice(0, 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'order',
          order.isDemo ? 'Created demo order' : 'Created customer order',
          `${order.orderNumber} · ${order.productTitle} · $${order.totalRevenueUsd.toFixed(2)}`,
          id
        );
        await refreshAll();
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `orders/${id}`);
      }
    },
    [appendAuditLog, refreshAll]
  );

  const updateOrderState = useCallback(
    async (
      orderId: string,
      patch: Partial<Pick<Order, 'paymentStatus' | 'fulfillmentStatus' | 'trackingNumber' | 'supplierOrderId' | 'notes'>>
    ) => {
      try {
        await updateDoc(doc(db, 'orders', orderId), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        const category = patch.paymentStatus === 'refunded' ? 'refund' : patch.paymentStatus ? 'payment' : 'order';
        await appendAuditLog(category, 'Updated order status', `${orderId}: ${JSON.stringify(patch)}`, orderId);
        await refreshAll();
        showToast('success', 'Order updated and logged.');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
      }
    },
    [appendAuditLog, refreshAll, showToast]
  );

  const createCampaign = useCallback(
    async (campaign: Omit<MarketingCampaign, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const u = auth.currentUser;
      if (!u) return;
      const id = makeId('cmp');
      try {
        await setDoc(doc(db, 'marketingCampaigns', id), {
          ownerId: u.uid,
          productId: (campaign.productId || '').slice(0, 128),
          productTitle: campaign.productTitle.slice(0, 180),
          channel: campaign.channel,
          title: campaign.title.slice(0, 180),
          hook: (campaign.hook || '').slice(0, 500),
          scriptBody: (campaign.scriptBody || '').slice(0, 6000),
          caption: (campaign.caption || '').slice(0, 1200),
          hashtags: (campaign.hashtags || '').slice(0, 500),
          cta: (campaign.cta || '').slice(0, 300),
          scheduledDate: (campaign.scheduledDate || '').slice(0, 32),
          status: campaign.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await refreshAll();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `marketingCampaigns/${id}`);
      }
    },
    [refreshAll]
  );

  const updateCampaign = useCallback(
    async (
      id: string,
      patch: Partial<Pick<MarketingCampaign, 'status' | 'scheduledDate' | 'title' | 'hook' | 'scriptBody' | 'caption' | 'hashtags' | 'cta'>>
    ) => {
      try {
        await updateDoc(doc(db, 'marketingCampaigns', id), {
          ...patch,
          updatedAt: serverTimestamp(),
        });
        if (patch.status) {
          await appendAuditLog('marketing', `Marketing draft marked ${patch.status}`, `Campaign ${id}`, id);
        }
        await refreshAll();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `marketingCampaigns/${id}`);
      }
    },
    [appendAuditLog, refreshAll]
  );

  const addLedgerEntry = useCallback(
    async (entry: Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt'>) => {
      const u = auth.currentUser;
      if (!u) return;
      const id = makeId('led');
      try {
        await setDoc(doc(db, 'ledgerEntries', id), {
          ownerId: u.uid,
          entryType: entry.entryType,
          amountUsd: Number(entry.amountUsd),
          description: entry.description.slice(0, 300),
          orderNumber: (entry.orderNumber || '').slice(0, 64),
          isEstimated: Boolean(entry.isEstimated),
          isDemo: Boolean(entry.isDemo),
          entryDate: entry.entryDate.slice(0, 32),
          createdAt: serverTimestamp(),
        });
        await appendAuditLog(
          entry.entryType === 'refund' ? 'refund' : 'payment',
          `Recorded ${entry.isEstimated ? 'estimated' : 'actual'} ledger entry`,
          `${entry.entryType}: $${entry.amountUsd.toFixed(2)} — ${entry.description}`,
          id
        );
        await refreshAll();
        showToast('success', 'Ledger entry recorded.');
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `ledgerEntries/${id}`);
      }
    },
    [appendAuditLog, refreshAll, showToast]
  );

  const addAutomationRun = useCallback(
    async (run: Omit<AutomationRun, 'id' | 'ownerId' | 'createdAt'>) => {
      const u = auth.currentUser;
      if (!u) return;
      const id = makeId('run');
      try {
        await setDoc(doc(db, 'automationRuns', id), {
          ownerId: u.uid,
          workflowName: run.workflowName.slice(0, 120),
          cadence: run.cadence,
          status: run.status,
          summary: run.summary.slice(0, 800),
          createdAt: serverTimestamp(),
        });
        await refreshAll();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `automationRuns/${id}`);
      }
    },
    [refreshAll]
  );

  const addSupportTicket = useCallback(
    async (ticket: Omit<SupportTicket, 'id' | 'ownerId' | 'createdAt'>) => {
      const u = auth.currentUser;
      if (!u) return;
      const id = makeId('tkt');
      try {
        await setDoc(doc(db, 'supportTickets', id), {
          ownerId: u.uid,
          customerName: ticket.customerName.slice(0, 120),
          orderNumber: (ticket.orderNumber || '').slice(0, 64),
          question: ticket.question.slice(0, 1500),
          aiDraftReply: (ticket.aiDraftReply || '').slice(0, 3000),
          status: ticket.status,
          createdAt: serverTimestamp(),
        });
        await refreshAll();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `supportTickets/${id}`);
      }
    },
    [refreshAll]
  );

  const updateSupportTicket = useCallback(
    async (id: string, patch: Pick<SupportTicket, 'aiDraftReply' | 'status'>) => {
      try {
        await updateDoc(doc(db, 'supportTickets', id), patch);
        await refreshAll();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `supportTickets/${id}`);
      }
    },
    [refreshAll]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        user,
        authReady,
        loadingData,
        dataError,
        toast,
        showToast,
        clearToast,
        signInGoogle,
        signOutUser,
        settings,
        products,
        storefrontProducts,
        suppliers,
        researchReports,
        orders,
        campaigns,
        ledgerEntries,
        automationRuns,
        supportTickets,
        auditLogs,
        integrations,
        refreshAll,
        refreshIntegrations,
        seedDemoWorkspace,
        saveSettings,
        appendAuditLog,
        upsertProduct,
        publishProductToStore,
        deleteProduct,
        upsertSupplier,
        saveResearchReport,
        markReportImported,
        createOrder,
        updateOrderState,
        createCampaign,
        updateCampaign,
        addLedgerEntry,
        addAutomationRun,
        addSupportTicket,
        updateSupportTicket,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
