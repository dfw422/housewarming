import { buildAmortSchedule } from './amortization';

function toRateDecimal(rateLike) {
  const rate = Math.max(Number(rateLike) || 0, 0);
  return rate <= 1 ? rate : rate / 100;
}

export function buildPortfolioAmortization(properties, months = 120) {
  const horizon = Math.max(0, months | 0);

  const schedules = (properties || []).map((p) => {
    const rows = buildAmortSchedule({
      principal: Number(p.loanBalance) || Number(p.loan_balance) || 0,
      annualRate: toRateDecimal(p.rate ?? p.interest_rate_annual),
      termMonths: Number(p.termMonths ?? p.term_months) || 360,
      mode: p.loanMode ?? p.loan_mode ?? p.debtMode ?? p.debt_mode ?? 'fixed_pi',
      interestOnlyMonths: Number(p.interestOnlyMonths ?? p.interest_only_months) || 0,
      paymentAmount: p.mortgagePaymentMonthly ?? p.mortgage_payment_monthly ?? null,
    });

    return rows;
  });

  const balance = Array(horizon + 1).fill(0);
  const payment = Array(horizon + 1).fill(0);
  const interest = Array(horizon + 1).fill(0);
  const principalPaid = Array(horizon + 1).fill(0);

  for (let m = 0; m <= horizon; m += 1) {
    for (const sched of schedules) {
      if (!sched.length) {
        continue;
      }

      const row = sched[m];
      const last = sched[sched.length - 1];

      if (row) {
        balance[m] += row.balanceStart;
        payment[m] += row.payment;
        interest[m] += row.interest;
        principalPaid[m] += row.principalPaid;
      } else {
        balance[m] += last.balanceEnd;
      }
    }
  }

  return { months: horizon, balance, payment, interest, principalPaid };
}
