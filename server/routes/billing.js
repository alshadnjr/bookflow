import { Router } from 'express';
import Stripe from 'stripe';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';

const router = Router();
let stripeClient = null;

function getStripeClient() {
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');
  }
  return stripeClient;
}

export function setStripeClient(customClient) {
  stripeClient = customClient;
}

export function getClientBaseUrl() {
  const rawUrl = process.env.CLIENT_URL;
  if (rawUrl) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('CLIENT_URL must be a valid URL');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('CLIENT_URL must use http or https protocol');
    }
    return rawUrl.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CLIENT_URL must be configured in production');
  }
  return 'http://localhost:5173';
}

router.post('/create-checkout-session', protect, async (req, res) => {
  try {
    const clientUrl = getClientBaseUrl();
    const session = await getStripeClient().checkout.sessions.create({
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [{
        price: process.env.STRIPE_PRICE_ID,
        quantity: 1,
      }],
      client_reference_id: req.user._id.toString(),
      customer_email: req.user.email,
      success_url: `${clientUrl}/dashboard?billing=success`,
      cancel_url: `${clientUrl}/dashboard/billing`,
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error('Create checkout session error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/portal', protect, async (req, res) => {
  try {
    if (!req.user.stripeCustomerId) {
      return res.status(400).json({ error: 'No customer ID' });
    }
    const clientUrl = getClientBaseUrl();
    const session = await getStripeClient().billingPortal.sessions.create({
      customer: req.user.stripeCustomerId,
      return_url: `${clientUrl}/dashboard/billing`,
    });
    res.json({ url: session.url });
  } catch (err) {
    console.error('Create billing portal error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export async function handleWebhook(req, res) {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = getStripeClient().webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).json({ error: 'Invalid webhook signature' });
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object;
      const user = await User.findById(session.client_reference_id);
      if (user) {
        user.subscriptionActive = true;
        user.stripeCustomerId = session.customer;
        user.stripeSubscriptionId = session.subscription;
        await user.save();
      }
    }

    if (event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object;
      const user = await User.findOne({ stripeSubscriptionId: subscription.id });
      if (user) {
        user.subscriptionActive = false;
        await user.save();
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Webhook handler error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

export default router;
