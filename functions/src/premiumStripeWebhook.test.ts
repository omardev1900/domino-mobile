import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    getFailedSubscriptionInvoice,
    getPaidRechargeSaleId,
    getPaidSubscriptionInvoice,
    getStartedSubscription,
    getSubscriptionLifecycle,
} from './premiumStripeWebhook';

describe('Stripe recharge event selection', () => {
    it('accepts only a paid Checkout completion with its server sale identifier', () => {
        assert.equal(
            getPaidRechargeSaleId({
                id: 'evt_1',
                type: 'checkout.session.completed',
                data: { object: { payment_status: 'paid', metadata: { saleId: 'sale_123' } } },
            }),
            'sale_123',
        );
    });

    it('extracts the Stripe subscription only from a paid Checkout completion', () => {
        assert.deepEqual(
            getStartedSubscription({
                type: 'checkout.session.completed',
                data: {
                    object: {
                        id: 'cs_123',
                        payment_status: 'paid',
                        client_reference_id: 'sale_sub',
                        subscription: 'sub_123',
                        customer: 'cus_123',
                    },
                },
            }),
            { saleId: 'sale_sub', subscriptionId: 'sub_123', sessionId: 'cs_123', customerId: 'cus_123' },
        );
        assert.equal(
            getStartedSubscription({
                type: 'checkout.session.completed',
                data: { object: { payment_status: 'paid' } },
            }),
            null,
        );
    });

    it('extracts a paid renewal period and converts Stripe seconds to milliseconds', () => {
        assert.deepEqual(
            getPaidSubscriptionInvoice({
                type: 'invoice.paid',
                data: {
                    object: {
                        id: 'in_123',
                        subscription: 'sub_123',
                        customer: 'cus_123',
                        lines: { data: [{ period: { end: 1_800_000_000 } }] },
                    },
                },
            }),
            {
                invoiceId: 'in_123',
                subscriptionId: 'sub_123',
                customerId: 'cus_123',
                periodEnd: 1_800_000_000_000,
            },
        );
    });

    it('records cancellation and deletion lifecycle without granting a period', () => {
        assert.deepEqual(
            getSubscriptionLifecycle({
                type: 'customer.subscription.updated',
                data: {
                    object: {
                        id: 'sub_123',
                        status: 'active',
                        current_period_end: 1_800_000_000,
                        cancel_at_period_end: true,
                    },
                },
            }),
            {
                subscriptionId: 'sub_123',
                status: 'active',
                currentPeriodEnd: 1_800_000_000_000,
                cancelAtPeriodEnd: true,
            },
        );
    });

    it('records a failed payment without extending Premium', () => {
        assert.deepEqual(
            getFailedSubscriptionInvoice({
                type: 'invoice.payment_failed',
                data: { object: { subscription: 'sub_123' } },
            }),
            { subscriptionId: 'sub_123' },
        );
    });

    it('ignores unpaid, unrelated, and malformed events', () => {
        assert.equal(
            getPaidRechargeSaleId({
                type: 'checkout.session.completed',
                data: { object: { payment_status: 'unpaid' } },
            }),
            null,
        );
        assert.equal(getPaidRechargeSaleId({ type: 'invoice.paid' }), null);
        assert.equal(
            getPaidRechargeSaleId({
                type: 'checkout.session.completed',
                data: { object: { payment_status: 'paid' } },
            }),
            null,
        );
    });
});

import { chargeState } from './premiumSync';
it('supports paid deferred sessions and Dahlia invoice fields', () => {
    assert.equal(
        getPaidRechargeSaleId({
            type: 'checkout.session.async_payment_succeeded',
            data: { object: { payment_status: 'paid', metadata: { saleId: 'sale' } } },
        }),
        'sale',
    );
    const object = {
        id: 'inv',
        parent: { type: 'subscription_details', subscription_details: { subscription: 'sub' } },
    };
    assert.equal(getPaidSubscriptionInvoice({ type: 'invoice.paid', data: { object } })?.subscriptionId, 'sub');
    assert.equal(
        getFailedSubscriptionInvoice({ type: 'invoice.payment_failed', data: { object } })?.subscriptionId,
        'sub',
    );
    assert.equal(
        getSubscriptionLifecycle({
            type: 'customer.subscription.updated',
            data: { object: { id: 'sub', status: 'active', items: { data: [{ current_period_end: 123 }] } } },
        })?.currentPeriodEnd,
        123000,
    );
});
it('rejects mismatched, refunded or disputed charges', () => {
    const c = {
        id: 'ch',
        paid: true,
        amount: 299,
        currency: 'eur',
        amount_refunded: 0,
        disputed: false,
        created: 1,
    };
    assert.equal(chargeState(c, 299, 'eur'), 'PAID');
    assert.equal(chargeState(c, 399, 'eur'), 'REVIEW');
    assert.equal(chargeState({ ...c, amount_refunded: 299 }, 299, 'eur'), 'REFUNDED');
    assert.equal(chargeState({ ...c, amount_refunded: 1 }, 299, 'eur'), 'PARTIAL_REFUND');
    assert.equal(chargeState({ ...c, disputed: true }, 299, 'eur'), 'DISPUTED');
});
