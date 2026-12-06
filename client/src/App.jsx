// Production Build: v2.1.3-rental-form-agent-name-20261025-172000
import React, { useState, useEffect, lazy, Suspense } from 'react';
import axios from 'axios';
import { Search, Clock, Database, ShieldCheck, Sparkles, User, Loader2, Eye, AlertTriangle } from 'lucide-react';
import Sidebar from './components/Sidebar';
import OverviewDashboard from './components/OverviewDashboard';
import Login from './components/Login';
import { authService, IMPERSONATION_EVENT, REVOCATION_NOTICE_KEY } from './utils/authService';
import { featureAccessService, FEATURE_ACCESS_EVENT } from './utils/featureAccessService';
import RaiseTicketModal from './components/RaiseTicketModal';
import { ticketService, TICKETS_UPDATED_EVENT } from './utils/ticketService';

// Lazy-loaded routes for sub-400kB initial bundle and instant page startup
const Dashboard = lazy(() => import('./components/Dashboard'));
const NewListing = lazy(() => import('./components/NewListing'));
const ListingDetail = lazy(() => import('./components/ListingDetail'));
const LeadIngestionStudio = lazy(() => import('./components/LeadIngestionStudio'));
const OwnerDirectory = lazy(() => import('./components/OwnerDirectory'));
const Buildings = lazy(() => import('./components/Buildings'));
const OmniSearch = lazy(() => import('./components/OmniSearch'));
const WorkflowsDirectory = lazy(() => import('./components/WorkflowsDirectory'));
const SourcesDirectory = lazy(() => import('./components/SourcesDirectory'));
const MyActivity = lazy(() => import('./components/MyActivity'));
const VoiceAgent = lazy(() => import('./components/VoiceAgent'));
const AIAgent = lazy(() => import('./components/AIAgent'));
const AccountSettings = lazy(() => import('./components/AccountSettings'));
const RolesManagement = lazy(() => import('./components/RolesManagement'));
const SupportTickets = lazy(() => import('./components/SupportTickets'));

function TabLoadingSkeleton() {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[360px] w-full p-8 text-center animate-fade-in">
      <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/25 flex items-center justify-center text-blue-400 mb-4 shadow-xl shadow-blue-500/10">
        <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
      </div>
      <div className="h-3.5 w-36 bg-white/10 rounded-full animate-pulse mb-2.5" />
      <div className="h-2.5 w-24 bg-white/5 rounded-full animate-pulse" />
    </div>
  );
}

export const ROUTE_MAP = {
  overview: '/overview',
  owners: '/owners',
  activity: '/myactivity',
  search: '/search',
  team: '/team',
  leads: '/leads',
  listing: '/listing',
  voice: '/voiceagent',
  agent: '/agent',
  buildings: '/buildings',
  sources: '/datalibrary',
  roles: '/roles',
  settings: '/settings',
  tickets: '/tickets',
  workflows: '/workflows',
  new: '/new-listing',
  detail: '/listing-detail'
};

