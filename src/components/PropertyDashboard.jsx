import { useEffect, useState } from 'react';

function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatPercent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatRate(value) {
  return `${value.toFixed(2)}%`;
}

function formatRatio(value) {
  if (value === null || !Number.isFinite(value)) {
    return 'N/A';
  }

  return value.toFixed(2);
}

function mapToEditForm(property) {
  return {
    location: property.location || '',
    lat: String(property.lat ?? ''),
    lng: String(property.lng ?? ''),
    purchasePrice: String(property.purchasePrice ?? ''),
    currentValue: String(property.currentValue ?? ''),
    loanBalance: String(property.loanBalance ?? ''),
    rate: String(property.rate ?? ''),
    rent: String(property.rent ?? ''),
    expenses: String(property.expenses ?? ''),
    reservesAllocated: String(property.reservesAllocated ?? ''),
  };
}

function PropertyDashboard({
  property,
  metrics,
  portfolio,
  onOpenWorkspace,
  onSaveEdit,
  onDuplicate,
  onDelete,
  onClose,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!property) {
      setIsEditing(false);
      setForm(null);
      setError('');
      setMessage('');
      setIsSaving(false);
      setIsDeleting(false);
      return;
    }

    setIsEditing(false);
    setForm(mapToEditForm(property));
    setError('');
    setMessage('');
    setIsSaving(false);
    setIsDeleting(false);
  }, [property]);

  if (!property || !metrics) {
    return null;
  }

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSave = async () => {
    if (!form) {
      return;
    }

    setError('');

    const payload = {
      location: form.location.trim(),
      lat: Number(form.lat),
      lng: Number(form.lng),
      purchasePrice: Number(form.purchasePrice),
      currentValue: Number(form.currentValue),
      loanBalance: Number(form.loanBalance),
      rate: Number(form.rate),
      rent: Number(form.rent),
      expenses: Number(form.expenses),
      reservesAllocated: Number(form.reservesAllocated),
    };

    const hasInvalidNumber = [
      payload.lat,
      payload.lng,
      payload.purchasePrice,
      payload.currentValue,
      payload.loanBalance,
      payload.rate,
      payload.rent,
      payload.expenses,
      payload.reservesAllocated,
    ].some((value) => Number.isNaN(value));

    if (!payload.location || hasInvalidNumber) {
      setError('Please complete all fields with valid values.');
      return;
    }

    if (payload.currentValue <= 0 || payload.purchasePrice <= 0) {
      setError('Purchase price and current value must be above zero.');
      return;
    }
    if (payload.loanBalance < 0 || payload.rent < 0 || payload.expenses < 0 || payload.reservesAllocated < 0) {
      setError('Loan, rent, expenses, and reserves cannot be negative.');
      return;
    }
    if (payload.rate < 0 || payload.rate > 25) {
      setError('Rate must be between 0% and 25% for MVP guardrails.');
      return;
    }
    if (payload.loanBalance > payload.currentValue * 1.2) {
      setError('Loan balance is too high versus current value. Check inputs.');
      return;
    }

    setIsSaving(true);
    const result = await onSaveEdit(property.id, payload);
    setIsSaving(false);

    if (!result?.ok) {
      setError(result?.error || 'Could not save property.');
      return;
    }

    setIsEditing(false);
    setMessage('Property saved.');
    setTimeout(() => setMessage(''), 2200);
  };

  const inputs = [
    { label: 'Purchase Price', value: formatCurrency(property.purchasePrice) },
    { label: 'Current Value', value: formatCurrency(property.currentValue) },
    { label: 'Loan Balance', value: formatCurrency(property.loanBalance) },
    { label: 'Rate', value: formatRate(property.rate) },
    { label: 'Rent', value: `${formatCurrency(property.rent)} / mo` },
    { label: 'Expenses', value: `${formatCurrency(property.expenses)} / mo` },
    { label: 'Reserves Allocated', value: formatCurrency(property.reservesAllocated) },
  ];

  const outputs = [
    { label: 'LTV', value: formatPercent(metrics.ltv) },
    { label: 'DSCR', value: formatRatio(metrics.dscr) },
    { label: 'Cash Flow', value: `${formatCurrency(metrics.cashFlow)} / mo` },
    { label: 'Equity', value: formatCurrency(metrics.equity) },
  ];

  return (
    <aside className="property-dashboard" aria-label="Property management dashboard">
      <header className="dashboard-header">
        <div>
          <p className="dashboard-eyebrow">Phase 1 Asset View</p>
          <h2>{property.name}</h2>
          <p className="dashboard-address">{property.location}</p>
        </div>
        <div className="dashboard-header-actions">
          {isEditing ? (
            <>
              <button type="button" className="dashboard-close" onClick={handleSave} disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="dashboard-close"
                onClick={() => {
                  setForm(mapToEditForm(property));
                  setError('');
                  setIsEditing(false);
                }}
                disabled={isSaving}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" className="dashboard-close" onClick={onOpenWorkspace}>
                Workspace
              </button>
              <button
                type="button"
                className="dashboard-close"
                onClick={async () => {
                  if (!onDuplicate) {
                    return;
                  }
                  setError('');
                  setMessage('');
                  const result = await onDuplicate(property.id);
                  if (!result?.ok) {
                    setError(result?.error || 'Could not duplicate property.');
                    return;
                  }
                  setMessage('Property duplicated.');
                  setTimeout(() => setMessage(''), 2200);
                }}
              >
                Duplicate
              </button>
              <button type="button" className="dashboard-close" onClick={() => setIsEditing(true)}>
                Edit
              </button>
              <button
                type="button"
                className="dashboard-close danger"
                disabled={isDeleting}
                onClick={async () => {
                  if (!onDelete) {
                    return;
                  }
                  const confirmed = window.confirm('Delete this property permanently?');
                  if (!confirmed) {
                    return;
                  }
                  setIsDeleting(true);
                  setError('');
                  setMessage('');
                  const result = await onDelete(property.id);
                  setIsDeleting(false);
                  if (!result?.ok) {
                    setError(result?.error || 'Could not delete property.');
                    return;
                  }
                }}
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </>
          )}
          <button type="button" className="dashboard-close" onClick={onClose} aria-label="Close dashboard">
            Close
          </button>
        </div>
      </header>

      {isEditing ? (
        <section className="dashboard-section">
          <h3>Edit Property</h3>
          <div className="dashboard-edit-grid">
            <label>
              Location
              <input name="location" value={form?.location || ''} onChange={handleFieldChange} />
            </label>
            <label>
              Latitude
              <input name="lat" type="number" step="0.0001" value={form?.lat || ''} onChange={handleFieldChange} />
            </label>
            <label>
              Longitude
              <input name="lng" type="number" step="0.0001" value={form?.lng || ''} onChange={handleFieldChange} />
            </label>
            <label>
              Purchase Price
              <input
                name="purchasePrice"
                type="number"
                min="0"
                step="1000"
                value={form?.purchasePrice || ''}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Current Value
              <input
                name="currentValue"
                type="number"
                min="0"
                step="1000"
                value={form?.currentValue || ''}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Loan Balance
              <input
                name="loanBalance"
                type="number"
                min="0"
                step="1000"
                value={form?.loanBalance || ''}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Rate (%)
              <input
                name="rate"
                type="number"
                min="0"
                step="0.01"
                value={form?.rate || ''}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Rent (Monthly)
              <input
                name="rent"
                type="number"
                min="0"
                step="100"
                value={form?.rent || ''}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Expenses (Monthly)
              <input
                name="expenses"
                type="number"
                min="0"
                step="100"
                value={form?.expenses || ''}
                onChange={handleFieldChange}
              />
            </label>
            <label>
              Reserves Allocated
              <input
                name="reservesAllocated"
                type="number"
                min="0"
                step="1000"
                value={form?.reservesAllocated || ''}
                onChange={handleFieldChange}
              />
            </label>
          </div>
          {error ? <p className="dashboard-edit-error">{error}</p> : null}
        </section>
      ) : (
        <section className="dashboard-section">
          <h3>Property Inputs</h3>
          <div className="dashboard-operating-grid">
            {inputs.map((item) => (
              <div key={item.label} className="dashboard-operating-row">
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="dashboard-section">
        <h3>Property Outputs</h3>
        <div className="dashboard-kpi-grid">
          {outputs.map((item) => (
            <div key={item.label} className="dashboard-kpi-card">
              <span>{item.label}</span>
              <strong>{item.value}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="dashboard-section">
        <h3>Portfolio Concentration by Market</h3>
        <div className="dashboard-operating-grid">
          {portfolio.concentrationByMarket.map((item) => (
            <div key={item.market} className="dashboard-operating-row">
              <span>{item.market}</span>
              <strong>{formatPercent(item.sharePct)}</strong>
            </div>
          ))}
        </div>
      </section>
      {!isEditing && message ? <p className="dashboard-edit-info">{message}</p> : null}
      {!isEditing && error ? <p className="dashboard-edit-error">{error}</p> : null}
    </aside>
  );
}

export default PropertyDashboard;
