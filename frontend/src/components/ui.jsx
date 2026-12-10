import { useEffect } from 'react';
import { X } from 'lucide-react';

export function formatCurrency(amount, currency = 'INR') {
  const num = Number(amount || 0);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function formatDate(value) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="sp-page-header">
      <div>
        <h1 className="sp-page-title">{title}</h1>
        {subtitle && <p className="sp-muted" style={{ margin: 0 }}>{subtitle}</p>}
      </div>
      {actions && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = String(status || 'UNKNOWN').toUpperCase();
  let cls = 'sp-badge-neutral';
  if (
    ['ACTIVE', 'APPROVED', 'DELIVERED', 'RECEIVED', 'PAID', 'EXECUTED', 'COMPLETED', 'CAPTURED', 'SUCCESS', 'UP', 'READY'].includes(s)
  ) {
    cls = 'sp-badge-success';
  } else if (
    ['PENDING', 'PENDING_APPROVAL', 'WAITING_FOR_APPROVAL', 'PARTIALLY_PAID', 'PARTIALLY_RECEIVED', 'PARTIALLY_DELIVERED', 'RUNNING', 'IN_TRANSIT', 'DISPATCHED', 'PROCESSING', 'VALIDATED', 'SUBMITTED', 'DEGRADED'].includes(s)
  ) {
    cls = 'sp-badge-warning';
  } else if (
    ['CANCELLED', 'REJECTED', 'FAILED', 'FAILED_DELIVERY', 'OVERDUE', 'VOID', 'SUSPENDED', 'DEACTIVATED', 'DENIED', 'DOWN', 'EXECUTION_FAILED', 'CREDIT_HOLD'].includes(s)
  ) {
    cls = 'sp-badge-danger';
  } else if (['ISSUED', 'DRAFT', 'READY_FOR_DISPATCH', 'CONFIRMED', 'ORDERED'].includes(s)) {
    cls = 'sp-badge-info';
  }
  return <span className={`sp-badge ${cls}`}>{s.replaceAll('_', ' ')}</span>;
}

export function LoadingState({ label = 'Loading records...' }) {
  return (
    <div className="sp-card" style={{ textAlign: 'center', padding: 40 }}>
      <p className="sp-muted" style={{ margin: 0 }}>{label}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="sp-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="sp-btn sp-btn-sm sp-btn-secondary" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="sp-card" style={{ textAlign: 'center', padding: 40 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem' }}>{title}</h3>
      {description && <p className="sp-muted" style={{ margin: '0 0 16px' }}>{description}</p>}
      {action}
    </div>
  );
}

export function Modal({ open, title, onClose, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="sp-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="sp-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: '1.1rem' }}>{title}</h3>
          <button
            type="button"
            className="sp-btn sp-btn-sm sp-btn-secondary"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
