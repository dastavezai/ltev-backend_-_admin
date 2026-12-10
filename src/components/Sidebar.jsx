import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, ShieldCheck, Wallet, LogOut, FileText, ClipboardList,
  ShieldAlert, Megaphone, Wrench, CalendarCheck, Briefcase, CalendarDays, Boxes,
  AlertTriangle, Settings, ChevronLeft, ChevronRight, X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import InstallAppButton from './InstallAppButton';

export const ADMIN_NAV_ITEMS = [
  { name: 'Dashboard', path: '/dashboard', icon: <LayoutDashboard size={20} /> },
  { name: 'Management Portal', path: '/management', icon: <Briefcase size={20} /> },
  { name: 'Current Rent', path: '/current-rent', icon: <CalendarDays size={20} /> },
  { name: 'Assets', path: '/assets', icon: <Boxes size={20} /> },
  { name: 'Riders', path: '/users', icon: <Users size={20} /> },
  { name: 'Dues Management', path: '/dues', icon: <AlertTriangle size={20} /> },
  { name: 'Bookings & Dues', path: '/bookings', icon: <CalendarCheck size={20} /> },
  { name: 'Broadcast', path: '/broadcast', icon: <Megaphone size={20} /> },
  { name: 'Vehicle Services', path: '/services', icon: <Wrench size={20} /> },
  { name: 'Rentals', path: '/rentals', icon: <FileText size={20} /> },
  { name: 'Rental Requests', path: '/rental-requests', icon: <ClipboardList size={20} /> },
  { name: 'Account Approvals', path: '/account-approvals', icon: <ShieldCheck size={20} /> },
  { name: 'Wallet Approvals', path: '/wallet-approvals', icon: <Wallet size={20} /> },
  { name: 'Security Deposits', path: '/security-deposits', icon: <ShieldAlert size={20} /> },
  { name: 'Transactions', path: '/transactions', icon: <Wallet size={20} /> },
  { name: 'Settings', path: '/plans', icon: <Settings size={20} /> },
];

export default function Sidebar({
  isMobileOpen = false,
  onCloseMobile = () => {},
  isCollapsed = false,
  onToggleCollapse = () => {}
}) {
  const location = useLocation();
  const { logout } = useAuth();

  // In mobile drawer, always show full expanded labels even if desktop was collapsed
  const hideLabels = isCollapsed && !isMobileOpen;

  return (
    <>
      <div
        className={`admin-sidebar-backdrop${isMobileOpen ? ' open' : ''}`}
        onClick={onCloseMobile}
      />

      <aside className={`admin-sidebar-panel${hideLabels ? ' collapsed' : ''}${isMobileOpen ? ' mobile-open' : ''}`}>
        <div
          style={{
            padding: hideLabels ? '0' : '0 8px',
            marginBottom: '26px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: hideLabels ? 'center' : 'space-between',
            gap: '10px',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '11px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '11px',
                background: 'linear-gradient(135deg, #38bdf8 0%, #3b82f6 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(56, 189, 248, 0.4)',
                flexShrink: 0
              }}
            >
              <span style={{ fontWeight: 'bold', fontSize: '19px', color: 'white' }}>L</span>
            </div>
            {!hideLabels && (
              <h2 style={{ fontSize: '23px', fontWeight: '800', letterSpacing: '-0.5px', margin: 0, whiteSpace: 'nowrap' }}>
                <span style={{ color: 'white' }}>Local</span><span style={{ color: '#38bdf8' }}>toto</span>
              </h2>
            )}
          </div>

          <button
            type="button"
            className="admin-sidebar-collapse-btn"
            onClick={onToggleCollapse}
            title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.14)',
              background: 'rgba(255,255,255,0.06)',
              color: '#94a3b8',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
            {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          <button
            type="button"
            className="admin-sidebar-close-btn"
            onClick={onCloseMobile}
            title="Close Menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, overflowY: 'auto', paddingRight: '4px', margin: '0 -4px 0 0' }}>
          {!hideLabels && (
            <div style={{ fontSize: '11px', fontWeight: '600', color: '#64748b', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px', paddingLeft: '12px', flexShrink: 0 }}>
              Menu
            </div>
          )}
          {ADMIN_NAV_ITEMS.map((item) => {
            const isActive = location.pathname.includes(item.path) ||
              (item.path === '/assets' && (
                location.pathname.startsWith('/vehicles') ||
                location.pathname.startsWith('/parts') ||
                location.pathname.startsWith('/stands')
              ));
            return (
              <Link
                key={item.name}
                to={item.path}
                onClick={onCloseMobile}
                title={item.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: hideLabels ? 'center' : 'flex-start',
                  gap: '13px',
                  color: isActive ? 'white' : '#94a3b8',
                  textDecoration: 'none',
                  padding: hideLabels ? '12px 0' : '12px 14px',
                  background: isActive ? 'linear-gradient(90deg, rgba(56, 189, 248, 0.16) 0%, transparent 100%)' : 'transparent',
                  borderRadius: '11px',
                  fontWeight: isActive ? '600' : '500',
                  transition: 'all 0.2s ease',
                  borderLeft: hideLabels ? 'none' : (isActive ? '4px solid #38bdf8' : '4px solid transparent'),
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.color = 'white';
                    e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.color = '#94a3b8';
                    e.currentTarget.style.background = 'transparent';
                  }
                }}
              >
                <div style={{ color: isActive ? '#38bdf8' : 'inherit', transition: 'color 0.2s', flexShrink: 0 }}>{item.icon}</div>
                {!hideLabels && (
                  <span style={{ fontSize: '14.5px', flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.name}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div style={{ marginTop: 'auto', paddingTop: '14px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
          <InstallAppButton variant="sidebar" collapsed={hideLabels} />

          <button
            type="button"
            onClick={logout}
            title="Logout Account"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: hideLabels ? 'center' : 'flex-start',
              gap: '12px',
              width: '100%',
              padding: hideLabels ? '12px 0' : '12px 14px',
              background: 'transparent',
              border: 'none',
              color: '#f87171',
              fontWeight: '600',
              cursor: 'pointer',
              borderRadius: '12px',
              transition: 'background 0.2s'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.1)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
          >
            <LogOut size={19} />
            {!hideLabels && <span style={{ fontSize: '14.5px' }}>Logout Account</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
