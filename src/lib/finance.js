function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function toRateDecimal(ratePercent) {
  const rate = Math.max(Number(ratePercent) || 0, 0);
  return rate <= 1 ? rate : rate / 100;
}

function getFieldNumber(property, candidates, fallback = 0) {
  for (const key of candidates) {
    const value = property?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return fallback;
}

export const OBJECTIVES = {
  fortress: {
    id: 'fortress',
    label: 'Fortress Mode',
    description: 'Stability, low risk, strong reserves',
    targets: {
      ltvMin: 0,
      ltvMax: 0.6,
      hardCap: 0.75,
      dscrTarget: 1.5,
      dscrFloor: 1.1,
      runwayTarget: 9,
      runwayFloor: 3,
    },
    weights: { runway: 0.35, dscr: 0.3, ltv: 0.25, concentration: 0.1 },
  },
  expansion: {
    id: 'expansion',
    label: 'Expansion Mode',
    description: 'Aggressive compounding',
    targets: {
      ltvMin: 0.7,
      ltvMax: 0.8,
      hardCap: 0.9,
      dscrTarget: 1.2,
      dscrFloor: 1.0,
      runwayTarget: 4,
      runwayFloor: 1.5,
    },
    weights: { ltv: 0.35, dscr: 0.25, runway: 0.2, concentration: 0.2 },
  },
  harvest: {
    id: 'harvest',
    label: 'Harvest Mode',
    description: 'De-lever and optimize cash yield',
    targets: {
      ltvMin: 0,
      ltvMax: 0.55,
      hardCap: 0.7,
      dscrTarget: 1.4,
      dscrFloor: 1.05,
      runwayTarget: 6,
      runwayFloor: 2.5,
    },
    weights: { dscr: 0.35, runway: 0.25, ltv: 0.3, concentration: 0.1 },
  },
};

export function getMarketFromLocation(location) {
  const parts = String(location || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[parts.length - 2]}, ${parts[parts.length - 1]}`;
  }

  return location?.trim() || 'Unknown';
}

function debtServiceInterestOnly(loanBalance, interestRateAnnualDecimal) {
  return (loanBalance * interestRateAnnualDecimal) / 12;
}

function opexTotal(property) {
  const breakdown = [
    getFieldNumber(property, ['taxesMonthly', 'taxes_monthly']),
    getFieldNumber(property, ['insuranceMonthly', 'insurance_monthly']),
    getFieldNumber(property, ['hoaMonthly', 'hoa_monthly']),
    getFieldNumber(property, ['utilitiesMonthly', 'utilities_monthly']),
    getFieldNumber(property, ['mgmtMonthly', 'mgmt_monthly']),
    getFieldNumber(property, ['maintenanceMonthly', 'maintenance_monthly']),
    getFieldNumber(property, ['capexReserveMonthly', 'capex_reserve_monthly']),
    getFieldNumber(property, ['otherOpexMonthly', 'other_opex_monthly']),
  ];

  const fromBreakdown = breakdown.reduce((sum, value) => sum + Math.max(value, 0), 0);
  if (fromBreakdown > 0) {
    return fromBreakdown;
  }

  return Math.max(getFieldNumber(property, ['monthlyExpenses', 'expenses']), 0);
}

function stressScenarioFromToggles(stress) {
  return {
    name: 'UI Stress',
    rateShockAbs: stress?.rateUp ? 0.01 : 0,
    rentShockPct: stress?.rentDrop ? -0.1 : 0,
    valueShockPct: 0,
    expenseShockPct: stress?.expenseUp ? 0.1 : 0,
  };
}

function applyStressToProperty(property, scenario, alphaRepricing = 1) {
  const alpha = clamp(alphaRepricing, 0, 1);

  const stressedValue = Math.max(property.currentValue * (1 + scenario.valueShockPct), 1e-9);
  const grossRentMonthly = Math.max(
    getFieldNumber(property, ['grossRentMonthly', 'gross_rent_monthly', 'rent']),
    0
  );
  const stressedGrossRent = Math.max(grossRentMonthly * (1 + scenario.rentShockPct), 0);

  const expenseMultiplier = 1 + scenario.expenseShockPct;
  const stressedExpenses = Math.max(opexTotal(property) * expenseMultiplier, 0);
  const stressedRateDecimal = Math.max(
    toRateDecimal(getFieldNumber(property, ['rate', 'interestRateAnnual', 'interest_rate_annual'], 0)) +
      alpha * scenario.rateShockAbs,
    0
  );

  return {
    ...property,
    currentValue: stressedValue,
    grossRentMonthly: stressedGrossRent,
    rent: stressedGrossRent,
    expenses: stressedExpenses,
    taxesMonthly: getFieldNumber(property, ['taxesMonthly', 'taxes_monthly']) * expenseMultiplier,
    insuranceMonthly: getFieldNumber(property, ['insuranceMonthly', 'insurance_monthly']) * expenseMultiplier,
    hoaMonthly: getFieldNumber(property, ['hoaMonthly', 'hoa_monthly']) * expenseMultiplier,
    utilitiesMonthly: getFieldNumber(property, ['utilitiesMonthly', 'utilities_monthly']) * expenseMultiplier,
    mgmtMonthly: getFieldNumber(property, ['mgmtMonthly', 'mgmt_monthly']) * expenseMultiplier,
    maintenanceMonthly:
      getFieldNumber(property, ['maintenanceMonthly', 'maintenance_monthly']) * expenseMultiplier,
    capexReserveMonthly:
      getFieldNumber(property, ['capexReserveMonthly', 'capex_reserve_monthly']) * expenseMultiplier,
    otherOpexMonthly:
      getFieldNumber(property, ['otherOpexMonthly', 'other_opex_monthly']) * expenseMultiplier,
    _effectiveRateDecimal: stressedRateDecimal,
  };
}

function computePropertyMetricsRaw(property) {
  const value = Math.max(getFieldNumber(property, ['currentValue', 'current_value']), 1e-9);
  const loanBalance = Math.max(getFieldNumber(property, ['loanBalance', 'loan_balance']), 0);
  const debtMode = property.debtMode || property.debt_mode || 'calculated';
  const mortgagePaymentMonthly = Math.max(
    getFieldNumber(property, ['mortgagePaymentMonthly', 'mortgage_payment_monthly']),
    0
  );
  const rateDecimal =
    typeof property._effectiveRateDecimal === 'number'
      ? property._effectiveRateDecimal
      : toRateDecimal(getFieldNumber(property, ['rate', 'interestRateAnnual', 'interest_rate_annual'], 0));

  const grossRent = Math.max(
    getFieldNumber(property, ['grossRentMonthly', 'gross_rent_monthly', 'rent']),
    0
  );
  const vacancyRate = clamp(
    getFieldNumber(property, ['vacancyRate', 'vacancy_rate'], getFieldNumber(property, ['vacancy_rate'], 0)),
    0,
    1
  );
  const vacancy = grossRent * vacancyRate;
  const effectiveRent = grossRent - vacancy;
  const opex = opexTotal(property);

  const ltv = loanBalance / value;
  const equity = getFieldNumber(property, ['currentValue', 'current_value']) - loanBalance;
  const noi = effectiveRent - opex;
  const debtService =
    debtMode === 'payment'
      ? mortgagePaymentMonthly
      : debtServiceInterestOnly(loanBalance, rateDecimal);
  const dscr = debtService > 1e-9 ? noi / debtService : null;
  const cashFlow = noi - debtService;

  return {
    ltv,
    equity,
    noi,
    debtService,
    dscr,
    cashFlow,
    rate: rateDecimal * 100,
    rent: grossRent,
    effectiveRent,
    vacancyRate,
    expenses: opex,
  };
}

export function calculatePropertyMetrics(property, stress, alphaRepricing = 1) {
  const scenario = stressScenarioFromToggles(stress);
  const stressedProperty = applyStressToProperty(property, scenario, alphaRepricing);
  return computePropertyMetricsRaw(stressedProperty);
}

function computePortfolioMetricsRaw(properties) {
  const list = Array.from(properties || []);
  const per = list.map((property) => computePropertyMetricsRaw(property));

  let totalValue = 0;
  let totalLoan = 0;
  let totalEquity = 0;
  let totalMonthlyNoi = 0;
  let totalMonthlyRent = 0;
  let totalMonthlyDebtService = 0;
  let totalMonthlyCashFlow = 0;
  let totalMonthlyExpenses = 0;
  let totalReserves = 0;
  let vacancyWeightedSum = 0;
  let vacancyWeightBase = 0;

  const propertyMetricsById = {};

  list.forEach((property, index) => {
    const metrics = per[index];
    propertyMetricsById[property.id] = metrics;

    totalValue += Math.max(property.currentValue, 0);
    totalLoan += Math.max(getFieldNumber(property, ['loanBalance', 'loan_balance']), 0);
    totalEquity += metrics.equity;
    totalMonthlyNoi += metrics.noi;
    totalMonthlyRent += Math.max(metrics.effectiveRent, 0);
    totalMonthlyDebtService += metrics.debtService;
    totalMonthlyCashFlow += metrics.cashFlow;
    totalMonthlyExpenses += Math.max(metrics.expenses, 0);
    totalReserves += Math.max(property.reservesAllocated, 0);

    const vacancyRate = clamp(Number(metrics.vacancyRate) || 0, 0, 1);
    const valueWeight = Math.max(property.currentValue, 0);
    vacancyWeightedSum += vacancyRate * valueWeight;
    vacancyWeightBase += valueWeight;
  });

  const weightedLtv = totalValue > 1e-9 ? totalLoan / totalValue : 0;
  const reserveRunwayMonths = totalMonthlyExpenses > 1e-9 ? totalReserves / totalMonthlyExpenses : null;
  const vacancyRate = vacancyWeightBase > 1e-9 ? vacancyWeightedSum / vacancyWeightBase : 0;

  return {
    propertyMetricsById,
    totalValue,
    totalLoan,
    weightedLtv,
    totalEquity,
    totalMonthlyNoi,
    totalMonthlyRent,
    totalMonthlyDebtService,
    totalMonthlyCashFlow,
    totalMonthlyExpenses,
    totalReserves,
    reserveRunwayMonths,
    vacancyRate,
  };
}

function hhi(weights) {
  const sum = weights.reduce((acc, value) => acc + value, 0);
  if (sum <= 1e-12) {
    return 0;
  }

  return weights
    .map((value) => Math.max(value, 0) / sum)
    .reduce((acc, normalized) => acc + normalized * normalized, 0);
}

function concentrationScoreFromHhi(hhiValue, n) {
  if (n <= 1) {
    return 0;
  }

  const best = 1 / n;
  const worst = 1;
  const clamped = clamp(hhiValue, best, worst);
  return clamp(100 * (1 - (clamped - best) / (worst - best)), 0, 100);
}

function concentrationScores(properties) {
  const list = Array.from(properties || []);
  const totalValue = list.reduce((acc, property) => acc + Math.max(property.currentValue, 0), 0);
  if (totalValue <= 1e-9) {
    return {
      concentrationByMarket: [],
      marketScore: 0,
      assetTypeScore: 0,
      topMarket: null,
    };
  }

  const marketValues = {};
  const assetTypeValues = {};

  list.forEach((property) => {
    const value = Math.max(property.currentValue, 0);
    const market = property.market || getMarketFromLocation(property.location);
    const assetType = property.assetType || 'Unknown';

    marketValues[market] = (marketValues[market] || 0) + value;
    assetTypeValues[assetType] = (assetTypeValues[assetType] || 0) + value;
  });

  const concentrationByMarket = Object.entries(marketValues)
    .map(([market, currentValue]) => ({
      market,
      currentValue,
      sharePct: totalValue > 0 ? currentValue / totalValue : 0,
    }))
    .sort((a, b) => b.currentValue - a.currentValue);

  return {
    concentrationByMarket,
    marketScore: concentrationScoreFromHhi(hhi(Object.values(marketValues)), Object.keys(marketValues).length),
    assetTypeScore: concentrationScoreFromHhi(
      hhi(Object.values(assetTypeValues)),
      Object.keys(assetTypeValues).length
    ),
    topMarket: concentrationByMarket[0] || null,
  };
}

function ltvAlignmentScore(weightedLtv, objective) {
  const { ltvMin, ltvMax, hardCap } = objective.targets;

  if (objective.id === 'expansion') {
    if (weightedLtv < ltvMin) {
      const underLeverageScore = 40 + 60 * (weightedLtv / Math.max(ltvMin, 1e-9));
      return clamp(underLeverageScore, 0, 100);
    }

    if (weightedLtv <= ltvMax) {
      return 100;
    }
  } else if (weightedLtv <= ltvMax) {
    return 100;
  }

  if (weightedLtv >= hardCap) {
    return 0;
  }

  return 100 * (1 - (weightedLtv - ltvMax) / Math.max(hardCap - ltvMax, 1e-9));
}

function dscrHealthScore(portfolioRaw, objective) {
  if (portfolioRaw.totalMonthlyDebtService <= 1e-9) {
    return 100;
  }

  const dscr = portfolioRaw.totalMonthlyNoi / portfolioRaw.totalMonthlyDebtService;
  const { dscrTarget, dscrFloor } = objective.targets;

  if (dscr >= dscrTarget) {
    return 100;
  }
  if (dscr <= dscrFloor) {
    return 0;
  }

  return 100 * ((dscr - dscrFloor) / (dscrTarget - dscrFloor));
}

function runwayHealthScore(portfolioRaw, objective) {
  const runway = portfolioRaw.reserveRunwayMonths;
  if (runway === null) {
    return 100;
  }

  const { runwayTarget, runwayFloor } = objective.targets;
  if (runway >= runwayTarget) {
    return 100;
  }
  if (runway <= runwayFloor) {
    return 0;
  }

  return 100 * ((runway - runwayFloor) / (runwayTarget - runwayFloor));
}

function compoundingScore(portfolioRaw, concentration, objective) {
  const ltvScore = ltvAlignmentScore(portfolioRaw.weightedLtv, objective);
  const dscrScore = dscrHealthScore(portfolioRaw, objective);
  const runwayScore = runwayHealthScore(portfolioRaw, objective);
  const concentrationScore = 0.6 * concentration.marketScore + 0.4 * concentration.assetTypeScore;

  const w = objective.weights;
  const overall =
    w.ltv * ltvScore + w.dscr * dscrScore + w.runway * runwayScore + w.concentration * concentrationScore;

  return {
    ltvScore,
    dscrScore,
    runwayScore,
    concentrationScore,
    overallScore: clamp(overall, 0, 100),
  };
}

function leverageAlert(weightedLtv, objectiveId) {
  if (objectiveId === 'expansion') {
    if (weightedLtv < 0.6) {
      return 'Under-leveraged: target 70-80% LTV in Expansion.';
    }

    if (weightedLtv > 0.85) {
      return 'Over-leveraged: penalty applied above 85% LTV.';
    }
  }

  if (objectiveId === 'fortress') {
    if (weightedLtv < 0.4) {
      return 'Under-leveraged: Fortress target is efficient 40-60% LTV.';
    }

    if (weightedLtv > 0.6) {
      return 'Over-leveraged: Fortress prefers keeping portfolio LTV under 60%.';
    }
  }

  if (objectiveId === 'harvest') {
    if (weightedLtv < 0.35) {
      return 'Under-leveraged: Harvest target band is roughly 35-55% LTV.';
    }

    if (weightedLtv > 0.55) {
      return 'Over-leveraged: Harvest mode prioritizes de-leveraging under 55% LTV.';
    }
  }

  return null;
}

export function survivalScoreFromRunway(runwayMonths, capMonths = 60) {
  const x = runwayMonths === null ? capMonths : Math.max(runwayMonths, 0);
  const score = 100 / (1 + Math.exp(-(x - 6) / 1.5));
  return clamp(score, 0, 100);
}

export function portfolioLtvFragility(properties, objectiveId) {
  const objective = OBJECTIVES[objectiveId] || OBJECTIVES.fortress;
  const list = Array.from(properties || []);
  const totalValue = list.reduce((acc, property) => acc + Math.max(property.currentValue, 0), 0);
  if (totalValue <= 1e-9) {
    return 0;
  }

  const targetHigh = objective.targets.ltvMax;
  const hardCap = objective.targets.hardCap;

  const fragility = list.reduce((acc, property) => {
    const ltv = property.loanBalance / Math.max(property.currentValue, 1e-9);
    const frag = ltv <= targetHigh ? 0 : ltv >= hardCap ? 1 : (ltv - targetHigh) / (hardCap - targetHigh);
    const weight = Math.max(property.currentValue, 0) / totalValue;
    return acc + weight * frag;
  }, 0);

  return clamp(fragility, 0, 1);
}

export function runwayMonthsUnderStress(properties, scenario, alphaRepricing = 1) {
  const stressed = Array.from(properties || []).map((property) =>
    applyStressToProperty(property, scenario, alphaRepricing)
  );
  const metrics = computePortfolioMetricsRaw(stressed);
  if (metrics.totalMonthlyCashFlow >= 0) {
    return null;
  }

  return metrics.totalReserves / Math.max(Math.abs(metrics.totalMonthlyCashFlow), 1e-9);
}

function seededRandom(seed) {
  let state = (seed || 1) >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function liquidityAtRisk(
  properties,
  {
    months = 3,
    simulations = 1000,
    vacancyProbMonthly = 0.03,
    vacancySeverityRange = [0.3, 1],
    rentShockRange = [-0.05, 0],
    expenseShockRange = [0, 0.1],
    alphaRepricing = 0.25,
    baseRateShockAbs = 0,
    percentile = 0.95,
    seed = 42,
  } = {}
) {
  const list = Array.from(properties || []);
  if (!list.length) {
    return { lar: 0, meanDraw: 0, p50Draw: 0 };
  }

  const rand = seededRandom(seed);
  const uniform = (min, max) => min + (max - min) * rand();

  const draws = [];

  for (let i = 0; i < simulations; i += 1) {
    let totalDraw = 0;

    for (let m = 0; m < months; m += 1) {
      let monthCf = 0;

      list.forEach((property) => {
        let rent = property.rent;
        if (rand() < vacancyProbMonthly) {
          const severity = uniform(vacancySeverityRange[0], vacancySeverityRange[1]);
          rent *= 1 - severity;
        }

        rent *= 1 + uniform(rentShockRange[0], rentShockRange[1]);
        const expenses = property.expenses * (1 + uniform(expenseShockRange[0], expenseShockRange[1]));

        const rateDecimal = Math.max(
          toRateDecimal(property.rate) + clamp(alphaRepricing, 0, 1) * baseRateShockAbs,
          0
        );
        const ds = debtServiceInterestOnly(property.loanBalance, rateDecimal);
        const cf = rent - expenses - ds;
        monthCf += cf;
      });

      totalDraw += Math.max(0, -monthCf);
    }

    draws.push(totalDraw);
  }

  draws.sort((a, b) => a - b);
  const pIndex = Math.round((draws.length - 1) * percentile);
  const p50Index = Math.round((draws.length - 1) * 0.5);

  const meanDraw = draws.reduce((acc, value) => acc + value, 0) / draws.length;

  return {
    lar: draws[pIndex],
    meanDraw,
    p50Draw: draws[p50Index],
  };
}

function constraintsForObjective(objectiveId) {
  const objective = OBJECTIVES[objectiveId] || OBJECTIVES.fortress;
  return {
    maxWeightedLtv: objective.targets.ltvMax,
    minPortfolioDscr: objective.targets.dscrTarget,
    minReserveRunwayMonths: objective.targets.runwayTarget,
  };
}

function portfolioPassesConstraints(properties, objectiveId) {
  const c = constraintsForObjective(objectiveId);
  const pm = computePortfolioMetricsRaw(properties);

  if (pm.weightedLtv > c.maxWeightedLtv + 1e-9) {
    return false;
  }

  if (pm.totalMonthlyDebtService > 1e-9) {
    const dscr = pm.totalMonthlyNoi / pm.totalMonthlyDebtService;
    if (dscr < c.minPortfolioDscr - 1e-9) {
      return false;
    }
  }

  if (pm.reserveRunwayMonths !== null && pm.reserveRunwayMonths < c.minReserveRunwayMonths - 1e-9) {
    return false;
  }

  return true;
}

export function maxNextPurchasePrice(
  properties,
  objectiveId,
  assumptions = {
    downPaymentPct: 0.25,
    interestRateAnnual: 0.075,
    rentYieldMonthlyPctOfPrice: 0.009,
    expensePctOfRent: 0.35,
    reservesMonthsOfExpenses: 4,
  },
  search = {
    priceStart: 50000,
    priceStep: 25000,
    maxPrice: 5000000,
  }
) {
  const base = Array.from(properties || []);
  const dp = clamp(assumptions.downPaymentPct, 0, 1);
  const rentYield = Math.max(assumptions.rentYieldMonthlyPctOfPrice, 0);
  const expensePct = clamp(assumptions.expensePctOfRent, 0, 1);

  let price = Math.max(search.priceStart, 1);
  let best = 0;

  while (price <= search.maxPrice) {
    const rent = price * rentYield;
    const expenses = rent * expensePct;

    const candidate = {
      id: 'next-deal',
      name: 'Next Deal',
      location: '(assumed)',
      currentValue: price,
      loanBalance: price * (1 - dp),
      rate: Math.max(assumptions.interestRateAnnual, 0) * 100,
      rent,
      expenses,
      reservesAllocated: assumptions.reservesMonthsOfExpenses * expenses,
      lat: 0,
      lng: 0,
      purchasePrice: price,
    };

    const test = [...base, candidate];
    if (portfolioPassesConstraints(test, objectiveId)) {
      best = price;
      price += search.priceStep;
    } else {
      break;
    }
  }

  return { maxSafePrice: best };
}

export function calculatePortfolioMetrics(properties, stress, objectiveId = 'fortress', alphaRepricing = 1) {
  const objective = OBJECTIVES[objectiveId] || OBJECTIVES.fortress;
  const scenario = stressScenarioFromToggles(stress);
  const stressed = Array.from(properties || []).map((property) =>
    applyStressToProperty(property, scenario, alphaRepricing)
  );

  const raw = computePortfolioMetricsRaw(stressed);
  const concentration = concentrationScores(stressed);
  const compounding = compoundingScore(raw, concentration, objective);

  return {
    objective,
    propertyMetricsById: raw.propertyMetricsById,
    weightedLtv: raw.weightedLtv,
    reserveRunwayMonths: raw.reserveRunwayMonths,
    concentrationByMarket: concentration.concentrationByMarket,
    topMarket: concentration.topMarket,
    compoundingScore: Math.round(compounding.overallScore),
    portfolioWorth: raw.totalValue,
    portfolioCashFlow: raw.totalMonthlyCashFlow,
    vacancyRate: raw.vacancyRate,
    portfolioDscr:
      raw.totalMonthlyDebtService > 1e-9 ? raw.totalMonthlyNoi / raw.totalMonthlyDebtService : null,
    portfolioEquity: raw.totalEquity,
    totalValue: raw.totalValue,
    totalLoan: raw.totalLoan,
    totalMonthlyRent: raw.totalMonthlyRent,
    totalMonthlyOpex: raw.totalMonthlyExpenses,
    leverageAlert: leverageAlert(raw.weightedLtv, objective.id),
    scoreWeights: {
      leverageAlignment: objective.weights.ltv * 100,
      dscrHealth: objective.weights.dscr * 100,
      reserveRunway: objective.weights.runway * 100,
      marketConcentration: objective.weights.concentration * 100,
    },
    scoreBreakdown: {
      ltvScore: compounding.ltvScore,
      dscrScore: compounding.dscrScore,
      runwayScore: compounding.runwayScore,
      concentrationScore: compounding.concentrationScore,
    },
    survivalScore: survivalScoreFromRunway(raw.reserveRunwayMonths),
    ltvFragilityIndex: portfolioLtvFragility(stressed, objective.id),
    totalMonthlyExpenses: raw.totalMonthlyExpenses,
    totalReserves: raw.totalReserves,
  };
}
