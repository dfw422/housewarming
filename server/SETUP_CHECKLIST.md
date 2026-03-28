# Billing Setup Checklist

## 0) Security first
1. Rotate the exposed live secret key in Stripe Dashboard.
2. Use only the new key in env.

## 1) Install deps
```bash
npm install
```

## 2) Create Starter/Pro prices (automated)
Set your key for this shell and run:

```bash
export STRIPE_SECRET_KEY=sk_live_your_rotated_key
npm run billing:setup:prices
```

Copy output values:
- `STRIPE_PRICE_STARTER_MONTHLY` (29.99)
- `STRIPE_PRICE_PRO_MONTHLY` (79.99)

## 3) Create billing env file
Create `.env.billing.local` with:

```env
# Frontend
VITE_BILLING_API_URL=http://localhost:8787

# Billing API
BILLING_PORT=8787
APP_URL=http://localhost:5194
BILLING_ALLOWED_ORIGINS=http://localhost:5194

STRIPE_SECRET_KEY=sk_live_your_rotated_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret
STRIPE_PRICE_STARTER_MONTHLY=price_...
STRIPE_PRICE_PRO_MONTHLY=price_...

SUPABASE_URL=https://djkrcqqyqvioepzntqbs.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

## 4) Webhook endpoint in Stripe Dashboard
Add endpoint:
- URL: `https://YOUR_BILLING_API_DOMAIN/api/billing/webhook`

Subscribe to events:
- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Copy signing secret to `STRIPE_WEBHOOK_SECRET`.

## 5) DB migration
Run SQL from:
- `supabase/migrations/20260215_add_subscription_fields.sql`

## 6) Start services
```bash
# Terminal 1: billing API (loads .env.billing.local with your shell tooling)
npm run billing:dev

# Terminal 2: frontend
npm run dev -- --host --port 5194
```

## 7) Test flow
1. Open Settings > Billing
2. Buy Starter and verify:
   - max 10 properties enforced
3. Buy Pro and verify:
   - unlimited properties
   - projection scenario save/compare enabled
   - CSV export enabled
   - advanced workspace tabs enabled
