import cors from 'cors';
import express from 'express';
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

const requiredEnv = [
  'STRIPE_SECRET_KEY',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'STRIPE_PRICE_STARTER_MONTHLY',
  'STRIPE_PRICE_PRO_MONTHLY',
];

const missingEnv = requiredEnv.filter((key) => !process.env[key]);
if (missingEnv.length > 0) {
  console.error(`Missing required env vars: ${missingEnv.join(', ')}`);
}

const app = express();
const port = Number(process.env.BILLING_PORT || 8787);

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2025-01-27.acacia',
});

const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  { auth: { persistSession: false, autoRefreshToken: false } }
);

const allowedOrigins = (process.env.BILLING_ALLOWED_ORIGINS || 'http://localhost:5194,http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const planCatalog = {
  starter: {
    key: 'starter',
    label: 'Starter',
    amount: 2999,
    priceMonthly: process.env.STRIPE_PRICE_STARTER_MONTHLY,
  },
  pro: {
    key: 'pro',
    label: 'Pro',
    amount: 7999,
    priceMonthly: process.env.STRIPE_PRICE_PRO_MONTHLY,
  },
};

function getOrigin(req) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    return origin;
  }
  return allowedOrigins[0] || '*';
}

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error('Origin not allowed by billing API CORS policy.'));
    },
    credentials: true,
  })
);

app.get('/health', (_req, res) => {
  res.json({ ok: true, plans: Object.keys(planCatalog) });
});

app.use('/api/billing/webhook', express.raw({ type: 'application/json' }));
app.use(express.json());

async function getUserFromAuth(req, res) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing bearer token.' });
    return null;
  }

  const token = auth.slice('Bearer '.length);
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data?.user) {
    res.status(401).json({ error: 'Invalid auth token.' });
    return null;
  }

  return data.user;
}

async function upsertProfileBillingState(userId, patch) {
  const payload = { user_id: userId, ...patch };
  await supabase.from('profiles').upsert(payload, { onConflict: 'user_id' });
}

async function ensureStripeCustomer(user) {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('stripe_customer_id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Could not load profile for billing.');
  }

  if (profile?.stripe_customer_id) {
    return profile.stripe_customer_id;
  }

  const customer = await stripe.customers.create({
    email: user.email || undefined,
    metadata: { supabase_user_id: user.id },
  });

  await upsertProfileBillingState(user.id, {
    stripe_customer_id: customer.id,
    billing_email: user.email || null,
  });

  return customer.id;
}

async function loadCurrentSubscription(customerId) {
  const subs = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 1,
  });
  return subs.data[0] || null;
}

function derivePlanKeyFromSubscription(subscription) {
  const priceId = subscription?.items?.data?.[0]?.price?.id;
  if (!priceId) {
    return null;
  }

  const plans = Object.values(planCatalog);
  const found = plans.find((plan) => plan.priceMonthly === priceId);
  return found?.key || null;
}

app.post('/api/billing/create-checkout-session', async (req, res) => {
  try {
    const user = await getUserFromAuth(req, res);
    if (!user) {
      return;
    }

    const planKey = String(req.body?.planKey || 'starter').toLowerCase();
    const plan = planCatalog[planKey];

    if (!plan?.priceMonthly) {
      res.status(400).json({ error: 'Invalid or unconfigured plan.' });
      return;
    }

    const customerId = await ensureStripeCustomer(user);

    const appUrl = process.env.APP_URL || getOrigin(req);
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: plan.priceMonthly, quantity: 1 }],
      allow_promotion_codes: true,
      success_url: `${appUrl}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/?billing=cancelled`,
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          plan_key: plan.key,
        },
      },
      metadata: {
        supabase_user_id: user.id,
        plan_key: plan.key,
      },
      customer_update: {
        address: 'auto',
        name: 'auto',
      },
    });

    res.json({ url: session.url });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Could not create checkout session.' });
  }
});

app.post('/api/billing/create-portal-session', async (req, res) => {
  try {
    const user = await getUserFromAuth(req, res);
    if (!user) {
      return;
    }

    const customerId = await ensureStripeCustomer(user);
    const appUrl = process.env.APP_URL || getOrigin(req);

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${appUrl}/?view=settings`,
    });

    res.json({ url: portalSession.url });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Could not create portal session.' });
  }
});

app.get('/api/billing/subscription', async (req, res) => {
  try {
    const user = await getUserFromAuth(req, res);
    if (!user) {
      return;
    }

    const customerId = await ensureStripeCustomer(user);
    const subscription = await loadCurrentSubscription(customerId);

    if (!subscription) {
      res.json({
        customerId,
        status: 'inactive',
        planKey: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
      });
      return;
    }

    res.json({
      customerId,
      status: subscription.status,
      planKey: derivePlanKeyFromSubscription(subscription),
      currentPeriodEnd: subscription.current_period_end
        ? new Date(subscription.current_period_end * 1000).toISOString()
        : null,
      cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
    });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Could not load subscription status.' });
  }
});

app.post('/api/billing/webhook', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    res.status(500).send('Missing STRIPE_WEBHOOK_SECRET');
    return;
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    res.status(400).send(`Webhook Error: ${err.message}`);
    return;
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const userId = session?.metadata?.supabase_user_id;
        const subId = session?.subscription;
        const customerId = session?.customer;

        if (userId) {
          await upsertProfileBillingState(userId, {
            stripe_customer_id: customerId || null,
            stripe_subscription_id: typeof subId === 'string' ? subId : null,
          });
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object;
        const customerId = subscription.customer;
        const planKey = derivePlanKeyFromSubscription(subscription);

        const userId =
          subscription.metadata?.supabase_user_id ||
          (await (async () => {
            const customer = await stripe.customers.retrieve(customerId);
            if (!('deleted' in customer) && customer.metadata?.supabase_user_id) {
              return customer.metadata.supabase_user_id;
            }
            return null;
          })());

        if (userId) {
          await upsertProfileBillingState(userId, {
            stripe_customer_id: customerId,
            stripe_subscription_id: subscription.id,
            subscription_status: subscription.status,
            plan_key: planKey,
            current_period_end: subscription.current_period_end
              ? new Date(subscription.current_period_end * 1000).toISOString()
              : null,
            cancel_at_period_end: Boolean(subscription.cancel_at_period_end),
          });

          await supabase
            .from('subscription_events')
            .insert({
              user_id: userId,
              stripe_event_id: event.id,
              event_type: event.type,
              payload: event.data.object,
            })
            .then(() => {})
            .catch(() => {});
        }
        break;
      }
      default:
        break;
    }

    res.json({ received: true });
  } catch (error) {
    res.status(500).send(error.message || 'Webhook handler failed.');
  }
});

app.listen(port, () => {
  console.log(`Billing API listening on http://localhost:${port}`);
});
