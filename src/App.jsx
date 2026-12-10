import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Menu, ArrowUpRight } from 'lucide-react';
import Sidebar, { ADMIN_NAV_ITEMS } from './components/Sidebar';
import ManagementLayout from './components/ManagementLayout';
import InstallAppButton from './components/InstallAppButton';
import Dashboard from './pages/Dashboard';
import Updates from './pages/Updates';
import Vehicles from './pages/Vehicles';
import VehicleDetails from './pages/VehicleDetails';
import Stands from './pages/Stands';
import Rentals from './pages/Rentals';
import RentalRequests from './pages/RentalRequests';
import UserManagement from './pages/UserManagement';
import AccountApprovals from './pages/AccountApprovals';
import WalletApprovals from './pages/WalletApprovals';
import Transactions from './pages/Transactions';
import Plans from './pages/Plans';
import SecurityDeposits from './pages/SecurityDeposits';
import DuesManagement from './pages/DuesManagement';
import VehicleServices from './pages/VehicleServices';
import Parts from './pages/Parts';
import Bookings from './pages/Bookings';
import Broadcast from './pages/Broadcast';
import ManagementDashboard from './pages/ManagementDashboard';
import InvoiceTestingCenter from './pages/InvoiceTestingCenter';
import CurrentRent from './pages/CurrentRent';
import Assets from './pages/Assets';
import Login from './pages/Login';
import { AuthProvider, useAuth } from './context/AuthContext';
import './App.css';

const ProtectedRoute = ({ children }) => {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

const Layout = ({ children, noPadding = false }) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('admin_sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const handleToggleCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('admin_sidebar_collapsed', String(next)); } catch {}
      return next;
    });
  };

  const matchedNav = ADMIN_NAV_ITEMS.find(item => location.pathname.includes(item.path));
  const currentTitle = matchedNav?.name || 'Admin Panel';

  return (
    <div className="admin-shell">
      {/* Mobile Header with Hamburger Drawer Toggle */}
      <header className="admin-mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(prev => !prev)}
            aria-label="Open Navigation Menu"
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.16)',
              background: 'rgba(255,255,255,0.08)',
              color: 'white',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            <Menu size={20} />
          </button>

          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '14px', fontWeight: '800', color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentTitle}
            </div>
            <div style={{ fontSize: '10.5px', color: '#38bdf8', fontWeight: '700' }}>
              Localtoto Admin
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <InstallAppButton variant="topbar" />
          <button
            type="button"
            onClick={() => navigate('/management')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              background: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: 'white',
              padding: '6px 9px',
              borderRadius: '7px',
              fontSize: '11px',
              fontWeight: '700',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            <span>Hub</span>
            <ArrowUpRight size={12} />
          </button>
        </div>
      </header>

      <Sidebar
        isMobileOpen={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleCollapse}
      />

      <div className={`admin-main-content${noPadding ? ' no-padding' : ''}`}>
        <div className="admin-main-inner">
          {children}
        </div>
      </div>
    </div>
  );
};

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
          <Route path="/management" element={<ProtectedRoute><ManagementLayout><ManagementDashboard /></ManagementLayout></ProtectedRoute>} />
          <Route path="/operations" element={<ProtectedRoute><ManagementLayout><ManagementDashboard /></ManagementLayout></ProtectedRoute>} />
          <Route path="/current-rent" element={<ProtectedRoute><Layout><CurrentRent /></Layout></ProtectedRoute>} />
          <Route path="/assets" element={<ProtectedRoute><Layout noPadding><Assets /></Layout></ProtectedRoute>} />
          <Route path="/bookings" element={<ProtectedRoute><Layout><Bookings /></Layout></ProtectedRoute>} />
          <Route path="/updates" element={<ProtectedRoute><Layout><Updates /></Layout></ProtectedRoute>} />
          <Route path="/broadcast" element={<ProtectedRoute><Layout><Broadcast /></Layout></ProtectedRoute>} />
          <Route path="/vehicles" element={<Navigate to="/assets?tab=vehicles" replace />} />
          <Route path="/vehicles/:id" element={<ProtectedRoute><Layout><VehicleDetails /></Layout></ProtectedRoute>} />
          <Route path="/services" element={<ProtectedRoute><Layout><VehicleServices /></Layout></ProtectedRoute>} />
          <Route path="/parts" element={<Navigate to="/assets?tab=parts" replace />} />
          <Route path="/stands" element={<Navigate to="/assets?tab=stands" replace />} />
          <Route path="/rentals" element={<ProtectedRoute><Layout><Rentals /></Layout></ProtectedRoute>} />
          <Route path="/rental-requests" element={<ProtectedRoute><Layout><RentalRequests /></Layout></ProtectedRoute>} />
          <Route path="/users" element={<ProtectedRoute><Layout><UserManagement /></Layout></ProtectedRoute>} />
          <Route path="/account-approvals" element={<ProtectedRoute><Layout><AccountApprovals /></Layout></ProtectedRoute>} />
          <Route path="/wallet-approvals" element={<ProtectedRoute><Layout><WalletApprovals /></Layout></ProtectedRoute>} />
          <Route path="/security-deposits" element={<ProtectedRoute><Layout><SecurityDeposits /></Layout></ProtectedRoute>} />
          <Route path="/dues" element={<ProtectedRoute><Layout><DuesManagement /></Layout></ProtectedRoute>} />
          <Route path="/invoices" element={<ProtectedRoute><InvoiceTestingCenter /></ProtectedRoute>} />
          <Route path="/transactions" element={<ProtectedRoute><Layout><Transactions /></Layout></ProtectedRoute>} />
          <Route path="/plans" element={<ProtectedRoute><Layout><Plans /></Layout></ProtectedRoute>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
