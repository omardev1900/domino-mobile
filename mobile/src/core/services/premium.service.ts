import AsyncStorage from '@react-native-async-storage/async-storage';
import { doc, getDoc, getDocFromServer } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { authService } from './auth.service';
import { db, gameFunctions, readFirestoreWithTimeout } from './firebase';
import { LogService } from './LogService';
import { perfEnd, perfError, perfStart } from './perf';

export interface PremiumEntitlement {
    expiresAt: Date;
    source: 'TRIAL' | 'ADMIN_GRANT' | 'PROMO_CODE' | 'PURCHASE_CODE' | 'SUBSCRIPTION';
    trialUsedAt?: Date;
}

export interface CreatedPremiumCodes {
    codes: string[];
    durationDays: number;
}

interface PremiumEntitlementDocument {
    expiresAt?: { toDate: () => Date };
    source?: PremiumEntitlement['source'];
    trialUsedAt?: { toDate: () => Date };
}

interface PremiumActivationResult {
    expiresAt: number;
    bonusCoins?: number;
}

const toPremiumEntitlement = (data: PremiumEntitlementDocument | undefined): PremiumEntitlement | null => {
    if (!data?.expiresAt || !data.source) return null;
    return {
        expiresAt: data.expiresAt.toDate(),
        source: data.source,
        ...(data.trialUsedAt ? { trialUsedAt: data.trialUsedAt.toDate() } : {}),
    };
};

export const isPremiumActive = (entitlement: PremiumEntitlement | null, now = Date.now()): boolean =>
    Boolean(entitlement && entitlement.expiresAt.getTime() > now);

