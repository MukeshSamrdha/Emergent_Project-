import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Boxes,
  Building2,
  CheckSquare,
  ClipboardList,
  CreditCard,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  ShoppingCart,
  ShieldCheck,
  Truck,
  UserCog,
  Users,
  Warehouse,
} from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_SECTIONS = [
  {
    label: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/inventory', label: 'Inventory', icon: Boxes },
      { to: '/orders', label: 'Orders', icon: ShoppingCart },
      { to: '/shipments', label: 'Shipments', icon: Truck },
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/suppliers', label: 'Suppliers', icon: Warehouse },
      { to: '/procurement', label: 'Procurement', icon: ClipboardList },
      { to: '/procurement/purchase-orders', label: 'Purchase Orders', icon: FileText },
    ],
  },
  {
    label: 'Finance',
    items: [
      { to: '/finance', label: 'Finance Overview', icon: CreditCard },
      { to: '/finance/invoices', label: 'Invoices', icon: FileText },
      { to: '/finance/payments', label: 'Payments', icon: CreditCard },
    ],
  },
  {
    label: 'Agentic AI',
    items: [
      { to: '/ai-assistant', label: 'AI Assistant', icon: Bot },
      { to: '/approvals', label: 'Approval Centre', icon: CheckSquare },
      { to: '/agents/activity', label: 'Agent Activity', icon: Activity },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/settings/users', label: 'Users & Roles', icon: UserCog },
      { to: '/settings/organization', label: 'Organization', icon: Building2 },
      { to: '/settings/profile', label: 'Profile & Security', icon: ShieldCheck },
    ],
  },
];

export default function AppShell() {
  const { user, organization, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!organization) return;
    let active = true;
    apiClient
      .get('/notifications?unreadOnly=true&limit=1')
      .then((res) => {
        if (active) setUnreadCount(res.data?.meta?.unreadCount || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [organization]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="sp-shell">
      <aside className={`sp-sidebar${sidebarOpen ? ' open' : ''}`}>
        <div className="sp-sidebar-header">
          <NavLink to="/dashboard" className="sp-brand" onClick={() => setSidebarOpen(false)}>
            <span className="sp-brand-badge">
              <Layers size={18} />
            </span>
            <div>
              <div style={{ lineHeight: 1.1 }}>StockPilot</div>
              <div className="sp-muted" style={{ fontSize: '0.72rem', fontWeight: 500 }}>
                {organization?.name || 'Platform Admin'}
              </div>
            </div>
          </NavLink>
        </div>

        <nav className="sp-sidebar-nav" aria-label="Workspace navigation">
          {NAV_SECTIONS.map((sec) => (
            <div key={sec.label}>
              <div className="sp-nav-section-label">{sec.label}</div>
              {sec.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/procurement' || item.to === '/finance'}
                    className={({ isActive }) => `sp-side-link${isActive ? ' active' : ''}`}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="sp-main-area">
        <header className="sp-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="sp-btn sp-btn-sm sp-btn-secondary sp-mobile-only"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              <Menu size={16} />
            </button>
            <span className="sp-badge sp-badge-info">{user?.role?.replaceAll('_', ' ')}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <NavLink to="/notifications" className="sp-btn sp-btn-sm sp-btn-secondary">
              <Bell size={15} />
              <span>{unreadCount > 0 ? `${unreadCount} unread` : 'Alerts'}</span>
            </NavLink>
            <span className="sp-muted">
              {user?.firstName} {user?.lastName}
            </span>
            <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={handleLogout}>
              <LogOut size={15} />
              Logout
            </button>
          </div>
        </header>

        <main className="sp-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
