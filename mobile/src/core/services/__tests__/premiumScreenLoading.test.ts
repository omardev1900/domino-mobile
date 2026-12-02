import AsyncStorage from '@react-native-async-storage/async-storage';
import { httpsCallable } from 'firebase/functions';
import { getDocFromServer } from 'firebase/firestore';
import { authService } from '../auth.service';
import { isPremiumActive, premiumDay, premiumService } from '../premium.service';

jest.mock('firebase/firestore', () => ({ doc: jest.fn(), getDocFromServer: jest.fn() }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('../auth.service', () => ({ authService: { getCurrentUser: jest.fn() } }));
jest.mock('../firebase', () => ({ db: {}, gameFunctions: {}, readFirestoreWithTimeout: (_: string, read: () => Promise<unknown>) => read() }));
jest.mock('../LogService', () => ({ LogService: { warn: jest.fn() } }));
jest.mock('../perf', () => ({ perfEnd: jest.fn(), perfError: jest.fn(), perfStart: jest.fn() }));

let account = 0;
beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
    jest.mocked(AsyncStorage.setItem).mockResolvedValue();
    jest.mocked(authService.getCurrentUser).mockResolvedValue({ uid: `player-${++account}` } as never);
});
afterEach(() => jest.useRealTimers());

const missingSnapshot = { exists: () => false } as never;

function confirmActivation(expiresAt: number, bonusCoins?: number) {
    jest.mocked(httpsCallable).mockReturnValue(Object.assign(
        jest.fn().mockResolvedValue({ data: { expiresAt, bonusCoins } }),
        { stream: jest.fn() },
    ));
}
it('lit le statut Premium confirmé', async () => {
    const expiresAt = new Date('2030-01-01');
    jest.mocked(getDocFromServer).mockResolvedValue({ exists: () => true, data: () => ({ expiresAt: { toDate: () => expiresAt }, source: 'SUBSCRIPTION' }) } as never);
    await expect(premiumService.getEntitlementForScreen()).resolves.toEqual({ expiresAt, source: 'SUBSCRIPTION' });
});
it('conserve la date d’utilisation après l’expiration de l’essai Premium', async () => {
    const trialUsedAt = new Date('2026-01-01');
    const expiresAt = new Date('2026-01-04');
    jest.mocked(getDocFromServer).mockResolvedValue({
        exists: () => true,
        data: () => ({
            expiresAt: { toDate: () => expiresAt },
            source: 'TRIAL',
            trialUsedAt: { toDate: () => trialUsedAt },
        }),
    } as never);
    await expect(premiumService.getEntitlementForScreen()).resolves.toEqual({ expiresAt, source: 'TRIAL', trialUsedAt });
});
it('ne présente pas un joueur comme gratuit si Firestore échoue', async () => {
    jest.mocked(getDocFromServer).mockRejectedValue(new Error('Réseau indisponible'));
    await expect(premiumService.getEntitlementForScreen()).rejects.toThrow('Réseau indisponible');
});

it('mutualise les lectures et conserve le statut même si le compte est gratuit', async () => {
    jest.mocked(getDocFromServer).mockResolvedValue(missingSnapshot);
    await expect(Promise.all([
        premiumService.getEntitlementForScreen(), premiumService.hasActiveAccess(), premiumService.getEntitlement(),
    ])).resolves.toEqual([null, false, null]);
    await premiumService.getEntitlementForScreen();
    expect(getDocFromServer).toHaveBeenCalledTimes(1);
});

it('restaure le statut du jour depuis le stockage et lit le lendemain', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 2, 12) });
    const expiresAt = new Date(2026, 11, 2, 15);
    jest.mocked(AsyncStorage.getItem).mockResolvedValue(JSON.stringify({
        day: premiumDay(), entitlement: { expiresAt, source: 'TRIAL' },
    }));
    jest.mocked(getDocFromServer).mockResolvedValue(missingSnapshot);

    expect(await premiumService.hasActiveAccess()).toBe(true);
    jest.setSystemTime(expiresAt);
    expect(await premiumService.hasActiveAccess()).toBe(false);
    expect(getDocFromServer).not.toHaveBeenCalled();

    jest.setSystemTime(new Date(2026, 11, 3, 8));
    await premiumService.getEntitlementForScreen();
    expect(getDocFromServer).toHaveBeenCalledTimes(1);
});

it('applique une activation confirmée et ignore une ancienne lecture encore en vol', async () => {
    jest.mocked(getDocFromServer).mockResolvedValue(missingSnapshot);
    await premiumService.getEntitlementForScreen();
    let finishRead!: (value: never) => void;
    jest.mocked(getDocFromServer).mockReturnValueOnce(new Promise(resolve => { finishRead = resolve; }));
    const previousRead = premiumService.getEntitlementForScreen(undefined, { force: true });
    await Promise.resolve();
    const expiresAt = Date.now() + 60_000;
    confirmActivation(expiresAt);
    const result = await premiumService.activateTrial();
    finishRead(missingSnapshot);
    expect(await previousRead).toEqual(result.entitlement);
    expect(isPremiumActive(await premiumService.getEntitlementForScreen())).toBe(true);
    expect(getDocFromServer).toHaveBeenCalledTimes(2);
});

it('recharge une fois après un paiement externe malgré le cache du jour', async () => {
    jest.mocked(getDocFromServer).mockResolvedValueOnce(missingSnapshot);
    await premiumService.getEntitlementForScreen();
    const expiresAt = new Date(Date.now() + 60_000);
    jest.mocked(getDocFromServer).mockResolvedValue({
        exists: () => true, data: () => ({ expiresAt: { toDate: () => expiresAt }, source: 'SUBSCRIPTION' }),
    } as never);
    const options = { force: true };
    await Promise.all([premiumService.getEntitlementForScreen(undefined, options), premiumService.getEntitlementForScreen(undefined, options)]);
    expect(await premiumService.hasActiveAccess()).toBe(true);
    expect(getDocFromServer).toHaveBeenCalledTimes(2);
});

it('conserve le statut confirmé après un code sans relire Firestore', async () => {
    jest.mocked(getDocFromServer).mockResolvedValue(missingSnapshot);
    await premiumService.getEntitlementForScreen();
    confirmActivation(Date.now() + 60_000, 100);
    const result = await premiumService.redeemCode('DM-TEST');
    expect(await premiumService.getEntitlementForScreen()).toEqual(result.entitlement);
    expect(getDocFromServer).toHaveBeenCalledTimes(1);
});
