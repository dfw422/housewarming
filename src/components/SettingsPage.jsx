import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../utils/supabase';

const PLAN_CONFIG = {
  starter: { label: 'Starter', price: '$29.99/mo' },
  pro: { label: 'Pro', price: '$79.99/mo' },
};

function formatEventTime(iso) {
  if (!iso) {
    return '';
  }
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPlan(planKey) {
  const plan = PLAN_CONFIG[planKey];
  return plan ? `${plan.label} (${plan.price})` : 'No active plan';
}

function SettingsPage({ user, onSignOut, onExportCsv, auditEvents = [], entitlements }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [billingEmail, setBillingEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [profileError, setProfileError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [billingError, setBillingError] = useState('');
  const [billingMessage, setBillingMessage] = useState('');
  const [billingStatus, setBillingStatus] = useState({
    status: 'inactive',
    planKey: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  });
  const [isBillingLoading, setIsBillingLoading] = useState(false);
  const [isPortalLoading, setIsPortalLoading] = useState(false);
  const [checkoutPlanLoading, setCheckoutPlanLoading] = useState('');

  const billingApiUrl = import.meta.env.VITE_BILLING_API_URL || 'http://localhost:8787';
  const fallbackBillingPortalUrl = import.meta.env.VITE_BILLING_PORTAL_URL || '';

  const memberSince = useMemo(() => {
    if (!user?.created_at) {
      return '-';
    }
    return new Date(user.created_at).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [user?.created_at]);

  useEffect(() => {
    const metadata = user?.user_metadata || {};
    setFullName(metadata.full_name || '');
    setBillingEmail(metadata.billing_email || user?.email || '');
    setEmail(user?.email || '');
    setProfileMessage('');
    setPasswordMessage('');
    setProfileError('');
    setPasswordError('');
  }, [user?.email, user?.id, user?.user_metadata]);

  useEffect(() => {
    let ignore = false;

    async function loadBillingStatus() {
      setIsBillingLoading(true);
      setBillingError('');

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!session?.access_token) {
          if (!ignore) {
            setBillingStatus({
              status: 'inactive',
              planKey: null,
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
            });
          }
          return;
        }

        const response = await fetch(`${billingApiUrl}/api/billing/subscription`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || 'Could not load billing state.');
        }

        if (!ignore) {
          setBillingStatus(payload);
        }
      } catch (error) {
        if (!ignore) {
          setBillingError(error.message || 'Could not load billing state.');
        }
      } finally {
        if (!ignore) {
          setIsBillingLoading(false);
        }
      }
    }

    loadBillingStatus();

    return () => {
      ignore = true;
    };
  }, [billingApiUrl, user?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const billingState = params.get('billing');
    if (billingState === 'success') {
      setBillingMessage('Checkout completed. Billing status will refresh shortly.');
    } else if (billingState === 'cancelled') {
      setBillingMessage('Checkout cancelled.');
    }
  }, []);

  const handleSaveProfile = async () => {
    setProfileError('');
    setProfileMessage('');

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = fullName.trim();
    const normalizedBillingEmail = billingEmail.trim().toLowerCase();

    const nextData = {};
    const currentData = user?.user_metadata || {};

    if (normalizedName !== (currentData.full_name || '')) {
      nextData.full_name = normalizedName;
    }
    if (normalizedBillingEmail !== (currentData.billing_email || user?.email || '')) {
      nextData.billing_email = normalizedBillingEmail;
    }

    const updatePayload = {};
    if (normalizedEmail && normalizedEmail !== (user?.email || '').toLowerCase()) {
      updatePayload.email = normalizedEmail;
    }
    if (Object.keys(nextData).length > 0) {
      updatePayload.data = nextData;
    }

    if (Object.keys(updatePayload).length === 0) {
      setProfileMessage('No account changes to save.');
      return;
    }

    setIsSavingProfile(true);
    const { error } = await supabase.auth.updateUser(updatePayload);
    setIsSavingProfile(false);

    if (error) {
      setProfileError(error.message || 'Could not update account.');
      return;
    }

    setProfileMessage(
      updatePayload.email
        ? 'Account updated. Confirm your new email if verification is enabled.'
        : 'Account details saved.'
    );
  };

  const handleSavePassword = async () => {
    setPasswordError('');
    setPasswordMessage('');

    if (!newPassword || newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setIsSavingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setIsSavingPassword(false);

    if (error) {
      setPasswordError(error.message || 'Could not update password.');
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    setPasswordMessage('Password updated.');
  };

  const handleStartCheckout = async (planKey) => {
    setBillingError('');
    setBillingMessage('');
    setCheckoutPlanLoading(planKey);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error('Please sign in again.');
      }

      const response = await fetch(`${billingApiUrl}/api/billing/create-checkout-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ planKey }),
      });

      const payload = await response.json();
      if (!response.ok || !payload.url) {
        throw new Error(payload.error || 'Could not create checkout session.');
      }

      window.location.href = payload.url;
    } catch (error) {
      setBillingError(error.message || 'Could not start checkout.');
      setCheckoutPlanLoading('');
    }
  };

  const handleOpenBillingPortal = async () => {
    setBillingError('');
    setBillingMessage('');
    setIsPortalLoading(true);

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error('Please sign in again.');
      }

      const response = await fetch(`${billingApiUrl}/api/billing/create-portal-session`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const payload = await response.json();
      if (!response.ok || !payload.url) {
        if (fallbackBillingPortalUrl) {
          window.open(fallbackBillingPortalUrl, '_blank', 'noreferrer');
          return;
        }
        throw new Error(payload.error || 'Could not open billing portal.');
      }

      window.location.href = payload.url;
    } catch (error) {
      setBillingError(error.message || 'Could not open billing portal.');
    } finally {
      setIsPortalLoading(false);
    }
  };

  return (
    <section className="settings-page">
      <header className="settings-header">
        <h2>Settings</h2>
        <p>Manage your account, security, and billing.</p>
      </header>

      <div className="settings-grid">
        <article className="settings-card">
          <h3>Account</h3>
          <label>
            Full name
            <input
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Your name"
            />
          </label>
          <label>
            Login email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@firm.com"
            />
          </label>
          <label>
            Billing email
            <input
              type="email"
              value={billingEmail}
              onChange={(event) => setBillingEmail(event.target.value)}
              placeholder="billing@firm.com"
            />
          </label>
          <div className="settings-actions">
            <button type="button" onClick={handleSaveProfile} disabled={isSavingProfile}>
              {isSavingProfile ? 'Saving...' : 'Save Account'}
            </button>
          </div>
          {profileError ? <p className="settings-error">{profileError}</p> : null}
          {profileMessage ? <p className="settings-info">{profileMessage}</p> : null}
        </article>

        <article className="settings-card">
          <h3>Security</h3>
          <p className="settings-meta">Member since {memberSince}</p>
          <label>
            New password
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Minimum 8 characters"
            />
          </label>
          <label>
            Confirm password
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Re-enter password"
            />
          </label>
          <div className="settings-actions">
            <button type="button" onClick={handleSavePassword} disabled={isSavingPassword}>
              {isSavingPassword ? 'Saving...' : 'Update Password'}
            </button>
            <button type="button" className="settings-ghost-btn" onClick={onSignOut}>
              Sign Out
            </button>
          </div>
          {passwordError ? <p className="settings-error">{passwordError}</p> : null}
          {passwordMessage ? <p className="settings-info">{passwordMessage}</p> : null}
        </article>

        <article className="settings-card">
          <h3>Billing</h3>
          <p className="settings-meta">
            Current status: {isBillingLoading ? 'Loading...' : billingStatus.status || 'inactive'}
          </p>
          <p className="settings-meta">Current plan: {formatPlan(billingStatus.planKey)}</p>
          {billingStatus.currentPeriodEnd ? (
            <p className="settings-meta">
              Renews: {new Date(billingStatus.currentPeriodEnd).toLocaleDateString('en-US')}
            </p>
          ) : null}
          {billingStatus.cancelAtPeriodEnd ? (
            <p className="settings-footnote">Subscription set to cancel at period end.</p>
          ) : null}

          <div className="settings-plan-list">
            {Object.entries(PLAN_CONFIG).map(([planKey, plan]) => (
              <button
                key={planKey}
                type="button"
                className="settings-plan-btn"
                onClick={() => handleStartCheckout(planKey)}
                disabled={checkoutPlanLoading === planKey}
              >
                {checkoutPlanLoading === planKey
                  ? 'Redirecting...'
                  : `Choose ${plan.label} (${plan.price})`}
              </button>
            ))}
          </div>

          <div className="settings-actions">
            <button type="button" className="settings-ghost-btn" onClick={handleOpenBillingPortal} disabled={isPortalLoading}>
              {isPortalLoading ? 'Opening...' : 'Manage Billing'}
            </button>
          </div>

          {billingError ? <p className="settings-error">{billingError}</p> : null}
          {billingMessage ? <p className="settings-info">{billingMessage}</p> : null}
        </article>

        <article className="settings-card">
          <h3>Data & Audit</h3>
          <p className="settings-meta">Export your current portfolio and review recent write actions.</p>
          <div className="settings-actions">
            <button
              type="button"
              onClick={onExportCsv}
              disabled={!onExportCsv || !entitlements?.canExportCsv}
            >
              {entitlements?.canExportCsv ? 'Export Portfolio CSV' : 'Export CSV (Pro)'}
            </button>
          </div>
          {!entitlements?.canExportCsv ? (
            <p className="settings-footnote">CSV export is available on Pro.</p>
          ) : null}
          <div className="settings-audit-list">
            {auditEvents.length ? (
              auditEvents.slice(0, 8).map((event) => (
                <div key={event.id} className="settings-audit-row">
                  <span>{event.action.replaceAll('_', ' ')}</span>
                  <small>{formatEventTime(event.createdAt)}</small>
                </div>
              ))
            ) : (
              <p className="settings-footnote">No recent events yet.</p>
            )}
          </div>
        </article>
      </div>
    </section>
  );
}

export default SettingsPage;
