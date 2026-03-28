import { useEffect, useMemo, useState } from 'react';
import LeftToolbar from './components/LeftToolbar';
import MapView from './components/MapView';
import TopScoreboard from './components/TopScoreboard';
import PropertyDashboard from './components/PropertyDashboard';
import AddPropertyForm from './components/AddPropertyForm';
import ObjectiveSelector from './components/ObjectiveSelector';
import AuthPanel from './components/AuthPanel';
import PortfolioTimeline from './components/PortfolioTimeline';
import AssetWorkspace from './components/AssetWorkspace';
import SettingsPage from './components/SettingsPage';
import { OBJECTIVES, calculatePortfolioMetrics } from './lib/finance';
import { supabase } from './utils/supabase';
import 'mapbox-gl/dist/mapbox-gl.css';
import './styles.css';

const AUDIT_STORAGE_KEY_PREFIX = 'ret-audit-events:';

// Dev-only: skip sign-in and use a fake session so the app loads without auth.
const DEV_SKIP_AUTH = import.meta.env.DEV;
const DEV_SESSION = DEV_SKIP_AUTH
  ? {
      user: { id: 'dev-user-id', email: 'dev@localhost' },
    }
  : null;

const initialStress = {
  rentDrop: false,
  rateUp: false,
  expenseUp: false,
};

function toNumber(value) {
  const numeric = Number(value);
  return Number.isNaN(numeric) ? 0 : numeric;
}

function mapPropertyRow(row) {
  return {
    id: String(row.id),
    name: row.name,
    location: row.location,
    lat: toNumber(row.lat),
    lng: toNumber(row.lng),
    purchasePrice: toNumber(row.purchase_price),
    currentValue: toNumber(row.current_value),
    loanBalance: toNumber(row.loan_balance),
    rate: toNumber(row.rate),
    rent: toNumber(row.rent),
    expenses: toNumber(row.expenses),
    reservesAllocated: toNumber(row.reserves_allocated),
    loanMode: row.loan_mode || 'fixed_pi',
    termMonths: toNumber(row.term_months) || 360,
    interestOnlyMonths: toNumber(row.interest_only_months) || 0,
    mortgagePaymentMonthly: toNumber(row.mortgage_payment_monthly) || 0,
    createdAt: row.created_at || null,
  };
}

function propertyToDbPayload(property, userId, fallbackName) {
  const shortName = property.location.split(',')[0]?.trim() || fallbackName;

  return {
    user_id: userId,
    name: shortName,
    location: property.location,
    lat: property.lat,
    lng: property.lng,
    purchase_price: property.purchasePrice,
    current_value: property.currentValue,
    loan_balance: property.loanBalance,
    rate: property.rate,
    rent: property.rent,
    expenses: property.expenses,
    reserves_allocated: property.reservesAllocated,
    loan_mode: property.loanMode || 'fixed_pi',
    term_months: Number(property.termMonths) || 360,
    interest_only_months: Number(property.interestOnlyMonths) || 0,
    mortgage_payment_monthly: Number(property.mortgagePaymentMonthly) || 0,
  };
}

