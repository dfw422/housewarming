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

function TopScoreboard({ portfolio, onSetObjective, onSignOut, userEmail }) {
  const items = [
    { label: 'Portfolio Worth', value: formatCurrency(portfolio.portfolioWorth) },
    { label: 'Portfolio Equity', value: formatCurrency(portfolio.portfolioEquity) },
    { label: 'Portfolio Cash Flow', value: `${formatCurrency(portfolio.portfolioCashFlow)} / mo` },
    { label: 'Weighted LTV', value: formatPercent(portfolio.weightedLtv) },
    { label: 'Vacancy', value: formatPercent(portfolio.vacancyRate) },
    { label: 'Compounding Score', value: `${portfolio.compoundingScore}/100` },
  ];

  return (
    <header className="top-scoreboard" aria-label="Phase 1 scoreboard">
      <div className="score-grid">
        {items.map((item) => (
          <div key={item.label} className="score-item">
            <span className="score-label">{item.label}</span>
            <span className="score-value">{item.value}</span>
          </div>
        ))}
      </div>

      <div className="stress-toggles" aria-label="Stress test toggles">
        <div className="control-row">
          <button type="button" className="objective-chip" onClick={onSetObjective}>
            Objective: {portfolio.objective.label}
          </button>
          <button type="button" className="signout-chip" onClick={onSignOut}>
            Sign out {userEmail ? `(${userEmail})` : ''}
          </button>
        </div>
        {portfolio.leverageAlert ? <p className="stress-warning">{portfolio.leverageAlert}</p> : null}
      </div>
    </header>
  );
}

export default TopScoreboard;
