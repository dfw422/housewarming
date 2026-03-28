import { useEffect, useState } from 'react';

const initialFormState = {
  location: '',
  lat: '',
  lng: '',
  purchasePrice: '',
  currentValue: '',
  loanBalance: '',
  rate: '',
  rent: '',
  expenses: '',
  reservesAllocated: '',
  loanMode: 'fixed_pi',
  termMonths: '360',
  interestOnlyMonths: '0',
  mortgagePaymentMonthly: '0',
};

async function geocodeLocation(location) {
  const token = import.meta.env.VITE_MAPBOX_TOKEN;
  if (!token) {
    throw new Error('Missing VITE_MAPBOX_TOKEN.');
  }

  const encodedLocation = encodeURIComponent(location);
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodedLocation}.json?limit=1&access_token=${token}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error('Failed to geocode location.');
  }

  const data = await response.json();
  const feature = data.features?.[0];

  if (!feature || !feature.center || feature.center.length < 2) {
    throw new Error('Location not found.');
  }

  return { lng: feature.center[0], lat: feature.center[1] };
}

function AddPropertyForm({ open, mode = 'add', initialValues, onClose, onSubmit }) {
  const [formData, setFormData] = useState(initialFormState);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [geocodeStatus, setGeocodeStatus] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }

    if (mode === 'edit' && initialValues) {
      setFormData({
        location: initialValues.location || '',
        lat: String(initialValues.lat ?? ''),
        lng: String(initialValues.lng ?? ''),
        purchasePrice: String(initialValues.purchasePrice ?? ''),
        currentValue: String(initialValues.currentValue ?? ''),
        loanBalance: String(initialValues.loanBalance ?? ''),
        rate: String(initialValues.rate ?? ''),
        rent: String(initialValues.rent ?? ''),
        expenses: String(initialValues.expenses ?? ''),
        reservesAllocated: String(initialValues.reservesAllocated ?? ''),
        loanMode: initialValues.loanMode || 'fixed_pi',
        termMonths: String(initialValues.termMonths ?? '360'),
        interestOnlyMonths: String(initialValues.interestOnlyMonths ?? '0'),
        mortgagePaymentMonthly: String(initialValues.mortgagePaymentMonthly ?? '0'),
      });
    } else {
      setFormData(initialFormState);
    }

    setError('');
    setWarning('');
    setGeocodeStatus('');
  }, [initialValues, mode, open]);

  if (!open) {
    return null;
  }

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    if (name === 'location') {
      setGeocodeStatus('');
    }
  };

  const handleClose = () => {
    setError('');
    setWarning('');
    setGeocodeStatus('');
    onClose();
  };

  const handleGeocode = async () => {
    const location = formData.location.trim();
    if (!location) {
      setError('Enter a location first.');
      return null;
    }

    setError('');
    setGeocodeStatus('');
    setIsGeocoding(true);

    try {
      const coords = await geocodeLocation(location);
      setFormData((current) => ({
        ...current,
        lat: coords.lat.toFixed(6),
        lng: coords.lng.toFixed(6),
      }));
      setGeocodeStatus('Coordinates found and filled in.');
      return coords;
    } catch (geocodeError) {
      setError(geocodeError.message || 'Could not geocode that location.');
      return null;
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleLocationBlur = async () => {
    if (!formData.location.trim() || formData.lat || formData.lng) {
      return;
    }
    await handleGeocode();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    let lat = Number(formData.lat);
    let lng = Number(formData.lng);

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      const resolved = await handleGeocode();
      if (!resolved) {
        return;
      }

      lat = resolved.lat;
      lng = resolved.lng;
    }

    const payload = {
      location: formData.location.trim(),
      lat,
      lng,
      purchasePrice: Number(formData.purchasePrice),
      currentValue: Number(formData.currentValue),
      loanBalance: Number(formData.loanBalance),
      rate: Number(formData.rate),
      rent: Number(formData.rent),
      expenses: Number(formData.expenses),
      reservesAllocated: Number(formData.reservesAllocated),
      loanMode: formData.loanMode || 'fixed_pi',
      termMonths: Number(formData.termMonths),
      interestOnlyMonths: Number(formData.interestOnlyMonths),
      mortgagePaymentMonthly: Number(formData.mortgagePaymentMonthly),
    };

    const hasInvalidNumber = [
      payload.purchasePrice,
      payload.currentValue,
      payload.loanBalance,
      payload.rate,
      payload.rent,
      payload.expenses,
      payload.reservesAllocated,
      payload.lat,
      payload.lng,
      payload.termMonths,
      payload.interestOnlyMonths,
      payload.mortgagePaymentMonthly,
    ].some((value) => Number.isNaN(value));

    if (!payload.location || hasInvalidNumber) {
      setError('Please complete all Phase 1 inputs with valid values.');
      return;
    }

    if (
      payload.purchasePrice <= 0 ||
      payload.currentValue <= 0 ||
      payload.loanBalance < 0 ||
      payload.rate < 0 ||
      payload.rent < 0 ||
      payload.expenses < 0 ||
      payload.reservesAllocated < 0 ||
      payload.termMonths <= 0 ||
      payload.interestOnlyMonths < 0 ||
      payload.mortgagePaymentMonthly < 0
    ) {
      setError('Numeric inputs must be valid non-negative values.');
      return;
    }

    if (payload.currentValue <= 0 || payload.purchasePrice <= 0) {
      setError('Purchase price and current value must be greater than zero.');
      return;
    }

    if (payload.rate > 25) {
      setError('Rate must be between 0% and 25% for MVP guardrails.');
      return;
    }

    if (payload.interestOnlyMonths > payload.termMonths) {
      setError('Interest-only months cannot exceed the loan term.');
      return;
    }

    const ltv = payload.loanBalance / Math.max(payload.currentValue, 1);
    if (ltv > 1.2) {
      setError('Loan balance is too high versus current value. Check inputs.');
      return;
    }

    if (ltv > 0.9) {
      setWarning('High leverage warning: this property is above 90% LTV.');
    } else {
      setWarning('');
    }

    onSubmit(payload);
    setFormData(initialFormState);
    setWarning('');
    setGeocodeStatus('');
  };

  return (
    <aside className="add-property-panel" aria-label="Add property">
      <header className="add-property-header">
        <h2>{mode === 'edit' ? 'Edit Property' : 'Add Property'}</h2>
        <button type="button" className="add-property-close" onClick={handleClose}>
          Close
        </button>
      </header>

      <form className="add-property-form" onSubmit={handleSubmit}>
        <label>
          Location
          <div className="address-input-row">
            <input
              name="location"
              value={formData.location}
              onChange={handleChange}
              onBlur={handleLocationBlur}
              placeholder="123 Main St, Austin, TX"
            />
            <button type="button" className="geocode-btn" onClick={handleGeocode} disabled={isGeocoding}>
              {isGeocoding ? 'Finding...' : 'Find'}
            </button>
          </div>
        </label>
        {geocodeStatus ? <p className="add-property-info">{geocodeStatus}</p> : null}
        {warning ? <p className="add-property-warning">{warning}</p> : null}

        <label>
          Purchase Price
          <input
            name="purchasePrice"
            type="number"
            min="0"
            step="1000"
            value={formData.purchasePrice}
            onChange={handleChange}
          />
        </label>
        <label>
          Current Value
          <input
            name="currentValue"
            type="number"
            min="0"
            step="1000"
            value={formData.currentValue}
            onChange={handleChange}
          />
        </label>
        <label>
          Loan Balance
          <input
            name="loanBalance"
            type="number"
            min="0"
            step="1000"
            value={formData.loanBalance}
            onChange={handleChange}
          />
        </label>
        <label>
          Rate (%)
          <input
            name="rate"
            type="number"
            min="0"
            step="0.01"
            value={formData.rate}
            onChange={handleChange}
          />
        </label>
        <label>
          Rent (Monthly)
          <input
            name="rent"
            type="number"
            min="0"
            step="100"
            value={formData.rent}
            onChange={handleChange}
          />
        </label>
        <label>
          Expenses (Monthly)
          <input
            name="expenses"
            type="number"
            min="0"
            step="100"
            value={formData.expenses}
            onChange={handleChange}
          />
        </label>
        <label>
          Reserves Allocated
          <input
            name="reservesAllocated"
            type="number"
            min="0"
            step="1000"
            value={formData.reservesAllocated}
            onChange={handleChange}
          />
        </label>
        <label>
          Loan Mode
          <select name="loanMode" value={formData.loanMode} onChange={handleChange}>
            <option value="fixed_pi">Fixed P&amp;I</option>
            <option value="interest_only">Interest Only</option>
            <option value="payment">Fixed Payment</option>
          </select>
        </label>
        <label>
          Term (months)
          <input
            name="termMonths"
            type="number"
            min="1"
            step="1"
            value={formData.termMonths}
            onChange={handleChange}
          />
        </label>
        <label>
          Interest-Only Months
          <input
            name="interestOnlyMonths"
            type="number"
            min="0"
            step="1"
            value={formData.interestOnlyMonths}
            onChange={handleChange}
          />
        </label>
        {formData.loanMode === 'payment' ? (
          <label>
            Mortgage Payment (Monthly)
            <input
              name="mortgagePaymentMonthly"
              type="number"
              min="0"
              step="1"
              value={formData.mortgagePaymentMonthly}
              onChange={handleChange}
            />
          </label>
        ) : null}

        {error ? <p className="add-property-error">{error}</p> : null}

        <button type="submit" className="add-property-submit" disabled={isGeocoding}>
          {mode === 'edit' ? 'Save Changes' : 'Add To Map'}
        </button>
      </form>
    </aside>
  );
}

export default AddPropertyForm;
