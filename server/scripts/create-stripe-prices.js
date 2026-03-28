import Stripe from 'stripe';

const secretKey = process.env.STRIPE_SECRET_KEY;
if (!secretKey) {
  console.error('Missing STRIPE_SECRET_KEY');
  process.exit(1);
}

const stripe = new Stripe(secretKey, {
  apiVersion: '2025-01-27.acacia',
});

async function run() {
  const productName = process.env.STRIPE_PRODUCT_NAME || 'DFW Tycoon';
  const currency = (process.env.STRIPE_CURRENCY || 'usd').toLowerCase();

  const product = await stripe.products.create({
    name: productName,
    description: 'Real estate portfolio platform subscription',
    metadata: {
      app: 'ret-tycoon',
    },
  });

  const starterPrice = await stripe.prices.create({
    product: product.id,
    currency,
    unit_amount: 2999,
    recurring: {
      interval: 'month',
    },
    nickname: 'Starter Monthly 29.99',
    metadata: {
      plan_key: 'starter',
    },
  });

  const proPrice = await stripe.prices.create({
    product: product.id,
    currency,
    unit_amount: 7999,
    recurring: {
      interval: 'month',
    },
    nickname: 'Pro Monthly 79.99',
    metadata: {
      plan_key: 'pro',
    },
  });

  const mode = secretKey.startsWith('sk_live_') ? 'LIVE' : 'TEST';

  console.log(`\nCreated Stripe ${mode} product + prices:`);
  console.log(`PRODUCT_ID=${product.id}`);
  console.log(`STRIPE_PRICE_STARTER_MONTHLY=${starterPrice.id}`);
  console.log(`STRIPE_PRICE_PRO_MONTHLY=${proPrice.id}`);
  console.log('\nPaste these into your billing env file.');
}

run().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
