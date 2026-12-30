// Read-only. Input is the JSON stream from premium-snapshot.cjs.
const { execFileSync } = require('node:child_process');
async function audit() {
    const rows = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    const key = execFileSync(
        'firebase',
        ['functions:secrets:access', 'STRIPE_SECRET_KEY', '--project', 'domino-martinique-v1'],
        { encoding: 'utf8' },
    ).trim();
    if (!/^[sr]k_live_\w+$/.test(key)) throw Error('key');
    async function get(path) {
        const r = await fetch('https://api.stripe.com/v1/' + path, {
            headers: { Authorization: 'Bearer ' + key },
            redirect: 'error',
        });
        if (!r.ok) throw Error(String(r.status));
        return r.json();
    }
    const counts = {};
    for (const row of rows) {
        if (!/^cs_live_\w+$/.test(row.session)) {
            process.stdout.write(
                JSON.stringify([
                    row.kind,
                    row.status,
                    row.mail,
                    row.session?.startsWith('cs_test_') ? 'test' : 'unknown',
                ]) + '\n',
            );
            continue;
        }
        const s = await get(
            'checkout/sessions/' +
                row.session +
                '?expand[]=payment_intent.latest_charge&expand[]=invoice&expand[]=subscription',
        );
        const valid =
            s.livemode &&
            s.metadata?.saleId === row.id &&
            s.metadata.productId === row.product &&
            s.currency === row.currency.toLowerCase() &&
            s.amount_subtotal === row.price;
        const c = s.payment_intent?.latest_charge;
        if (s.subscription) {
            const inv = s.invoice;
            const payments = await get(
                'invoice_payments?invoice=' + inv.id + '&status=paid&expand[]=data.payment.payment_intent',
            );
            const pi = payments.data[0]?.payment?.payment_intent;
            const charge = pi?.latest_charge ? await get('charges/' + pi.latest_charge) : null;
            process.stdout.write(
                JSON.stringify({
                    ref: row.suffix,
                    linked: row.linked,
                    revoked: row.revoked,
                    expiry: row.expiry,
                    period: s.subscription.items.data[0].current_period_end,
                    product: row.product,
                    invoice: inv.status,
                    amount: inv.amount_paid,
                    refund: charge?.amount_refunded,
                    dispute: charge?.disputed,
                    legacy: !!s.subscription.current_period_end,
                }) + '\n',
            );
        }
        const state = [
            row.kind,
            row.status,
            s.status,
            s.payment_status,
            valid ? 'match' : 'review',
            s.subscription?.status,
            row.active ? 'active' : '',
            row.source,
            row.codes,
            row.used,
            row.mail,
            c?.amount_refunded ? 'refund' : '',
            c?.disputed ? 'dispute' : '',
            row.email ? 'email' : s.customer_details?.email ? 'stripeEmail' : 'noEmail',
        ]
            .filter(Boolean)
            .join('/');
        const group = (counts[state] ??= { n: 0, cents: 0 });
        group.n++;
        group.cents += s.payment_status === 'paid' ? s.amount_total : 0;
    }
    process.stdout.write(JSON.stringify(counts, null, 2) + '\n');
    const hooks = await get('webhook_endpoints?limit=100');
    for (const h of hooks.data.filter((h) => h.url.includes('stripePremiumWebhook')))
        process.stdout.write(JSON.stringify([h.status, h.api_version, h.enabled_events]) + '\n');
}
audit().catch((e) => {
    process.stderr.write('Audit incomplet ' + (/^\d+$/.test(e.message) ? e.message : '') + '\n');
    process.exitCode = 1;
});