export const premiumDay = (now = new Date()): string =>
    [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-');

interface DailyEntitlement {
    day: string;
    entitlement: PremiumEntitlement | null;
}

const entitlementKey = (uid: string) => `@premium_entitlement_daily:${uid}`;

class PremiumService {
    private readonly dailyEntries = new Map<string, DailyEntitlement>();
    private readonly entitlementRequests = new Map<string, Promise<PremiumEntitlement | null>>();
    private readonly serverRequests = new Map<string, Promise<PremiumEntitlement | null>>();

    private async readStored(uid: string): Promise<DailyEntitlement | undefined> {
        try {
            const json = await AsyncStorage.getItem(entitlementKey(uid));
            if (!json) return undefined;
            const { day, entitlement } = JSON.parse(json);
            if (typeof day !== 'string') return undefined;
            if (entitlement === null) return { day, entitlement };
            if (!entitlement?.source || typeof entitlement.expiresAt !== 'string') return undefined;
            const expiresAt = new Date(entitlement.expiresAt);
            const trialUsedAt = entitlement.trialUsedAt ? new Date(entitlement.trialUsedAt) : undefined;
            if (!Number.isFinite(expiresAt.getTime()) || (trialUsedAt && !Number.isFinite(trialUsedAt.getTime()))) return undefined;
            return { day, entitlement: { source: entitlement.source, expiresAt, ...(trialUsedAt && { trialUsedAt }) } };
        } catch (error) {
            LogService.warn('Premium', 'Impossible de lire le statut Premium enregistré.', error);
            return undefined;
        }
    }

    private async save(uid: string, entitlement: PremiumEntitlement | null) {
        const entry = { day: premiumDay(), entitlement };
        this.dailyEntries.set(uid, entry);
        try {
            await AsyncStorage.setItem(entitlementKey(uid), JSON.stringify(entry));
        } catch (error) {
            LogService.warn('Premium', 'Impossible d’enregistrer le statut Premium.', error);
        }
    }

    async isCurrentUserAdmin(): Promise<boolean> {
        const startedAt = perfStart();
        const userId = (await authService.getCurrentUser())?.uid;
        if (!userId || userId.startsWith('guest_')) {
            perfEnd('premium.isAdmin', startedAt, { path: 'no-user' });
            return false;
        }
        try {
            const adminSnap = await getDoc(doc(db, 'admins', userId));
            const isAdmin = adminSnap.exists();
            perfEnd('premium.isAdmin', startedAt, {
                path: 'firestore',
                fromCache: adminSnap.metadata.fromCache,
                isAdmin,
            });
            return isAdmin;
        } catch (error) {
            perfError('premium.isAdmin.error', error);
            LogService.warn('Premium', 'Impossible de vérifier le rôle administrateur.', error);
            return false;
        }
    }

    async getEntitlement(uid?: string): Promise<PremiumEntitlement | null> {
        try {
            return await this.getEntitlementForScreen(uid);
        } catch (error) {
            LogService.warn('Premium', 'Impossible de lire le statut Premium.', error);
            return null;
        }
    }

    private readConfirmed(uid: string): Promise<PremiumEntitlement | null> {
        const existing = this.serverRequests.get(uid);
        if (existing) return existing;
        const beforeRead = this.dailyEntries.get(uid);
        const request = readFirestoreWithTimeout('premium.entitlement.screen', async () => {
            const snapshot = await getDocFromServer(doc(db, 'premium_entitlements', uid));
            return snapshot.exists() ? toPremiumEntitlement(snapshot.data() as PremiumEntitlementDocument) : null;
        }).then(async entitlement => {
            const current = this.dailyEntries.get(uid);
            // A callable may have confirmed activation while this read was in flight.
            if (current && current !== beforeRead) return current.entitlement;
            await this.save(uid, entitlement);
            const saved = this.dailyEntries.get(uid);
            return saved ? saved.entitlement : entitlement;
        });
        this.serverRequests.set(uid, request);
        const cleanup = () => { this.serverRequests.delete(uid); };
        void request.then(cleanup, cleanup);
        return request;
    }

    async getEntitlementForScreen(uid?: string, { force = false } = {}): Promise<PremiumEntitlement | null> {
        const userId = uid ?? (await authService.getCurrentUser())?.uid;
        if (!userId || userId.startsWith('guest_')) throw new Error('Session indisponible.');
        if (force) return this.readConfirmed(userId);
        const reading = this.serverRequests.get(userId) ?? this.entitlementRequests.get(userId);
        if (reading) return reading;
        const entry = this.dailyEntries.get(userId);
        if (entry?.day === premiumDay()) return entry.entitlement;

        const request = (async () => {
            const stored = entry ?? await this.readStored(userId);
            const current = this.dailyEntries.get(userId) ?? stored;
            if (current?.day === premiumDay()) {
                this.dailyEntries.set(userId, current);
                return current.entitlement;
            }
            return this.readConfirmed(userId);
        })();
        this.entitlementRequests.set(userId, request);
        const cleanup = () => { this.entitlementRequests.delete(userId); };
        void request.then(cleanup, cleanup);
        return request;
    }

    async hasActiveAccess(uid?: string): Promise<boolean> {
        const startedAt = perfStart();
        const active = isPremiumActive(await this.getEntitlement(uid));
        perfEnd('premium.hasActiveAccess', startedAt, { active });
        return active;
    }

    async activateTrial(): Promise<PremiumActivationResult & { entitlement: PremiumEntitlement }> {
        const uid = (await authService.getCurrentUser())?.uid;
        const activate = httpsCallable<undefined, PremiumActivationResult>(gameFunctions, 'activatePremiumTrial');
        const { data } = await activate();
        const entitlement: PremiumEntitlement = {
            expiresAt: new Date(data.expiresAt), source: 'TRIAL', trialUsedAt: new Date(),
        };
        if (uid) await this.save(uid, entitlement);
        return { ...data, entitlement };
    }

    async redeemCode(code: string): Promise<PremiumActivationResult & { entitlement: PremiumEntitlement }> {
        const uid = (await authService.getCurrentUser())?.uid;
        const redeem = httpsCallable<{ code: string }, PremiumActivationResult>(gameFunctions, 'redeemPremiumCode');
        const { data } = await redeem({ code });
        const previous = uid ? (this.dailyEntries.get(uid) ?? await this.readStored(uid))?.entitlement : null;
        const entitlement: PremiumEntitlement = {
            expiresAt: new Date(data.expiresAt), source: 'PROMO_CODE',
            ...(previous?.trialUsedAt && { trialUsedAt: previous.trialUsedAt }),
        };
        if (uid) await this.save(uid, entitlement);
        return { ...data, entitlement };
    }

    async createCodes(count: number, durationDays: 3 | 7 | 14 | 30, redeemBy: number): Promise<CreatedPremiumCodes> {
        const create = httpsCallable<{ count: number; durationDays: number; redeemBy: number }, CreatedPremiumCodes>(gameFunctions, 'createPremiumCodes');
        const result = await create({ count, durationDays, redeemBy });
        return result.data;
    }

    async createCustomerPortal(): Promise<string> {
        const createPortal = httpsCallable<undefined, { url: string }>(gameFunctions, 'createPremiumCustomerPortal');
        const result = await createPortal();
        return result.data.url;
    }
}

export const premiumService = new PremiumService();
