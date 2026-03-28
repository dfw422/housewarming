import { buildPortfolioAmortization } from './portfolioAmortization';

export function projectPortfolioTimeline({
  portfolio,
  properties = [],
  months = 60,
  assumptions = {
    rentGrowthAnnual: 0.03,
    expenseGrowthAnnual: 0.03,
    valueGrowthAnnual: 0.03,
  },
}) {
  const rg = assumptions.rentGrowthAnnual;
  const eg = assumptions.expenseGrowthAnnual;
  const vg = assumptions.valueGrowthAnnual;

  const rentGrowthMonthly = Math.pow(1 + rg, 1 / 12) - 1;
  const expenseGrowthMonthly = Math.pow(1 + eg, 1 / 12) - 1;
  const valueGrowthMonthly = Math.pow(1 + vg, 1 / 12) - 1;

  const amort = buildPortfolioAmortization(properties, months);

  let totalValue = portfolio.totalValue;
  let monthlyRent = portfolio.totalMonthlyRent;
  let monthlyOpex = portfolio.totalMonthlyOpex;
  let reserves = portfolio.totalReserves;

  const rows = [];

  for (let m = 0; m <= months; m += 1) {
    const debtBalance = amort.balance?.[m] ?? portfolio.totalLoan;
    const monthlyDebtService = amort.payment?.[m] ?? portfolio.totalMonthlyDebtService;
    const cashFlow = monthlyRent - monthlyOpex - monthlyDebtService;

    const equity = totalValue - debtBalance;
    const netWorth = equity + reserves;

    rows.push({
      month: m,
      label: m === 0 ? 'Now' : `M${m}`,
      totalValue,
      totalDebt: debtBalance,
      equity,
      reserves,
      netWorth,
      cashFlow,
      debtService: monthlyDebtService,
    });

    totalValue *= 1 + valueGrowthMonthly;
    monthlyRent *= 1 + rentGrowthMonthly;
    monthlyOpex *= 1 + expenseGrowthMonthly;
  }

  return rows;
}