export function getTabPath(tab, listingId = null, queryParams = null) {
  const base = ROUTE_MAP[tab] || `/${tab}`;
  const params = new URLSearchParams(queryParams || {});
  if (listingId && !params.has('id')) {
    params.set('id', listingId);
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function getRouteInfo() {
  if (typeof window === 'undefined') return { tab: 'overview', id: null, query: {} };
  
  // Clean path: strip trailing slash and optional legacy /dashboard prefix
  let path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  path = path.replace(/^\/public\/dashboard/, '').replace(/^\/dashboard/, '');
  
  const hash = window.location.hash || '';
  const [hashPath, hashQuery] = hash.replace(/^#\/?/, '').split('?');
  
  const searchParams = new URLSearchParams(window.location.search || '');
  if (hashQuery) {
    const hp = new URLSearchParams(hashQuery);
    for (const [k, v] of hp.entries()) {
      searchParams.set(k, v);
    }
  }

  const listingId = searchParams.get('id') || searchParams.get('listing_id');
  const queryObj = Object.fromEntries(searchParams.entries());

  const pathSegment = path.replace(/^\/+/, '').split('/')[0] || '';
  const hashSegment = (hashPath || '').replace(/^\/+/, '').split('/')[0] || '';
  // Explicit hash route (e.g. #buildings?tower=...) must override current pathSegment for cross-tab navigation
  const target = (hashSegment || pathSegment || 'overview').toLowerCase();
  
  if (target === 'myactivity' || target === 'activity') return { tab: 'activity', id: listingId, query: queryObj };
  if (target === 'datalibrary' || target === 'sources') return { tab: 'leads', id: listingId, autoOpenLibrary: true, query: queryObj };
  if (target === 'datacleaning' || target === 'leads') return { tab: 'leads', id: listingId, query: queryObj };
  if (target === 'voiceagent' || target === 'voice') return { tab: 'voice', id: listingId, query: queryObj };
  if (target === 'agent' || target === 'ai-agent') return { tab: 'agent', id: listingId, query: queryObj };
  if (target === 'owners') return { tab: 'owners', id: listingId, query: queryObj };
  if (target === 'buildings') return { tab: 'buildings', id: listingId, query: queryObj };
  if (target === 'search') return { tab: 'search', id: listingId, query: queryObj };
  if (target === 'team') return { tab: 'team', id: listingId, query: queryObj };
  if (target === 'listing') return { tab: 'listing', id: listingId, query: queryObj };
  if (target === 'roles' || target === 'role') return { tab: 'roles', id: listingId, query: queryObj };
  if (target === 'settings') return { tab: 'settings', id: listingId, query: queryObj };
  if (target === 'tickets' || target === 'support' || target === 'support-tickets') return { tab: 'tickets', id: listingId, query: queryObj };
  if (target === 'workflows' || target === 'workflow') return { tab: 'workflows', id: listingId, query: queryObj };
  if (target === 'new-listing' || target === 'new') return { tab: 'new', id: listingId, query: queryObj };
  if (target === 'listing-detail' || target === 'detail') return { tab: 'detail', id: listingId, query: queryObj };
  return { tab: 'overview', id: listingId, query: queryObj };
}

export function getTabFromUrl() {
  return getRouteInfo().tab;
}

class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("Tab view render error caught by TabErrorBoundary:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-8 text-center animate-fade-in">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400 mb-4 shadow-lg shadow-rose-500/10 text-2xl">
            ⚠️
          </div>
          <h2 className="text-xl font-bold text-white mb-2 tracking-tight">View Encountered an Error</h2>
          <p className="text-xs text-slate-400 max-w-md mb-5 font-sans tabular-nums bg-black/30 p-3 rounded-xl border border-white/5">
            {this.state.error?.message || "An unexpected error occurred while rendering this subtab."}
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null });
              if (this.props.onReset) this.props.onReset();
            }}
            className="px-5 py-2.5 bg-[#183153] hover:bg-[#224470] border border-white/20 text-white text-xs font-semibold rounded-xl transition-all shadow-md cursor-pointer"
          >
            Return to Overview
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(() => authService.getCurrentUser());
  const [impersonationState, setImpersonationState] = useState(() => authService.isImpersonating());
  const initialRoute = getRouteInfo();
  const [activeTab, setActiveTabState] = useState(() => initialRoute.tab);
  const [selectedListingId, setSelectedListingId] = useState(() => {
    if (initialRoute.id) return initialRoute.id;
    try {
      return localStorage.getItem('asquared_selected_listing_id') || '62b2e8ce-7bcf-4c2a-875a-a8dd10ac1d96';
    } catch (e) {
      return '62b2e8ce-7bcf-4c2a-875a-a8dd10ac1d96';
    }
  });
  const [isOmniSearchModalOpen, setIsOmniSearchModalOpen] = useState(false);
  const [isRaiseTicketOpen, setIsRaiseTicketOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [unreadTicketCount, setUnreadTicketCount] = useState(0);

  // Sync unread support ticket count for sidebar badge
  useEffect(() => {
    if (!currentUser) {
      setUnreadTicketCount(0);
      return;
    }
    let cancelled = false;
    const refreshUnreadTickets = async () => {
      try {
        const count = await ticketService.getUnreadTicketCount(currentUser);
        if (!cancelled) setUnreadTicketCount(count);
      } catch (err) {
        // Ignore transient badge fetch errors
      }
    };
    refreshUnreadTickets();
    const interval = setInterval(refreshUnreadTickets, 30000);
    window.addEventListener(TICKETS_UPDATED_EVENT, refreshUnreadTickets);
    window.addEventListener('focus', refreshUnreadTickets);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener(TICKETS_UPDATED_EVENT, refreshUnreadTickets);
      window.removeEventListener('focus', refreshUnreadTickets);
    };
  }, [currentUser]);

  const handleNavigateFromTicket = (pageUrl, pageTab) => {
    try {
      const qsIndex = typeof pageUrl === 'string' ? pageUrl.indexOf('?') : -1;
      const qs = qsIndex >= 0 ? pageUrl.slice(qsIndex) : '';
      const targetTab = pageTab || 'overview';
      setActiveTab(`${targetTab}${qs}`);
    } catch {
      setActiveTab(pageTab || 'overview');
    }
  };

  const handleLogout = () => {
    authService.logout();
    setCurrentUser(null);
  };

  const handleExitImpersonation = () => {
    const res = authService.stopImpersonation();
    if (res.success) {
      setCurrentUser(res.user);
      setImpersonationState(false);
      setActiveTab('roles');
    }
  };

  // Listen for View As Impersonation events
  useEffect(() => {
    const handleImp = () => {
      const user = authService.getCurrentUser();
      setCurrentUser(user);
      setImpersonationState(authService.isImpersonating());
    };
    window.addEventListener(IMPERSONATION_EVENT, handleImp);
    return () => window.removeEventListener(IMPERSONATION_EVENT, handleImp);
  }, []);

  // Periodic and focus-triggered session revocation check
  useEffect(() => {
    if (!currentUser) return;
    const checkRevocation = async () => {
      const res = await authService.checkSessionRevocation(currentUser);
      if (res && res.isRevoked) {
        setCurrentUser(null);
      }
    };
    checkRevocation();
    const interval = setInterval(checkRevocation, 15000);
    const onFocus = () => checkRevocation();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser]);

  const setActiveTab = (tabOrPath, pushState = true) => {
    let tab = tabOrPath;
    let queryParams = {};
    if (typeof tabOrPath === 'string' && tabOrPath.includes('?')) {
      const [t, qs] = tabOrPath.split('?');
      tab = t;
      const sp = new URLSearchParams(qs);
      for (const [k, v] of sp.entries()) {
        queryParams[k] = v;
      }
      if (queryParams.id) {
        setSelectedListingId(queryParams.id);
        try {
          localStorage.setItem('asquared_selected_listing_id', queryParams.id);
        } catch (e) {}
      }
    }
    setActiveTabState(tab);
    if (pushState && typeof window !== 'undefined') {
      const targetPath = getTabPath(tab, queryParams.id || (tab === 'detail' ? selectedListingId : null), queryParams);
      if (window.location.pathname + window.location.search !== targetPath) {
        window.history.pushState({ tab }, '', targetPath);
      }
    }
  };

  useEffect(() => {
    const handleUrlChange = () => {
      const currentRoute = getRouteInfo();
      setActiveTabState(currentRoute.tab);
      if (window.location.hash) {
        const cleanPath = getTabPath(currentRoute.tab, currentRoute.id, currentRoute.query);
        if (window.location.pathname + window.location.search !== cleanPath) {
          window.history.replaceState({ tab: currentRoute.tab }, '', cleanPath);
        }
      }
      if (currentRoute.id) {
        setSelectedListingId(currentRoute.id);
        try {
          localStorage.setItem('asquared_selected_listing_id', currentRoute.id);
        } catch (e) {}
      }
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  // URL Normalizer: Seamlessly upgrades legacy hash routes (/#leads) or redundant (/dashboard/...) to clean paths
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentRoute = getRouteInfo();
    const hasHash = !!window.location.hash;
    const hasRedundantPrefix = window.location.pathname.startsWith('/dashboard') || window.location.pathname.startsWith('/public/dashboard');
    const targetPath = getTabPath(currentRoute.tab, currentRoute.id, currentRoute.query);
    
    if (hasHash || hasRedundantPrefix || (window.location.pathname === '/' && currentRoute.tab !== 'overview')) {
      window.history.replaceState({ tab: currentRoute.tab }, '', targetPath);
    }
  }, []);

  // Silent stealth guard: If current user attempts to access a restricted tab, seamlessly redirect to accessible tab
  useEffect(() => {
    if (!currentUser) return;
    const userRole = currentUser.role || 'admin';
    if (!featureAccessService.isTabAllowed(userRole, activeTab)) {
      const allowedTab = featureAccessService.getFirstAccessibleTab(userRole);
      setActiveTab(allowedTab, false);
      if (typeof window !== 'undefined') {
        window.history.replaceState({ tab: allowedTab }, '', getTabPath(allowedTab));
      }
    }
  }, [activeTab, currentUser]);

  // Live listener: If SuperAdmin saves new permissions while user is on a disabled tab, silently redirect
  useEffect(() => {
    const handleFeatureUpdate = () => {
      if (!currentUser) return;
      const userRole = currentUser.role || 'admin';
      if (!featureAccessService.isTabAllowed(userRole, activeTab)) {
        const allowedTab = featureAccessService.getFirstAccessibleTab(userRole);
        setActiveTab(allowedTab, false);
        if (typeof window !== 'undefined') {
          window.history.replaceState({ tab: allowedTab }, '', getTabPath(allowedTab));
        }
      }
    };
    window.addEventListener(FEATURE_ACCESS_EVENT, handleFeatureUpdate);
    return () => window.removeEventListener(FEATURE_ACCESS_EVENT, handleFeatureUpdate);
  }, [activeTab, currentUser]);

  // Global Keyboard Shortcut: Ctrl + F6 or Cmd + F6 (and Ctrl + K / Cmd + K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'F6' || e.code === 'F6' || e.key === 'k' || e.key === 'K')) {
        const userRole = currentUser?.role || 'admin';
        if (!featureAccessService.isFeatureAllowed(userRole, 'search')) return;
        e.preventDefault();
        setIsOmniSearchModalOpen(prev => !prev);
      } else if (e.key === 'Escape' && isOmniSearchModalOpen) {
        setIsOmniSearchModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOmniSearchModalOpen, currentUser]);

  const handleListingCreated = (newListing) => {
    try {
      localStorage.setItem('asquared_selected_listing_id', newListing.id);
    } catch (e) {}
    setSelectedListingId(newListing.id);
    setActiveTab(`detail?id=${newListing.id}`);
  };

  const handleSelectListing = (listing) => {
    try {
      localStorage.setItem('asquared_selected_listing_id', listing.id);
    } catch (e) {}
    setSelectedListingId(listing.id);
    setActiveTab(`detail?id=${listing.id}`);
  };

  // If user is not authenticated, display luxury login screen
  if (!currentUser) {
    return <Login onLoginSuccess={(user) => setCurrentUser(user)} />;
  }

  const userRole = currentUser?.role || 'admin';
  const isAllowed = (tab) => featureAccessService.isTabAllowed(userRole, tab);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden">
      {/* View As SuperAdmin Impersonation Banner */}
      {impersonationState && (
        <div className="w-full bg-gradient-to-r from-amber-600 via-amber-500 to-amber-600 text-black px-4 py-1.5 text-xs font-bold flex items-center justify-between shadow-xl z-50 shrink-0 select-none animate-fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 text-black animate-pulse shrink-0" />
            <span className="truncate">
              <strong>SuperAdmin Preview Mode:</strong> Viewing dashboard through the role and permissions of <strong>{currentUser?.name || currentUser?.email}</strong> (<span className="capitalize">{currentUser?.role || 'agent'}</span>)
            </span>
          </div>
          <button
            onClick={handleExitImpersonation}
            className="bg-black hover:bg-neutral-900 text-amber-300 hover:text-white px-3 py-1 rounded-lg text-xs font-bold transition-all shadow-md cursor-pointer shrink-0 ml-2"
          >
            <span>Exit Preview Mode</span>
          </button>
        </div>
      )}

      {/* Main Dashboard Layout with Atmospheric Dubai Skyline & Frosted Glass Architecture */}
      <div 
        className="flex-1 min-h-0 w-full text-[#e2e0cc] p-2 sm:p-2.5 flex gap-2 sm:gap-2.5 box-border font-sans antialiased overflow-hidden selection:bg-[#183153] selection:text-white relative bg-[#040810]"
        style={{
          backgroundImage: "url('./dubai-skyline.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center 35%',
          backgroundAttachment: 'fixed',
        }}
      >
        {/* Subtle Atmospheric Vignette Gradient */}
        <div 
          className="absolute inset-0 pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(4, 8, 16, 0.45) 0%, rgba(4, 8, 16, 0.60) 50%, rgba(4, 8, 16, 0.82) 100%)'
          }}
        />

        {/* Sleek Left Sidebar */}
        <Sidebar 
          activeTab={activeTab} 
          setActiveTab={setActiveTab} 
          currentUser={currentUser}
          onLogout={handleLogout}
          onOpenRaiseTicket={() => setIsRaiseTicketOpen(true)}
          unreadTicketCount={unreadTicketCount}
        />

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative z-10">
          {/* Main Architectural Container: Frosted Glass Pavilion */}
          <main 
            className={`flex-1 rounded-2xl p-4 lg:p-6 relative flex flex-col min-h-0 backdrop-blur-2xl border border-white/15 shadow-2xl ${
              activeTab === 'overview' ? 'overflow-y-auto custom-scrollbar' : 'overflow-hidden'
            }`}
            style={{
              background: 'rgba(12, 24, 41, 0.48)',
              boxShadow: '0 30px 60px -15px rgba(0, 0, 0, 0.85), inset 0 1px 1px 0 rgba(255, 255, 255, 0.25)'
            }}
          >
          <TabErrorBoundary key={activeTab} onReset={() => setActiveTab('overview')}>
            <Suspense fallback={<TabLoadingSkeleton />}>
              {/* Tab Views */}
              {activeTab === 'overview' && isAllowed('overview') && (
                <OverviewDashboard
                  currentUser={currentUser}
                  isImpersonating={impersonationState}
                  onSelectListing={handleSelectListing}
                  onOpenRaiseTicket={() => setIsRaiseTicketOpen(true)}
                  onNavigate={(tab) => {
                    if (isAllowed(tab)) {
                      setActiveTab(tab);
                    }
                  }}
                />
              )}

              {activeTab === 'owners' && isAllowed('owners') && (
                <OwnerDirectory 
                  globalAgentId="6"
                  globalAgentName="Melanie Simsiman" 
                  agentsList={[]}
                />
              )}

              {activeTab === 'buildings' && isAllowed('buildings') && <Buildings />}

              {activeTab === 'search' && isAllowed('search') && <OmniSearch />}

              {activeTab === 'workflows' && isAllowed('workflows') && <WorkflowsDirectory />}

              {activeTab === 'sources' && isAllowed('leads') && (
                <LeadIngestionStudio initialOpenLibrary={true} />
              )}

              {activeTab === 'activity' && isAllowed('activity') && <MyActivity currentUser={currentUser} />}

              {activeTab === 'voice' && isAllowed('voice') && <VoiceAgent />}

              {activeTab === 'agent' && isAllowed('agent') && <AIAgent setActiveTab={setActiveTab} />}

              {activeTab === 'leads' && isAllowed('leads') && (
                <LeadIngestionStudio initialOpenLibrary={initialRoute?.autoOpenLibrary} />
              )}

              {activeTab === 'listing' && isAllowed('listing') && (
                <div className="h-full overflow-y-auto pr-2 custom-scrollbar"><Dashboard
                  onNewListingClick={() => setActiveTab('new')}
                  onSelectListing={handleSelectListing}
                /></div>
              )}

              {activeTab === 'new' && isAllowed('listing') && (
                <div className="h-full overflow-y-auto pr-2 custom-scrollbar"><NewListing 
                  onListingCreated={handleListingCreated} 
                  onBack={() => setActiveTab('listing')}
                /></div>
              )}

              {(activeTab === 'detail' || activeTab.startsWith('detail')) && isAllowed('listing') && (
                <div className="h-full overflow-y-auto pr-2 custom-scrollbar">{selectedListingId ? (
                  <ListingDetail
                    listingId={selectedListingId}
                    onBack={() => {
                      setActiveTab('listing');
                      setSelectedListingId(null);
                    }}
                  />
                ) : (
                  <Dashboard
                    onNewListingClick={() => setActiveTab('new')}
                    onSelectListing={handleSelectListing}
                  />
                )}</div>
              )}

              {activeTab === 'roles' && isAllowed('roles') && (
                <RolesManagement currentUser={currentUser} />
              )}

              {activeTab === 'settings' && isAllowed('settings') && (
                <AccountSettings 
                  currentUser={currentUser} 
                  onLogout={handleLogout}
                  onUpdateUser={(updated) => setCurrentUser(prev => ({ ...prev, ...updated }))}
                />
              )}
              {activeTab === 'tickets' && isAllowed('tickets') && (
                <SupportTickets
                  currentUser={currentUser}
                  onOpenRaiseModal={() => setIsRaiseTicketOpen(true)}
                  onNavigateUrl={handleNavigateFromTicket}
                  initialTicketId={selectedTicketId}
                  onConsumeInitialTicket={() => setSelectedTicketId(null)}
                  unreadTicketCount={unreadTicketCount}
                />
              )}
            </Suspense>
          </TabErrorBoundary>
        </main>
      </div>
      </div>

      {/* Global Omni Search Modal (Summoned via Ctrl + F6 or Cmd + F6 or Top Bar) */}
      {isOmniSearchModalOpen && isAllowed('search') && (
        <div 
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 animate-fade-in"
          onClick={() => setIsOmniSearchModalOpen(false)}
        >
          <div 
            className="w-full max-w-5xl h-[88vh] bg-[#070e1c]/80 backdrop-blur-2xl border border-white/20 rounded-2xl shadow-2xl flex flex-col relative overflow-hidden p-4 sm:p-5"
            style={{
              boxShadow: '0 30px 60px -15px rgba(0, 0, 0, 0.85), inset 0 1px 1px 0 rgba(255, 255, 255, 0.3)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <Suspense fallback={<TabLoadingSkeleton />}>
              <OmniSearch 
                isModal={true} 
                onClose={() => setIsOmniSearchModalOpen(false)} 
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* Global Raise a Ticket Modal */}
      <RaiseTicketModal
        isOpen={isRaiseTicketOpen}
        onClose={() => setIsRaiseTicketOpen(false)}
        currentUser={currentUser}
        activeTab={activeTab}
        onViewTicket={(createdTicket) => {
          setIsRaiseTicketOpen(false);
          setSelectedTicketId(createdTicket?.id || createdTicket || null);
          setActiveTab('tickets');
        }}
      />
    </div>
  );
}
