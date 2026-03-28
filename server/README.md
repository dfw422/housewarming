# Billing API (Stripe Checkout Subscriptions)

This server powers Stripe subscription billing for:
- Starter: $29.99/mo
- Pro: $79.99/mo

## Endpoints

- `GET /health`
- `GET /api/billing/subscription` (auth required)
- `POST /api/billing/create-checkout-session` (auth required)
- `POST /api/billing/create-portal-session` (auth required)
- `POST /api/billing/webhook` (Stripe webhook)

## Run

1. Install dependencies:
   - `npm install`
2. Set env vars from `.env.billing.example`
3. Start billing server:
   - `npm run billing:dev`

## Stripe Dashboard setup

Create two recurring monthly prices:
- Starter 29.99 USD/month
- Pro 79.99 USD/month

Set their IDs in:
- `STRIPE_PRICE_STARTER_MONTHLY`
- `STRIPE_PRICE_PRO_MONTHLY`

You can auto-create prices from API:

```bash
STRIPE_SECRET_KEY=sk_test_or_live_key npm run billing:setup:prices
```

## Webhook

Use Stripe CLI for local forwarding:

```bash
stripe listen --forward-to localhost:8787/api/billing/webhook
```

Copy the webhook signing secret into `STRIPE_WEBHOOK_SECRET`.

## Full setup checklist

See:
- `server/SETUP_CHECKLIST.md`
