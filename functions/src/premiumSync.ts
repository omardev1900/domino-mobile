import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions';
import { fulfillPaidRecharge, derivePaidRechargeCode } from './premiumSalesFulfillment';
import { fulfillPaidSubscriptionPeriod } from './premiumSubscriptionFulfillment';
import { hashPremiumCode } from './premiumAccess';
import { getPremiumSaleProduct } from './premiumSalesCatalog';

type DB = admin.firestore.Firestore;
type Charge = {
    id: string;
    paid: boolean;
    amount: number;
    currency: string;
    amount_refunded: number;
    disputed: boolean;
    created: number;
};
type Invoice = {
    id: string;
    status: string;
    amount_paid: number;
    currency: string;
    subtotal: number;
    subscription?: string;
    parent?: { subscription_details?: { subscription: string } };
    lines: { data: { period: { end: number } }[] };
};
type Session = {
    id: string;
    livemode: boolean;
    status: string;
    payment_status: string;
    metadata: { saleId: string; productId: string };
    currency: string;
    amount_total: number;
    amount_subtotal: number;
    mode: string;
    payment_intent?: { latest_charge: Charge };
    invoice?: Invoice;
    subscription?: {
        id: string;
        customer: string;
        status: string;
        metadata: { saleId: string };
        latest_invoice: string;
    };
};
export async function stripeGet<T>(path: string): Promise<T> {
    const response = await fetch('https://api.stripe.com/v1/' + path, {
        headers: { Authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Stripe HTTP ' + response.status);
    return response.json() as Promise<T>;
}
export function chargeState(c: Charge | undefined, amount: number, currency: string) {
    if (!c?.paid || c.amount !== amount || c.currency !== currency) return 'REVIEW';
    if (c.disputed) return 'DISPUTED';
    if (c.amount_refunded) return c.amount_refunded === amount ? 'REFUNDED' : 'PARTIAL_REFUND';
    return 'PAID';
}
export async function syncSale(db: DB, id: string, actor: string, action = 'auto', invoiceId?: string) {
    const ref = db.collection('premium_sales').doc(id);
    const sale = (await ref.get()).data();
    if (!sale) throw Error('Vente inconnue');
    const live = /^[sr]k_live_/.test(process.env.STRIPE_SECRET_KEY ?? '');
    if (
        !sale.stripeCheckoutSessionId &&
        sale.syncVersion === 2 &&
        sale.status === 'CHECKOUT_CREATED' &&
        sale.createdAt.toMillis() < Date.now() - 300000
    ) {
        const sessions = await stripeGet<{ data: Session[] }>(
            'checkout/sessions?limit=100&created[gte]=' +
                Math.floor(sale.createdAt.toMillis() / 1000 - 60) +
                '&created[lte]=' +
                Math.floor(sale.createdAt.toMillis() / 1000 + 120),
        );
        const matches = sessions.data.filter((s) => s.metadata?.saleId === id);
        if (matches.length === 1) {
            sale.stripeCheckoutSessionId = matches[0].id;
            if (action !== 'preview') await ref.update({ stripeCheckoutSessionId: matches[0].id });
        }
    }
    if (!/^cs_(live|test)_\w+$/.test(sale.stripeCheckoutSessionId)) throw Error('Session requise');
    const session = await stripeGet<Session>(
        'checkout/sessions/' +
            sale.stripeCheckoutSessionId +
            '?expand[]=payment_intent.latest_charge&expand[]=invoice&expand[]=subscription',
    );
    const product = getPremiumSaleProduct(sale.productId);
    const isSub = product.kind === 'SUBSCRIPTION';
    const sub = session.subscription;
    const preview = action === 'preview';
    const audit = ref.collection('history').doc();
    const now = admin.firestore.FieldValue.serverTimestamp();
    const finish = async (result: string, fields: admin.firestore.DocumentData = {}) => {
        if (!preview) {
            const batch = db.batch();
            batch.update(ref, { ...fields, verification: result, checkedAt: now });
            batch.create(audit, { action, actor, result, at: now });
            await batch.commit();
        }
        return result;
    };
    if (
        session.livemode !== live ||
        session.id !== sale.stripeCheckoutSessionId ||
        session.metadata?.saleId !== id ||
        session.metadata.productId !== sale.productId ||
        product.kind !== sale.kind ||
        session.mode !== (isSub ? 'subscription' : 'payment') ||
        session.amount_subtotal !== sale.priceCents ||
        sale.priceCents !== product.priceCents ||
        session.currency !== product.currency.toLowerCase()
    )
        return finish('REVIEW');
    if (session.status === 'expired') return finish('EXPIRED', { status: 'EXPIRED' });
    if (session.payment_status !== 'paid' || session.status !== 'complete') return finish('UNPAID');
    let charge = session.payment_intent?.latest_charge;
    let invoice = session.invoice;
    let amount = session.amount_total;
    if (isSub) {
        if (!sub || sub.metadata.saleId !== id || !sale.accountUid) return finish('REVIEW');
        if(invoiceId && invoiceId!==sub.latest_invoice)return 'OLDER_INVOICE';
        const target = sub.latest_invoice;
        if (target !== invoice?.id) invoice = await stripeGet<Invoice>('invoices/' + encodeURIComponent(target));
        if (
            !invoice ||
            invoice.status !== 'paid' ||
            (invoice.parent?.subscription_details?.subscription ?? invoice.subscription) !== sub.id ||
            invoice.currency !== session.currency ||
            invoice.subtotal !== product.priceCents ||
            invoice.lines.data.length !== 1
        )
            return finish('REVIEW');
        amount = invoice.amount_paid;
        const payments = await stripeGet<{ data: { payment: { payment_intent?: { latest_charge: string } } }[] }>(
            'invoice_payments?invoice=' + invoice.id + '&status=paid&expand[]=data.payment.payment_intent',
        );
        const chargeId = payments.data[0]?.payment.payment_intent?.latest_charge;
        if (!chargeId || payments.data.length !== 1) return finish('REVIEW');
        charge = await stripeGet<Charge>('charges/' + encodeURIComponent(chargeId));
    }
    const state = chargeState(charge, amount, session.currency);
    if (!charge || state === 'REVIEW') return finish('REVIEW');
    const facts = {
        stripeChargeId: charge.id,
        paidAt: admin.firestore.Timestamp.fromMillis(charge.created * 1000),
        paidCents: amount,
        refundCents: charge.amount_refunded,
    };
    if (state !== 'PAID') return finish(state, facts);
    const secret = process.env.PREMIUM_CODE_SECRET;
    if (!secret) throw Error('Secret manquant');
    if (isSub && sub && invoice) {
        const end = invoice.lines.data[0].period.end * 1000;
        if (sub.status !== 'active' || end <= Date.now() || invoice.id !== sub.latest_invoice)
            return finish('REVIEW', facts);
        const legacy = !sale.syncVersion && !sale.stripeSubscriptionId;
        const rights = (await db.doc('premium_entitlements/' + sale.accountUid).get()).data();
        if (rights?.revokedAt) return finish('REVIEW', facts);
        const manual = rights?.source === 'ADMIN_GRANT' && rights.expiresAt?.toMillis() > Date.now();
        const recover = legacy && !rights && sale.coins===product.coins && (await db.doc('users/'+sale.accountUid).get()).exists;
        if (legacy && !(manual && action==='link') && !(recover && action==='recover'))
            return finish(manual ? 'LINK_ONLY' : recover && preview ? 'RECOVER' : 'REVIEW', facts);
        if (preview) return 'SUBSCRIPTION_ACTIVE';
        await fulfillPaidSubscriptionPeriod(db, {
            saleId: id,
            subscriptionId: sub.id,
            periodEnd: end,
            customerId: sub.customer,
            invoiceId: invoice.id,
            eventId: 'stripe_' + invoice.id,
            linkOnly: legacy && manual, recover,
        });
        return finish('SUBSCRIPTION_ACTIVE', facts);
    }
    const codes = await db.collection('premium_codes').where('saleId', '==', id).get();
    const hash = hashPremiumCode(derivePaidRechargeCode(id, secret));
    if (
        codes.size > 1 ||
        (!codes.empty && codes.docs[0].id !== hash) ||
        (!sale.syncVersion && codes.empty) ||
        !sale.email
    )
        return finish('REVIEW', facts);
    if (!preview && codes.empty && action !== 'resend')
        await fulfillPaidRecharge(db, id, 'stripe_' + session.id, secret);
    if (action === 'resend') {
        const mail = db.doc('premium_outbox/' + id);
        await db.runTransaction(async (tx) => {
            const [code, out] = await Promise.all([tx.get(db.doc('premium_codes/' + hash)), tx.get(mail)]);
            if (
                code.get('saleId') !== id ||
                !code.get('active') ||
                code.get('redemptionCount') !== 0 ||
                code.get('expiresAt').toMillis() <= Date.now() ||
                ['PROCESSING', 'PENDING', 'RETRYING'].includes(out.get('status'))
            )
                throw Error('Renvoi interdit');
            tx.set(mail, {
                email: sale.email,
                productId: sale.productId,
                status: 'PENDING',
                generation: (out.get('generation') ?? 0) + 1,
                attempts: 0,
                createdAt: now,
                updatedAt: now,
            });
        });
    }
    return finish('PAID', { ...facts, status: 'PAID' });
}

const runtime = functions
    .region('europe-west1')
    .runWith({ secrets: ['STRIPE_SECRET_KEY', 'PREMIUM_CODE_SECRET'], timeoutSeconds: 300 });
export const premiumAdmin = (db: DB) =>
    runtime.https.onCall(async (data, ctx) => {
        const uid = ctx.auth?.uid;
        const adminData = uid ? (await db.doc('admins/' + uid).get()).data() : undefined;
        if (!uid || !adminData || (adminData.role !== undefined && adminData.role !== 'superadmin'))
            throw new functions.https.HttpsError('permission-denied', 'Accès refusé');
        if (
            !/^[A-Za-z0-9]{20}$/.test(data.id) ||
            !['preview', 'sync', 'link', 'recover', 'resend', 'history'].includes(data.action)
        )
            throw new functions.https.HttpsError('invalid-argument', 'Action invalide');
        const history = db.doc('premium_sales/' + data.id).collection('history');
        if (data.action === 'history')
            return (await history.orderBy('at', 'desc').limit(20).get()).docs
                .map((d) =>
                    [d.get('at').toDate().toISOString(), d.get('actor'), d.get('action'), d.get('result')].join(
                        ' ',
                    ),
                )
                .join('\n');
        try {
            return await syncSale(db, data.id, uid, data.action);
        } catch {
            await history.add({ actor: uid, action: data.action, result: 'ERROR', at: new Date() });
            throw new functions.https.HttpsError('failed-precondition', 'Contrôle ou action impossible');
        }
    });
export const premiumScan = (db: DB) =>
    runtime.pubsub.schedule('every 5 minutes').onRun(async () => {
        const pending = await db
            .collection('premium_sales')
            .where('status', 'in', ['CHECKOUT_OPEN', 'CHECKOUT_CREATED', 'SUBSCRIPTION_ACTIVE'])
            .get();
        for (const doc of pending.docs) {
            const s = doc.data();
            if (
                (s.status === 'CHECKOUT_CREATED' && s.createdAt?.toMillis() > Date.now() - 300000) ||
                (!s.syncVersion && !s.stripeSubscriptionId) ||
                s.currentPeriodEnd?.toMillis() > Date.now() ||
                s.checkedAt?.toMillis() > Date.now() - 240000
            )
                continue;
            try {
                await syncSale(db, doc.id, 'scheduler');
            } catch {
                functions.logger.error('Premium à vérifier', { saleId: doc.id });
                await doc.ref.update({ verification: 'ERROR', checkedAt: new Date() });
            }
        }
    });
