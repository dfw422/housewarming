function pmt(principal, monthlyRate, nMonths) {
  if (nMonths <= 0) {
    return 0;
  }
  if (Math.abs(monthlyRate) < 1e-12) {
    return principal / nMonths;
  }

  const x = (1 + monthlyRate) ** nMonths;
  return (principal * (monthlyRate * x)) / (x - 1);
}

export function buildAmortSchedule({
  principal,
  annualRate,
  termMonths,
  mode = 'fixed_pi',
  interestOnlyMonths = 0,
  paymentAmount = null,
}) {
  const r = Math.max(annualRate, 0) / 12;
  let balance = Math.max(principal, 0);

  const rows = [];

  const ioMonths = Math.max(0, interestOnlyMonths | 0);
  const totalMonths = Math.max(0, termMonths | 0);
  const remainingMonths = Math.max(0, totalMonths - ioMonths);

  const fixedPayment = pmt(balance, r, totalMonths);

  for (let m = 0; m < totalMonths; m += 1) {
    const balanceStart = balance;
    const interest = balanceStart * r;

    let payment = 0;
    let principalPaid = 0;

    if (mode === 'interest_only' || (ioMonths > 0 && m < ioMonths)) {
      payment = interest;
      principalPaid = 0;
    } else if (mode === 'payment' && paymentAmount != null) {
      payment = Math.max(Number(paymentAmount) || 0, 0);
      principalPaid = Math.max(0, payment - interest);
      principalPaid = Math.min(principalPaid, balanceStart);
    } else {
      if (ioMonths > 0 && m === ioMonths) {
        payment = pmt(balanceStart, r, remainingMonths);
      } else {
        payment = fixedPayment;
      }
      principalPaid = Math.max(0, payment - interest);
      principalPaid = Math.min(principalPaid, balanceStart);
    }

    const balanceEnd = Math.max(0, balanceStart - principalPaid);

    rows.push({
      monthIndex: m,
      payment,
      interest,
      principalPaid,
      balanceStart,
      balanceEnd,
    });

    balance = balanceEnd;
    if (balance <= 1e-9) {
      break;
    }
  }

  return rows;
}
