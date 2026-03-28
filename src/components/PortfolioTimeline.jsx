import { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { projectPortfolioTimeline } from '../utils/portfolioProjection';

const SCENARIO_STORAGE_KEY = 'ret-projection-scenarios';

function formatMoney(n) {
  if (n == null || Number.isNaN(n)) {
    return '';
  }
  return n.toLocaleString(undefined, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

function PortfolioTimeline({ portfolio, properties, canUseScenarioTools = false }) {
  const [months, setMonths] = useState(120);
  const [assumptions, setAssumptions] = useState({
    rentGrowthAnnual: 0.03,
    expenseGrowthAnnual: 0.03,
    valueGrowthAnnual: 0.03,
  });
  const [savedScenarios, setSavedScenarios] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem(SCENARIO_STORAGE_KEY) || '[]');
      return Array.isArray(cached) ? cached : [];
    } catch {
      return [];
    }
  });
  const [compareScenarioId, setCompareScenarioId] = useState('');
  const [scenarioName, setScenarioName] = useState('');
  const [scenarioMessage, setScenarioMessage] = useState('');

  const data = useMemo(() => {
    if (!portfolio) {
      return [];
    }

    return projectPortfolioTimeline({ portfolio, properties, months, assumptions });
  }, [portfolio, properties, months, assumptions]);

  const compareData = useMemo(() => {
    if (!portfolio || !compareScenarioId || !canUseScenarioTools) {
      return null;
    }
    const scenario = savedScenarios.find((item) => item.id === compareScenarioId);
    if (!scenario) {
      return null;
    }
    return projectPortfolioTimeline({
      portfolio,
      properties,
      months,
      assumptions: scenario.assumptions,
    });
  }, [portfolio, properties, months, savedScenarios, compareScenarioId, canUseScenarioTools]);

  const combinedChartData = useMemo(() => {
    if (!data.length) {
      return [];
    }
    return data.map((row, index) => ({
      ...row,
      compareNetWorth: compareData?.[index]?.netWorth ?? null,
    }));
  }, [data, compareData]);

  useEffect(() => {
    localStorage.setItem(SCENARIO_STORAGE_KEY, JSON.stringify(savedScenarios));
  }, [savedScenarios]);

  const latest = data[data.length - 1];
  const latestCompare = compareData?.[compareData.length - 1] || null;

  return (
    <section className="projection-panel">
      <div className="projection-controls">
        <h3>Portfolio Timeline</h3>

        <label>
          Horizon
          <select value={months} onChange={(event) => setMonths(Number(event.target.value))}>
            <option value={60}>5 years</option>
            <option value={120}>10 years</option>
            <option value={240}>20 years</option>
            <option value={360}>30 years</option>
          </select>
        </label>

        <label>
          Rent growth (yr)
          <input
            type="number"
            step="0.5"
            value={(assumptions.rentGrowthAnnual * 100).toFixed(1)}
            onChange={(event) =>
              setAssumptions((current) => ({
                ...current,
                rentGrowthAnnual: Number(event.target.value) / 100,
              }))
            }
          />
          %
        </label>

        <label>
          Expense growth (yr)
          <input
            type="number"
            step="0.5"
            value={(assumptions.expenseGrowthAnnual * 100).toFixed(1)}
            onChange={(event) =>
              setAssumptions((current) => ({
                ...current,
                expenseGrowthAnnual: Number(event.target.value) / 100,
              }))
            }
          />
          %
        </label>

        <label>
          Value growth (yr)
          <input
            type="number"
            step="0.5"
            value={(assumptions.valueGrowthAnnual * 100).toFixed(1)}
            onChange={(event) =>
              setAssumptions((current) => ({
                ...current,
                valueGrowthAnnual: Number(event.target.value) / 100,
              }))
            }
          />
          %
        </label>

        <div className="projection-note">Debt line is driven by property amortization schedules.</div>
        {canUseScenarioTools ? (
          <>
            <label>
              Save scenario as
              <input
                value={scenarioName}
                placeholder="Q1 Base Case"
                onChange={(event) => setScenarioName(event.target.value)}
              />
              <button
                type="button"
                className="projection-inline-btn"
                onClick={() => {
                  const trimmed = scenarioName.trim();
                  if (!trimmed) {
                    setScenarioMessage('Enter a scenario name.');
                    return;
                  }
                  const id = `${Date.now()}`;
                  const next = [
                    {
                      id,
                      name: trimmed,
                      assumptions,
                      createdAt: new Date().toISOString(),
                    },
                    ...savedScenarios.filter((item) => item.name !== trimmed),
                  ].slice(0, 12);
                  setSavedScenarios(next);
                  setScenarioName('');
                  setScenarioMessage('Scenario saved.');
                  setTimeout(() => setScenarioMessage(''), 2000);
                }}
              >
                Save
              </button>
            </label>
            <label>
              Compare to
              <select
                value={compareScenarioId}
                onChange={(event) => setCompareScenarioId(event.target.value)}
              >
                <option value="">None</option>
                {savedScenarios.map((scenario) => (
                  <option key={scenario.id} value={scenario.id}>
                    {scenario.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <div className="projection-note">Scenario save/compare is available on Pro.</div>
        )}
        {scenarioMessage ? <div className="projection-note">{scenarioMessage}</div> : null}
      </div>

      <div className="projection-summary">
        <div>
          <strong>Projected Net Worth:</strong> {latest ? formatMoney(latest.netWorth) : '-'}
        </div>
        <div>
          <strong>Projected Equity Built:</strong> {latest ? formatMoney(latest.equity) : '-'}
        </div>
        <div>
          <strong>Projected Monthly Cash Flow:</strong> {latest ? formatMoney(latest.cashFlow) : '-'}
        </div>
        {latestCompare ? (
          <div>
            <strong>Scenario Delta:</strong> {formatMoney(latest.netWorth - latestCompare.netWorth)}
          </div>
        ) : null}
      </div>

      <div className="projection-chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={combinedChartData} margin={{ top: 10, right: 20, left: 10, bottom: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.12)" />
            <XAxis dataKey="month" tickFormatter={(v) => (v === 0 ? 'Now' : `${v}m`)} />
            <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
            <Tooltip
              formatter={(value, name) => [formatMoney(value), name]}
              labelFormatter={(label) => `Month ${label}`}
            />
            <Legend />
            <Line
              type="monotone"
              dataKey="totalValue"
              name="Portfolio Value"
              dot={false}
              stroke="#5cd4a0"
              strokeWidth={2}
            />
            <Line
              type="monotone"
              dataKey="totalDebt"
              name="Debt Balance"
              dot={false}
              stroke="#ff8b8b"
              strokeWidth={2}
            />
            <Line
              type="monotone"
              dataKey="equity"
              name="Equity Built"
              dot={false}
              stroke="#f2d87a"
              strokeWidth={2}
            />
            {compareScenarioId ? (
              <Line
                type="monotone"
                dataKey="compareNetWorth"
                name="Compare Net Worth"
                dot={false}
                stroke="#9d9ef6"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export default PortfolioTimeline;
