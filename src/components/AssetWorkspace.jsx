import { useEffect, useMemo, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { buildAmortSchedule } from '../utils/amortization';

function formatMoney(value) {
  return (Number(value) || 0).toLocaleString(undefined, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

function toRateDecimal(rateLike) {
  const rate = Math.max(Number(rateLike) || 0, 0);
  return rate <= 1 ? rate : rate / 100;
}

function AssetWorkspace({ open, property, onSaveAmortization, onClose, entitlements }) {
  const [tab, setTab] = useState('amortization');
  const [loanInputs, setLoanInputs] = useState({
    principal: property?.loanBalance || 0,
    annualRate: toRateDecimal(property?.rate || 0),
    termMonths: 360,
    mode: 'fixed_pi',
    interestOnlyMonths: 0,
    paymentAmount: property?.mortgagePaymentMonthly || 0,
  });
  const [leases, setLeases] = useState([
    {
      id: `lease-${Date.now()}`,
      tenant: '',
      unit: '',
      rent: property?.rent || 0,
      start: '',
      end: '',
      status: 'Active',
    },
  ]);
  const [tasks, setTasks] = useState([
    { id: 'task-1', text: 'Review renewal pipeline', done: false },
    { id: 'task-2', text: 'Confirm insurance certificate', done: false },
    { id: 'task-3', text: 'Verify reserve account funding', done: false },
  ]);
  const [notes, setNotes] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saveState, setSaveState] = useState('idle');
  const canUseAdvancedWorkspace = Boolean(entitlements?.canUseAdvancedWorkspace);

  useEffect(() => {
    if (!property) {
      return;
    }

    setLoanInputs({
      principal: property.loanBalance || 0,
      annualRate: toRateDecimal(property.rate || 0),
      termMonths: property.termMonths || 360,
      mode: property.loanMode || 'fixed_pi',
      interestOnlyMonths: property.interestOnlyMonths || 0,
      paymentAmount: property.mortgagePaymentMonthly || 0,
    });
    setSaveMessage('');
    setSaveState('idle');
  }, [property]);

  useEffect(() => {
    if (!canUseAdvancedWorkspace && tab !== 'amortization') {
      setTab('amortization');
    }
  }, [canUseAdvancedWorkspace, tab]);

  const schedule = useMemo(
    () =>
      buildAmortSchedule({
        principal: Number(loanInputs.principal) || 0,
        annualRate: Number(loanInputs.annualRate) || 0,
        termMonths: Number(loanInputs.termMonths) || 0,
        mode: loanInputs.mode,
        interestOnlyMonths: Number(loanInputs.interestOnlyMonths) || 0,
        paymentAmount: Number(loanInputs.paymentAmount) || 0,
      }),
    [loanInputs]
  );

  const chartData = schedule.map((row) => ({
    month: row.monthIndex + 1,
    balance: row.balanceEnd,
    principal: row.principalPaid,
    interest: row.interest,
  }));

  const amortSummary = useMemo(() => {
    const totalInterest = schedule.reduce((sum, row) => sum + row.interest, 0);
    const totalPrincipal = schedule.reduce((sum, row) => sum + row.principalPaid, 0);
    const finalBalance = schedule[schedule.length - 1]?.balanceEnd || 0;

    return { totalInterest, totalPrincipal, finalBalance };
  }, [schedule]);

  if (!open || !property) {
    return null;
  }

  const tabs = [
    { id: 'amortization', label: 'Amortization', locked: false },
    { id: 'leases', label: 'Leases', locked: !canUseAdvancedWorkspace },
    { id: 'management', label: 'Management', locked: !canUseAdvancedWorkspace },
  ];

  return (
    <section className="asset-workspace-overlay" aria-label="Asset workspace">
      <div className="asset-workspace">
        <header className="workspace-header">
          <div>
            <p className="workspace-eyebrow">Asset Workspace</p>
            <h2>{property.name}</h2>
            <p>{property.location}</p>
          </div>
          <button type="button" className="workspace-close" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="workspace-tabs">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`workspace-tab ${tab === item.id ? 'active' : ''}`}
              onClick={() => {
                if (item.locked) {
                  setSaveState('error');
                  setSaveMessage('Upgrade to Pro to unlock this workspace tab.');
                  return;
                }
                setTab(item.id);
              }}
            >
              {item.label}
              {item.locked ? ' (Pro)' : ''}
            </button>
          ))}
        </div>

        {tab === 'amortization' ? (
          <div className="workspace-content">
            <div className="workspace-form-grid">
              <label>
                Principal
                <input
                  type="number"
                  value={loanInputs.principal}
                  onChange={(e) => setLoanInputs((v) => ({ ...v, principal: e.target.value }))}
                />
              </label>
              <label>
                Annual Rate (%)
                <input
                  type="number"
                  step="0.01"
                  value={(Number(loanInputs.annualRate) * 100).toFixed(3)}
                  onChange={(e) =>
                    setLoanInputs((v) => ({ ...v, annualRate: Number(e.target.value) / 100 }))
                  }
                />
              </label>
              <label>
                Term (months)
                <input
                  type="number"
                  value={loanInputs.termMonths}
                  onChange={(e) => setLoanInputs((v) => ({ ...v, termMonths: e.target.value }))}
                />
              </label>
              <label>
                Mode
                <select
                  value={loanInputs.mode}
                  onChange={(e) => setLoanInputs((v) => ({ ...v, mode: e.target.value }))}
                >
                  <option value="fixed_pi">Fixed P&amp;I</option>
                  <option value="interest_only">Interest Only</option>
                  <option value="payment">Fixed Payment</option>
                </select>
              </label>
              <label>
                IO Months
                <input
                  type="number"
                  value={loanInputs.interestOnlyMonths}
                  onChange={(e) => setLoanInputs((v) => ({ ...v, interestOnlyMonths: e.target.value }))}
                />
              </label>
              {loanInputs.mode === 'payment' ? (
                <label>
                  Payment / mo
                  <input
                    type="number"
                    value={loanInputs.paymentAmount}
                    onChange={(e) => setLoanInputs((v) => ({ ...v, paymentAmount: e.target.value }))}
                  />
                </label>
              ) : null}
            </div>

            <div className="workspace-summary-row">
              <div><strong>Total Interest:</strong> {formatMoney(amortSummary.totalInterest)}</div>
              <div><strong>Total Principal Paid:</strong> {formatMoney(amortSummary.totalPrincipal)}</div>
              <div><strong>Ending Balance:</strong> {formatMoney(amortSummary.finalBalance)}</div>
              <button
                type="button"
                className="workspace-small-btn"
                disabled={saveState === 'saving'}
                onClick={async () => {
                  if (!onSaveAmortization) {
                    return;
                  }
                  setSaveState('saving');
                  setSaveMessage('Saving...');
                  const result = await onSaveAmortization(property.id, loanInputs);
                  if (result?.ok) {
                    setSaveState('success');
                    setSaveMessage('Saved');
                    setTimeout(() => {
                      setSaveState('idle');
                      setSaveMessage('');
                    }, 2500);
                  } else {
                    setSaveState('error');
                    setSaveMessage(result?.error || 'Save failed');
                  }
                }}
              >
                {saveState === 'saving' ? 'Saving...' : 'Save Amortization'}
              </button>
              {saveMessage ? <span className={`workspace-save-status ${saveState}`}>{saveMessage}</span> : null}
            </div>

            <div className="workspace-chart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.12)" />
                  <XAxis dataKey="month" />
                  <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(value) => formatMoney(value)} />
                  <Legend />
                  <Line type="monotone" dataKey="balance" name="Balance" dot={false} stroke="#5cd4a0" strokeWidth={2} />
                  <Line type="monotone" dataKey="principal" name="Principal Paid" dot={false} stroke="#66a8ff" strokeWidth={2} />
                  <Line type="monotone" dataKey="interest" name="Interest" dot={false} stroke="#f2d87a" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="workspace-table-wrap">
              <table className="workspace-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Payment</th>
                    <th>Interest</th>
                    <th>Principal</th>
                    <th>End Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.slice(0, 120).map((row) => (
                    <tr key={row.monthIndex}>
                      <td>{row.monthIndex + 1}</td>
                      <td>{formatMoney(row.payment)}</td>
                      <td>{formatMoney(row.interest)}</td>
                      <td>{formatMoney(row.principalPaid)}</td>
                      <td>{formatMoney(row.balanceEnd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {tab === 'leases' ? (
          <div className="workspace-content">
            <div className="workspace-actions">
              <button
                type="button"
                className="workspace-small-btn"
                onClick={() =>
                  setLeases((rows) => [
                    ...rows,
                    {
                      id: `lease-${Date.now()}`,
                      tenant: '',
                      unit: '',
                      rent: 0,
                      start: '',
                      end: '',
                      status: 'Active',
                    },
                  ])
                }
              >
                + Add Lease
              </button>
            </div>
            <div className="workspace-lease-list">
              {leases.map((lease) => (
                <div key={lease.id} className="workspace-lease-card">
                  <input
                    placeholder="Tenant"
                    value={lease.tenant}
                    onChange={(e) =>
                      setLeases((rows) =>
                        rows.map((row) =>
                          row.id === lease.id ? { ...row, tenant: e.target.value } : row
                        )
                      )
                    }
                  />
                  <input
                    placeholder="Unit"
                    value={lease.unit}
                    onChange={(e) =>
                      setLeases((rows) =>
                        rows.map((row) => (row.id === lease.id ? { ...row, unit: e.target.value } : row))
                      )
                    }
                  />
                  <input
                    type="number"
                    placeholder="Rent"
                    value={lease.rent}
                    onChange={(e) =>
                      setLeases((rows) =>
                        rows.map((row) => (row.id === lease.id ? { ...row, rent: e.target.value } : row))
                      )
                    }
                  />
                  <input
                    type="date"
                    value={lease.start}
                    onChange={(e) =>
                      setLeases((rows) =>
                        rows.map((row) => (row.id === lease.id ? { ...row, start: e.target.value } : row))
                      )
                    }
                  />
                  <input
                    type="date"
                    value={lease.end}
                    onChange={(e) =>
                      setLeases((rows) =>
                        rows.map((row) => (row.id === lease.id ? { ...row, end: e.target.value } : row))
                      )
                    }
                  />
                  <select
                    value={lease.status}
                    onChange={(e) =>
                      setLeases((rows) =>
                        rows.map((row) => (row.id === lease.id ? { ...row, status: e.target.value } : row))
                      )
                    }
                  >
                    <option>Active</option>
                    <option>Expiring</option>
                    <option>Vacant</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {tab === 'management' ? (
          <div className="workspace-content">
            <div className="workspace-task-list">
              {tasks.map((task) => (
                <label key={task.id} className="workspace-task-item">
                  <input
                    type="checkbox"
                    checked={task.done}
                    onChange={() =>
                      setTasks((rows) =>
                        rows.map((row) => (row.id === task.id ? { ...row, done: !row.done } : row))
                      )
                    }
                  />
                  <span>{task.text}</span>
                </label>
              ))}
            </div>
            <label className="workspace-notes">
              Asset Notes
              <textarea
                rows={10}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Track service requests, leasing strategy, lender updates, and operating notes..."
              />
            </label>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default AssetWorkspace;
