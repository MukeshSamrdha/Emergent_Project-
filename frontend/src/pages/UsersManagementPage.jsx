import { useCallback, useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { ErrorBanner, LoadingState, Modal, PageHeader, StatusBadge } from '../components/ui.jsx';

const TENANT_ROLES = [
  'BUSINESS_OWNER',
  'BUSINESS_ADMIN',
  'INVENTORY_MANAGER',
  'PROCUREMENT_MANAGER',
  'FINANCE_MANAGER',
  'SALES_EMPLOYEE',
  'WAREHOUSE_EMPLOYEE',
  'SUPPLIER',
  'RETAILER',
];

export default function UsersManagementPage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [users, setUsers] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    role: 'SALES_EMPLOYEE',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isSuperAdmin) {
        const res = await apiClient.get('/super-admin/organizations');
        setOrgs(res.data.data || []);
      } else {
        const res = await apiClient.get('/users?limit=100');
        setUsers(res.data.data || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleInvite = async (e) => {
    e.preventDefault();
    try {
      await apiClient.post('/users/invite', inviteForm);
      notify('User invitation sent', 'success');
      setShowInvite(false);
      setInviteForm({ firstName: '', lastName: '', email: '', role: 'SALES_EMPLOYEE' });
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleRoleChange = async (userId, role) => {
    try {
      await apiClient.patch(`/users/${userId}/role`, { role });
      notify('User role updated', 'success');
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleStatusToggle = async (u) => {
    const status = u.status === 'ACTIVE' ? 'DEACTIVATED' : 'ACTIVE';
    try {
      await apiClient.patch(`/users/${u.id}/status`, { status });
      notify(`User ${status.toLowerCase()}`, 'success');
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const toggleOrgStatus = async (org) => {
    const status = org.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiClient.patch(`/super-admin/organizations/${org._id}/status`, { status });
      notify(`Organization marked ${status}`, 'success');
      loadData();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={isSuperAdmin ? 'Platform Organizations (Super Admin)' : 'User & Role Management'}
        subtitle={
          isSuperAdmin
            ? 'Manage registered tenant workspaces across StockPilot.'
            : 'Invite team members, assign RBAC roles, and manage account access.'
        }
        actions={
          !isSuperAdmin && (
            <button type="button" className="sp-btn sp-btn-primary" onClick={() => setShowInvite(true)}>
              <UserPlus size={15} />
              Invite User
            </button>
          )
        }
      />

      <ErrorBanner message={error} onRetry={loadData} />

      {loading ? (
        <LoadingState />
      ) : isSuperAdmin ? (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Organization</th>
                <th>Slug</th>
                <th>Currency</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((o) => (
                <tr key={o._id}>
                  <td><strong>{o.name}</strong></td>
                  <td className="sp-mono">{o.slug}</td>
                  <td>{o.currency}</td>
                  <td><StatusBadge status={o.status} /></td>
                  <td>
                    <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => toggleOrgStatus(o)}>
                      {o.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="sp-card sp-table-wrap">
          <table className="sp-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Access</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.firstName} {u.lastName}</strong></td>
                  <td>{u.email}</td>
                  <td>
                    <select
                      className="sp-select"
                      style={{ maxWidth: 210 }}
                      value={u.role}
                      onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    >
                      {TENANT_ROLES.map((r) => (
                        <option key={r} value={r}>{r.replaceAll('_', ' ')}</option>
                      ))}
                    </select>
                  </td>
                  <td><StatusBadge status={u.status} /></td>
                  <td>
                    {u.status !== 'INVITED' && u.id !== user.id && (
                      <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={() => handleStatusToggle(u)}>
                        {u.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showInvite} title="Invite Team Member" onClose={() => setShowInvite(false)}>
        <form onSubmit={handleInvite}>
          <div className="sp-grid sp-grid-2">
            <div className="sp-field">
              <label className="sp-label">First Name</label>
              <input className="sp-input" required value={inviteForm.firstName} onChange={(e) => setInviteForm({ ...inviteForm, firstName: e.target.value })} />
            </div>
            <div className="sp-field">
              <label className="sp-label">Last Name</label>
              <input className="sp-input" required value={inviteForm.lastName} onChange={(e) => setInviteForm({ ...inviteForm, lastName: e.target.value })} />
            </div>
          </div>
          <div className="sp-field">
            <label className="sp-label">Email</label>
            <input type="email" className="sp-input" required value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
          </div>
          <div className="sp-field">
            <label className="sp-label">Role</label>
            <select className="sp-select" value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
              {TENANT_ROLES.map((r) => <option key={r} value={r}>{r.replaceAll('_', ' ')}</option>)}
            </select>
          </div>
          <button type="submit" className="sp-btn sp-btn-primary">Send Invitation</button>
        </form>
      </Modal>
    </div>
  );
}
