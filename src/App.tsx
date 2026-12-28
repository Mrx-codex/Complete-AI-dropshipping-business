import React, { useState } from 'react';
import {
  Bot,
  Boxes,
  Clapperboard,
  DollarSign,
  Globe,
  Instagram,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PlugZap,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { OverviewView } from './components/views/OverviewView';
import { ResearchView } from './components/views/ResearchView';
import { SuppliersView } from './components/views/SuppliersView';
import { CatalogView } from './components/views/CatalogView';
import { StorefrontView } from './components/views/StorefrontView';
import { FulfillmentView, OrdersView } from './components/views/OrdersAndFulfillmentViews';
import { ChannelManagerView, MarketingStudioView } from './components/views/MarketingViews';
import { CustomersView } from './components/views/CustomersView';
import { FinanceView } from './components/views/FinanceView';
import { AutomationsView, IntegrationsView, SettingsView } from './components/views/OperationsViews';
import type { NavSection } from './types/domain';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'research', label: 'AI Product Research', icon: Search },
  { id: 'suppliers', label: 'Suppliers', icon: Truck },
  { id: 'catalog', label: 'Product Catalog', icon: Boxes },
  { id: 'storefront', label: 'Online Store', icon: Globe },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'fulfillment', label: 'Fulfillment', icon: PackageCheck },
  { id: 'marketing', label: 'Marketing Studio', icon: Clapperboard },
  { id: 'tiktok', label: 'TikTok Manager', icon: Video },
  { id: 'instagram', label: 'Instagram Manager', icon: Instagram },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'finance', label: 'Finance', icon: DollarSign },
  { id: 'automations', label: 'Automations', icon: Bot },
  { id: 'integrations', label: 'Integrations', icon: PlugZap },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function DashboardShell() {
  const {
    user,
    authReady,
    loadingData,
    dataError,
    toast,
    clearToast,
    signInGoogle,
    signOutUser,
    refreshAll,
  } = useWorkspace();

  const [active, setActive] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [publicStorePreview, setPublicStorePreview] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Loading workspace…</div>
      </div>
    );
  }

  if (!user && publicStorePreview) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 md:p-8 space-y-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-800">Public Storefront Preview</span>
          <button
            type="button"
            onClick={() => setPublicStorePreview(false)}
            className="px-4 py-2 text-xs font-medium bg-violet-700 text-white rounded-lg hover:bg-violet-800 cursor-pointer"
          >
            Operator Sign In
          </button>
        </div>
        <div className="max-w-7xl mx-auto">
          <StorefrontView />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0B1221] flex items-center justify-center p-6">
        <div className="max-w-4xl w-full grid grid-cols-1 md:grid-cols-2 bg-white rounded-2xl overflow-hidden shadow-2xl">
          <div className="bg-[#070C17] text-white p-8 md:p-10 flex flex-col justify-between">
            <div>
              <div className="text-lg font-semibold tracking-tight text-white">AI Dropshipping Autopilot</div>
              <h1 className="text-2xl md:text-3xl font-semibold mt-6 leading-tight [text-wrap:balance]">
                Supplier-fulfilled commerce with real backend safeguards
              </h1>
              <p className="text-sm text-slate-300 mt-4 leading-relaxed">
                Built for zero-inventory operations from Tunisia selling to the United States and Europe. Powered by Gemini research, official CJdropshipping & Konnect APIs, Firebase Firestore security rules, and human-approved spending controls.
              </p>
            </div>
            <div className="mt-8 pt-6 border-t border-slate-800 text-xs text-slate-400 space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                Server-side secrets & immutable audit logs
              </div>
              <div>No fabricated orders, payments, or supplier stock.</div>
            </div>
          </div>

          <div className="p-8 md:p-10 flex flex-col justify-center space-y-6">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">Sign in to Operator Console</h2>
              <p className="text-sm text-slate-500 mt-1">
                Authenticate with your verified Google account to access your private Firestore workspace.
              </p>
            </div>

            <button
              type="button"
              onClick={signInGoogle}
              className="w-full py-3 px-4 bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              Continue with Google
            </button>

            <div className="relative text-center">
              <span className="text-xs text-slate-400 bg-white px-2 relative z-10">or</span>
              <div className="border-t border-slate-200 -mt-2.5" />
            </div>

            <button
              type="button"
              onClick={() => setPublicStorePreview(true)}
              className="w-full py-2.5 px-4 border border-slate-300 text-slate-800 hover:bg-slate-50 text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              Browse Independent Storefront Preview
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeLabel = NAV_ITEMS.find((i) => i.id === active)?.label || 'Overview';

  const renderSection = () => {
    switch (active) {
      case 'overview':
        return <OverviewView onNavigate={setActive} />;
      case 'research':
        return <ResearchView />;
      case 'suppliers':
        return <SuppliersView />;
      case 'catalog':
        return <CatalogView />;
      case 'storefront':
        return <StorefrontView />;
      case 'orders':
        return <OrdersView />;
      case 'fulfillment':
        return <FulfillmentView />;
      case 'marketing':
        return <MarketingStudioView />;
      case 'tiktok':
        return <ChannelManagerView channel="tiktok" />;
      case 'instagram':
        return <ChannelManagerView channel="instagram" />;
      case 'customers':
        return <CustomersView />;
      case 'finance':
        return <FinanceView />;
      case 'automations':
        return <AutomationsView />;
      case 'integrations':
        return <IntegrationsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <OverviewView onNavigate={setActive} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0B1221] text-slate-200 border-r border-slate-800 fixed inset-y-0 left-0 z-30">
        <div className="h-16 px-5 flex items-center border-b border-slate-800/80">
          <span className="text-base font-semibold tracking-tight text-white whitespace-nowrap">
            Dropship Autopilot
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActive(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-violet-700 text-white font-medium'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0 opacity-90" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-2">
          <div className="text-xs text-slate-400 truncate">{user.email}</div>
          <button
            type="button"
            onClick={signOutUser}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-[#0B1221] text-slate-200 flex flex-col h-full shadow-2xl">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="text-base font-semibold text-white">Dropship Autopilot</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActive(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-left cursor-pointer ${
                      isActive ? 'bg-violet-700 text-white font-medium' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={signOutUser}
                className="w-full py-2 bg-slate-800 rounded-lg text-xs font-medium text-white cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-500 whitespace-nowrap hidden sm:inline">
              Workspace /
            </span>
            <span className="text-sm font-semibold text-slate-900 truncate">{activeLabel}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              Approval Required · Sandbox
            </span>
            <button
              type="button"
              onClick={refreshAll}
              disabled={loadingData}
              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {dataError && (
            <div className="mb-4 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3 break-words">
              {dataError}
            </div>
          )}
          {renderSection()}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white text-xs rounded-lg shadow-lg px-4 py-3 flex items-center gap-3">
          <span className={toast.type === 'success' ? 'text-emerald-400' : toast.type === 'error' ? 'text-red-400' : 'text-violet-300'}>
            ●
          </span>
          <span className="flex-1">{toast.message}</span>
          <button type="button" onClick={clearToast} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceProvider>
        <DashboardShell />
      </WorkspaceProvider>
    </ErrorBoundary>
  );
}