function App() {
  const [session, setSession] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isBootstrapping, setIsBootstrapping] = useState(false);
  const [dataError, setDataError] = useState('');

  const [properties, setProperties] = useState([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState(null);
  const [isAssetWorkspaceOpen, setIsAssetWorkspaceOpen] = useState(false);
  const [isAddPropertyOpen, setIsAddPropertyOpen] = useState(false);
  const [activeView, setActiveView] = useState('portfolio');
  const [stress, setStress] = useState(initialStress);
  const [objectiveId, setObjectiveId] = useState('');
  const [isObjectiveOpen, setIsObjectiveOpen] = useState(false);
  const [auditEvents, setAuditEvents] = useState([]);
  const [billingStatus, setBillingStatus] = useState({
    status: 'inactive',
    planKey: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  });
  const [isBillingLoading, setIsBillingLoading] = useState(false);

  const billingApiUrl = import.meta.env.VITE_BILLING_API_URL || 'http://localhost:8787';

  const appendAuditEvent = (action, payload = {}) => {
    const event = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      action,
      createdAt: new Date().toISOString(),
      ...payload,
    };

    setAuditEvents((current) => [event, ...current].slice(0, 150));

    if (!session?.user?.id) {
      return;
    }

    supabase
      .from('activity_events')
      .insert({
        user_id: session.user.id,
        action,
        property_id: payload.propertyId ? String(payload.propertyId) : null,
        property_name: payload.propertyName || null,
        details: payload,
      })
      .then(() => {})
      .catch(() => {});
  };

  useEffect(() => {
    let isMounted = true;

    async function bootstrapSession() {
      if (DEV_SKIP_AUTH) {
        setSession(DEV_SESSION);
        setIsAuthLoading(false);
        return;
      }

      const { data, error } = await supabase.auth.getSession();
      if (!isMounted) {
        return;
      }

      if (error) {
        setDataError(error.message || 'Could not initialize auth session.');
      }

      setSession(data.session || null);
      setIsAuthLoading(false);
    }

    bootstrapSession();

    if (!DEV_SKIP_AUTH) {
      const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession || null);
        setDataError('');
      });
      return () => {
        isMounted = false;
        authListener.subscription.unsubscribe();
      };
    }
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!session?.user?.id) {
      setProperties([]);
      setObjectiveId('');
      setSelectedPropertyId(null);
      setIsAssetWorkspaceOpen(false);
      setIsAddPropertyOpen(false);
      setActiveView('portfolio');
      setIsObjectiveOpen(false);
      setAuditEvents([]);
      setBillingStatus({
        status: 'inactive',
        planKey: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      });
      setIsBootstrapping(false);
      return;
    }

    let isMounted = true;

    async function loadUserData() {
      setIsBootstrapping(true);
      setDataError('');

      const [profileResult, propertiesResult] = await Promise.all([
        supabase.from('profiles').select('objective').eq('user_id', session.user.id).maybeSingle(),
        supabase
          .from('properties')
          .select('*')
          .eq('user_id', session.user.id)
          .order('created_at', { ascending: false }),
      ]);

      if (!isMounted) {
        return;
      }

      if (profileResult.error) {
        setDataError(profileResult.error.message);
      }

      if (propertiesResult.error) {
        setDataError((current) => current || propertiesResult.error.message);
      }

      const loadedObjective =
        profileResult.data && OBJECTIVES[profileResult.data.objective]
          ? profileResult.data.objective
          : '';

      setObjectiveId(loadedObjective);
      setIsObjectiveOpen(!loadedObjective);

      const loadedProperties = (propertiesResult.data || []).map(mapPropertyRow);
      setProperties(loadedProperties);
      const storageKey = `${AUDIT_STORAGE_KEY_PREFIX}${session.user.id}`;
      try {
        const cached = JSON.parse(localStorage.getItem(storageKey) || '[]');
        setAuditEvents(Array.isArray(cached) ? cached : []);
      } catch {
        setAuditEvents([]);
      }
      setSelectedPropertyId(null);
      setIsAssetWorkspaceOpen(false);
      setIsBootstrapping(false);
    }

    loadUserData();

    return () => {
      isMounted = false;
    };
  }, [session]);

  useEffect(() => {
    let ignore = false;

    async function loadBillingState() {
      if (!session?.user?.id) {
        return;
      }

      setIsBillingLoading(true);
      try {
        const {
          data: { session: authSession },
        } = await supabase.auth.getSession();

        if (!authSession?.access_token) {
          return;
        }

        const response = await fetch(`${billingApiUrl}/api/billing/subscription`, {
          headers: {
            Authorization: `Bearer ${authSession.access_token}`,
          },
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error || 'Could not load billing status.');
        }
        if (!ignore) {
          setBillingStatus({
            status: payload.status || 'inactive',
            planKey: payload.planKey || null,
            currentPeriodEnd: payload.currentPeriodEnd || null,
            cancelAtPeriodEnd: Boolean(payload.cancelAtPeriodEnd),
          });
        }
      } catch (_error) {
        if (!ignore) {
          setBillingStatus({
            status: 'inactive',
            planKey: null,
            currentPeriodEnd: null,
            cancelAtPeriodEnd: false,
          });
        }
      } finally {
        if (!ignore) {
          setIsBillingLoading(false);
        }
      }
    }

    loadBillingState();
    return () => {
      ignore = true;
    };
  }, [billingApiUrl, session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id) {
      return;
    }
    const storageKey = `${AUDIT_STORAGE_KEY_PREFIX}${session.user.id}`;
    localStorage.setItem(storageKey, JSON.stringify(auditEvents));
  }, [auditEvents, session?.user?.id]);

  const activeObjectiveId = OBJECTIVES[objectiveId] ? objectiveId : 'fortress';
  const billingState = String(billingStatus.status || '').toLowerCase();
  const hasActiveAccess = ['active', 'trialing', 'past_due'].includes(billingState);
  const planKey = hasActiveAccess ? billingStatus.planKey || 'starter' : null;
  const entitlements = {
    planKey,
    hasActiveAccess,
    canUseScenarioTools: planKey === 'pro',
    canUseAdvancedWorkspace: planKey === 'pro',
    canExportCsv: planKey === 'pro',
  };
  const maxProperties = planKey === 'pro' ? Number.POSITIVE_INFINITY : 10;
  const canAddMoreProperties = properties.length < maxProperties;
  const portfolio = useMemo(
    () => calculatePortfolioMetrics(properties, stress, activeObjectiveId),
    [activeObjectiveId, properties, stress]
  );
  const selectedProperty = properties.find((property) => property.id === selectedPropertyId) || null;
  const selectedMetrics = selectedProperty ? portfolio.propertyMetricsById[selectedProperty.id] : null;

  const handleObjectiveChoose = async (nextId) => {
    if (!session?.user?.id || !OBJECTIVES[nextId]) {
      return;
    }

    setObjectiveId(nextId);
    setIsObjectiveOpen(false);

    const { error } = await supabase
      .from('profiles')
      .upsert({ user_id: session.user.id, objective: nextId }, { onConflict: 'user_id' });

    if (error) {
      setDataError(error.message || 'Could not save objective.');
    } else {
      appendAuditEvent('objective_changed', { objective: nextId });
    }
  };

  const handleAddProperty = async (newProperty) => {
    if (!session?.user?.id) {
      return;
    }
    if (!canAddMoreProperties) {
      setDataError('Starter plan supports up to 10 properties. Upgrade to Pro for unlimited properties.');
      return;
    }

    setDataError('');
    const payload = propertyToDbPayload(
      {
        ...newProperty,
        loanMode: newProperty.loanMode || 'fixed_pi',
        termMonths: Number(newProperty.termMonths) || 360,
        interestOnlyMonths: Number(newProperty.interestOnlyMonths) || 0,
        mortgagePaymentMonthly: Number(newProperty.mortgagePaymentMonthly) || 0,
      },
      session.user.id,
      `Property ${properties.length + 1}`
    );

    const query = supabase.from('properties').insert(payload);

    const { data, error } = await query.select('*').single();

    if (error) {
      setDataError(error.message || 'Could not save property.');
      return;
    }

    const savedProperty = mapPropertyRow(data);
    setProperties((current) => [savedProperty, ...current]);
    appendAuditEvent('property_created', {
      propertyId: savedProperty.id,
      propertyName: savedProperty.name,
      location: savedProperty.location,
    });

    setSelectedPropertyId(savedProperty.id);
    setIsAddPropertyOpen(false);
  };

  const handleUpdateProperty = async (propertyId, updates) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Not authenticated.' };
    }

    setDataError('');

    const payload = propertyToDbPayload(updates, session.user.id, updates.name || 'Property');
    const { data, error } = await supabase
      .from('properties')
      .update(payload)
      .eq('id', propertyId)
      .eq('user_id', session.user.id)
      .select('*')
      .single();

    if (error) {
      const message = error.message || 'Could not update property.';
      setDataError(message);
      return { ok: false, error: message };
    }

    const updatedProperty = mapPropertyRow(data);
    setProperties((current) =>
      current.map((property) => (property.id === updatedProperty.id ? updatedProperty : property))
    );
    appendAuditEvent('property_updated', {
      propertyId: updatedProperty.id,
      propertyName: updatedProperty.name,
    });
    setSelectedPropertyId(updatedProperty.id);
    return { ok: true };
  };

  const handleSaveAmortization = async (propertyId, loanConfig) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Not authenticated.' };
    }

    const payload = {
      loan_mode: loanConfig.mode || 'fixed_pi',
      term_months: Number(loanConfig.termMonths) || 360,
      interest_only_months: Number(loanConfig.interestOnlyMonths) || 0,
      mortgage_payment_monthly: Number(loanConfig.paymentAmount) || 0,
      loan_balance: Number(loanConfig.principal) || 0,
      rate: (Number(loanConfig.annualRate) || 0) * 100,
    };

    const { data, error } = await supabase
      .from('properties')
      .update(payload)
      .eq('id', propertyId)
      .eq('user_id', session.user.id)
      .select('*')
      .single();

    if (error) {
      const message = error.message || 'Could not save amortization settings.';
      setDataError(message);
      return { ok: false, error: message };
    }

    const updatedProperty = mapPropertyRow(data);
    setProperties((current) =>
      current.map((property) => (property.id === updatedProperty.id ? updatedProperty : property))
    );
    appendAuditEvent('amortization_updated', {
      propertyId: updatedProperty.id,
      propertyName: updatedProperty.name,
      mode: payload.loan_mode,
      termMonths: payload.term_months,
    });

    return { ok: true };
  };

  const handleDuplicateProperty = async (propertyId) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Not authenticated.' };
    }
    if (!canAddMoreProperties) {
      return {
        ok: false,
        error: 'Starter plan supports up to 10 properties. Upgrade to Pro for unlimited properties.',
      };
    }

    const source = properties.find((property) => property.id === propertyId);
    if (!source) {
      return { ok: false, error: 'Property not found.' };
    }

    const duplicate = {
      ...source,
      location: `${source.location} (Copy)`,
    };

    const payload = propertyToDbPayload(duplicate, session.user.id, `${source.name} Copy`);
    const { data, error } = await supabase.from('properties').insert(payload).select('*').single();

    if (error) {
      return { ok: false, error: error.message || 'Could not duplicate property.' };
    }

    const savedProperty = mapPropertyRow(data);
    setProperties((current) => [savedProperty, ...current]);
    setSelectedPropertyId(savedProperty.id);
    appendAuditEvent('property_duplicated', {
      propertyId: savedProperty.id,
      propertyName: savedProperty.name,
      sourcePropertyId: source.id,
    });
    return { ok: true };
  };

  const handleDeleteProperty = async (propertyId) => {
    if (!session?.user?.id) {
      return { ok: false, error: 'Not authenticated.' };
    }

    const source = properties.find((property) => property.id === propertyId);
    const { error } = await supabase.from('properties').delete().eq('id', propertyId).eq('user_id', session.user.id);

    if (error) {
      return { ok: false, error: error.message || 'Could not delete property.' };
    }

    setProperties((current) => current.filter((property) => property.id !== propertyId));
    if (selectedPropertyId === propertyId) {
      setSelectedPropertyId(null);
      setIsAssetWorkspaceOpen(false);
    }
    appendAuditEvent('property_deleted', {
      propertyId,
      propertyName: source?.name || 'Property',
    });
    return { ok: true };
  };

  const handleExportCsv = () => {
    if (!entitlements.canExportCsv) {
      setDataError('Export is available on Pro. Upgrade in Settings > Billing.');
      return;
    }

    const rows = properties.map((property) => {
      const metrics = portfolio.propertyMetricsById[property.id] || {};
      return {
        id: property.id,
        name: property.name,
        location: property.location,
        current_value: property.currentValue,
        loan_balance: property.loanBalance,
        weighted_ltv: metrics.ltv ?? '',
        dscr: metrics.dscr ?? '',
        cash_flow_monthly: metrics.cashFlow ?? '',
        equity: metrics.equity ?? '',
        rent_monthly: property.rent,
        expenses_monthly: property.expenses,
        reserves_allocated: property.reservesAllocated,
        loan_mode: property.loanMode,
        term_months: property.termMonths,
      };
    });

    const headers = Object.keys(rows[0] || {
      id: '',
      name: '',
      location: '',
      current_value: '',
      loan_balance: '',
      weighted_ltv: '',
      dscr: '',
      cash_flow_monthly: '',
      equity: '',
      rent_monthly: '',
      expenses_monthly: '',
      reserves_allocated: '',
      loan_mode: '',
      term_months: '',
    });

    const csv = [
      headers.join(','),
      ...rows.map((row) =>
        headers
          .map((header) => {
            const raw = row[header] == null ? '' : String(row[header]);
            const escaped = raw.replace(/"/g, '""');
            return /[",\n]/.test(escaped) ? `"${escaped}"` : escaped;
          })
          .join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `portfolio-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    appendAuditEvent('portfolio_exported', { rowCount: rows.length });
  };

  if (isAuthLoading || (session && isBootstrapping)) {
    return (
      <div className="auth-screen">
        <div className="auth-card auth-loading">Loading...</div>
      </div>
    );
  }

  if (!session) {
    return <AuthPanel />;
  }

  return (
    <div className="app-shell">
      <LeftToolbar
        activeView={activeView}
        onAddProperty={() => {
          if (!canAddMoreProperties) {
            setDataError('Starter plan supports up to 10 properties. Upgrade to Pro for unlimited properties.');
            return;
          }
          setSelectedPropertyId(null);
          setIsAssetWorkspaceOpen(false);
          setActiveView('portfolio');
          setIsAddPropertyOpen(true);
        }}
        onProjection={() => {
          setSelectedPropertyId(null);
          setIsAssetWorkspaceOpen(false);
          setIsAddPropertyOpen(false);
          setActiveView('projection');
        }}
        onPortfolio={() => {
          setIsAddPropertyOpen(false);
          setActiveView('portfolio');
        }}
        onSettings={() => {
          setSelectedPropertyId(null);
          setIsAssetWorkspaceOpen(false);
          setIsAddPropertyOpen(false);
          setActiveView('settings');
        }}
      />
      <div className="main-canvas">
        {dataError ? <div className="data-banner">{dataError}</div> : null}
        {activeView === 'portfolio' ? (
          <TopScoreboard
            portfolio={portfolio}
            onSetObjective={() => setIsObjectiveOpen(true)}
            onSignOut={() => supabase.auth.signOut()}
            userEmail={session.user.email}
          />
        ) : null}
        {activeView === 'projection' ? (
          <PortfolioTimeline
            portfolio={portfolio}
            properties={properties}
            canUseScenarioTools={entitlements.canUseScenarioTools}
          />
        ) : activeView === 'settings' ? (
          <SettingsPage
            user={session.user}
            onSignOut={() => supabase.auth.signOut()}
            onExportCsv={handleExportCsv}
            auditEvents={auditEvents}
            appBillingStatus={billingStatus}
            entitlements={entitlements}
            isBillingLoading={isBillingLoading}
          />
        ) : (
          <>
            <MapView
              properties={properties}
              stress={stress}
              onSelectProperty={(propertyId) => {
                setSelectedPropertyId(propertyId);
                setIsAddPropertyOpen(false);
              }}
            />
              <PropertyDashboard
                property={selectedProperty}
                metrics={selectedMetrics}
                portfolio={portfolio}
                onOpenWorkspace={() => setIsAssetWorkspaceOpen(true)}
                onSaveEdit={handleUpdateProperty}
                onDuplicate={handleDuplicateProperty}
                onDelete={handleDeleteProperty}
                onClose={() => {
                  setSelectedPropertyId(null);
                  setIsAssetWorkspaceOpen(false);
                }}
              />
              <AddPropertyForm
                open={isAddPropertyOpen}
              onClose={() => {
                setIsAddPropertyOpen(false);
              }}
                onSubmit={handleAddProperty}
              />
              <AssetWorkspace
                open={isAssetWorkspaceOpen}
                property={selectedProperty}
                onSaveAmortization={handleSaveAmortization}
                entitlements={entitlements}
                onClose={() => setIsAssetWorkspaceOpen(false)}
              />
            </>
          )}
        <ObjectiveSelector
          selectedObjectiveId={activeObjectiveId}
          open={isObjectiveOpen}
          onChoose={handleObjectiveChoose}
          onClose={() => {
            if (!objectiveId) {
              return;
            }
            setIsObjectiveOpen(false);
          }}
        />
      </div>
    </div>
  );
}

export default App;
