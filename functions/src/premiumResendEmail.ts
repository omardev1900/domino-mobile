import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';
import { derivePaidRechargeCode } from './premiumSalesFulfillment';
import { getPremiumSaleProduct } from './premiumSalesCatalog';

const resendApiKey = defineSecret('RESEND_API_KEY');
const premiumCodeSecret = defineSecret('PREMIUM_CODE_SECRET');
const SENDER = { email: 'contact@domino-martinique.online', name: 'Domino Martinique' };

type RechargeOutbox = { email?: string; productId?: string };

export function buildResendRechargeEmail(email: string, code: string, productId: string) {
    const product = getPremiumSaleProduct(productId);
    return {
        from: SENDER.name + " <" + SENDER.email + ">",
        to: [email],
        subject: 'Votre code Premium Domino Martinique',
        html: `<h1>Votre code Premium</h1><p>Merci pour votre achat de <strong>${product.label}</strong>.</p><p style="font-size:24px;font-weight:bold;letter-spacing:2px">${code}</p><p>Ce code est utilisable une seule fois pendant 3 mois. Ouvrez l’application Domino Martinique puis activez-le dans Premium.</p>`,
        text: `Votre code Premium Domino Martinique : ${code}. Il donne ${product.durationDays} jours Premium et ${product.coins} coins. Utilisable une seule fois pendant 3 mois.`,
    };
}

type DB = import('firebase-admin').firestore.Firestore;
type Ref = import('firebase-admin').firestore.DocumentReference;
const runtime = functions
    .region('europe-west1')
    .runWith({ timeoutSeconds: 120, secrets: [resendApiKey, premiumCodeSecret] });
async function send(ref: Ref) {
    const out = await ref.firestore.runTransaction(async (tx) => {
        const data = (await tx.get(ref)).data();
        if (!data || !['PENDING', 'RETRYING'].includes(data.status) || data.nextAt?.toMillis() > Date.now())
            return;
        tx.update(ref, { status: 'PROCESSING', updatedAt: new Date() });
        return data;
    });
    if (!out) return;
    const attempts = (out.attempts ?? 0) + 1;
    const update = (status: string, extra: Record<string, unknown> = {}) =>
        ref.update({ status, attempts, updatedAt: new Date(), ...extra });
    if (!out.email || !out.productId) {
        await update('INVALID');
        return;
    }
    try {
        const product = getPremiumSaleProduct(out.productId);
        const sale = await ref.firestore.doc('premium_sales/' + ref.id).get();
        if (['REFUNDED', 'DISPUTED', 'PARTIAL_REFUND', 'REVIEW'].includes(sale.get('verification'))) {
            await update('INVALID');
            return;
        }
        const code = derivePaidRechargeCode(ref.id, premiumCodeSecret.value());
        if (product.kind === 'RECHARGE') {
            const { hashPremiumCode } = await import('./premiumAccess');
            const record = await ref.firestore.doc('premium_codes/' + hashPremiumCode(code)).get();
            if (
                record.get('saleId') !== ref.id ||
                !record.get('active') ||
                record.get('redemptionCount') !== 0 ||
                record.get('expiresAt').toMillis() <= Date.now()
            ) {
                await update('INVALID');
                return;
            }
        }
        const body =
            product.kind === 'RECHARGE'
                ? buildResendRechargeEmail(out.email, code, out.productId)
                : {
                      from: SENDER.name + " <" + SENDER.email + ">",
                      to: [out.email],
                      subject: 'Votre abonnement Premium est actif',
                      text:
                          'Votre abonnement ' +
                          product.label +
                          ' est activé sur votre compte Domino. Aucun code à saisir.',
                  };
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + resendApiKey.value(), 'Idempotency-Key': 'premium-' + ref.id + '-' + (out.generation ?? 0), 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) {
            const retry = attempts < 5 && (response.status === 429 || response.status >= 500);
            await update(retry ? 'RETRYING' : 'ERROR', {
                httpStatus: response.status,
                nextAt: new Date(Date.now() + 300000 * 2 ** (attempts - 1)),
            });
            return;
        }
        const data = (await response.json()) as { id?: string };
        await update('SENT', { sentAt: new Date(), messageId: data.id ?? null });
    } catch {
        // A timeout may follow acceptance by Resend. Do not send a duplicate blindly.
        await update('ERROR', { uncertain: true });
    }
}
export const createRechargeCodeEmailSender = (_db: DB) =>
    runtime.firestore.document('premium_outbox/{saleId}').onCreate(async (snap) => send(snap.ref));
export const checkPremiumEmails = (db: DB) =>
    runtime.pubsub.schedule('every 5 minutes').onRun(async () => {
        const queue = await db
            .collection('premium_outbox')
            .where('status', 'in', ['PENDING', 'RETRYING', 'PROCESSING'])
            .get();
        for (const doc of queue.docs) {
            const data = doc.data();
            if (data.status === 'PROCESSING') {
                if (data.updatedAt.toMillis() < Date.now() - 600000)
                    await doc.ref.update({ status: 'ERROR', uncertain: true }, { lastUpdateTime: doc.updateTime });
            } else await send(doc.ref);
        }
    });
