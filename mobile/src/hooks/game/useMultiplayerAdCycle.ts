import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { httpsCallable } from 'firebase/functions';
import { GameRoom } from '../../core/types';
import { gameFunctions } from '../../core/services/firebase';
import { LogService } from '../../core/services/LogService';
import { getEstimatedPresenceServerNow } from './presenceDiagnostics';
import { createMultiplayerInterstitial } from '../../core/services/multiplayerInterstitial';

type Interstitial = ReturnType<typeof createMultiplayerInterstitial>;

// Native playback survives a screen remount. A second mount must await the
// same close event before either instance can acknowledge this cycle.
let lastAttempt: { key: string; finished: Promise<boolean> } | undefined;

let activePlayback: Promise<boolean> | undefined;

function attemptCycle(key: string, ad: Interstitial, skipReason?: string): Promise<boolean> {
    if (lastAttempt?.key === key) return lastAttempt.finished;
    if (activePlayback) {
        // A late close may straddle a room change. The new cycle also waits
        // until the native screen is actually dismissed.
        LogService.debug('MultiplayerAdCycle', 'skipped', { key, reason: 'already_showing' });
        lastAttempt = { key, finished: activePlayback };
        return activePlayback;
    }
    const finished = new Promise<boolean>(resolve => {
        if (skipReason || !ad?.loaded) {
            LogService.debug('MultiplayerAdCycle', 'skipped', { key, reason: skipReason ?? 'not_ready' });
            resolve(false);
            return;
        }
        let opened = false;
        const failed = (error: unknown) => {
            if (opened) return;
            unsubscribe();
            LogService.debug('MultiplayerAdCycle', 'skipped', { key, reason: 'show_failed', error });
            resolve(false);
        };
        const unsubscribe = ad.subscribe({
            opened: () => {
                opened = true;
                LogService.debug('MultiplayerAdCycle', 'shown', { key });
            },
            closed: () => {
                unsubscribe();
                resolve(true);
            },
            error: failed,
        });
        try {
            void ad.show().catch(failed);
        } catch (error) {
            failed(error);
        }
    });
    if (!skipReason && ad) {
        activePlayback = finished;
        void finished.then(() => { activePlayback = undefined; });
    }
    lastAttempt = { key, finished };
    return finished;
}

export function useMultiplayerAdCycle(room: GameRoom | null, uid: string, showAfterResult: boolean,
    freeAccount: boolean, refreshAfterAd: () => void) {
    const [foreground, setForeground] = useState(AppState.currentState === 'active');
    const [completedId, setCompletedId] = useState<string>();
    const refreshPending = useRef(false);
    const adRef = useRef<Interstitial>(null);
    const attempted = useRef<string | undefined>(undefined);
    const cycle = room?.adCycle;
    const capable = room?.players.some(profile => profile.uid === uid && profile.multiplayerAdVersion === 1);
    const shouldPreload = capable && freeAccount && (room?.status === 'WAITING' || room?.adPolicy === 'SYNCHRONIZED');
    const roomId = room?.roomId;
    const eligible = !!cycle && room?.adPolicy === 'SYNCHRONIZED'
        && room.participantIds?.includes(uid) && !cycle.confirmedPlayerIds.includes(uid);

    useEffect(() => {
        setForeground(AppState.currentState === 'active');
        const listener = AppState.addEventListener('change', state => setForeground(state === 'active'));
        return () => listener.remove();
    }, []);

    useEffect(() => {
        if (!shouldPreload) return;
        adRef.current = createMultiplayerInterstitial();
        if (!activePlayback) adRef.current?.load();
        return () => { adRef.current = null; };
    }, [shouldPreload, room?.gameState?.mancheNumber]);

    const generation = useRef(0);
    useEffect(() => {
        const epoch = generation.current;
        attempted.current = undefined;
        refreshPending.current = false;
        return () => { generation.current = epoch + 1; };
    }, [roomId, uid]);

    useEffect(() => {
        if (!cycle || !eligible || !foreground || AppState.currentState !== 'active'
            || (cycle.kind !== 'START' && !showAfterResult)
            || attempted.current === cycle.id) return;
        attempted.current = cycle.id;
        const phase = room?.gameState?.phase;
        const expectedPhase = { START: 'DEALING', INTERMISSION: 'MANCHE_END', FINAL: 'MATCH_END' }[cycle.kind];
        const skip = !freeAccount ? 'account' : phase !== expectedPhase ? 'phase'
            : cycle.reconnecting ? 'reconnecting'
            : (getEstimatedPresenceServerNow() ?? Date.now()) >= cycle.deadline ? 'expired' : undefined;
        const epoch = generation.current;
        void attemptCycle([roomId, uid, cycle.id].join('/'), adRef.current, skip).then(shown => {
            if (epoch !== generation.current) return;
            if (shown) refreshPending.current = true;
            setCompletedId(cycle.id);
            adRef.current?.load();
        });
    }, [cycle, eligible, foreground, freeAccount, room?.gameState?.phase, roomId, showAfterResult, uid]);

    useEffect(() => {
        if (foreground && AppState.currentState === 'active' && refreshPending.current) {
            refreshPending.current = false;
            refreshAfterAd();
        }
    }, [completedId, foreground, refreshAfterAd]);

    const cycleId = cycle?.id;
    useEffect(() => {
        if (!roomId || !cycleId || !eligible || !foreground || completedId !== cycleId) return;
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const confirm = httpsCallable(gameFunctions, 'confirmMultiplayerAd', { timeout: 8000 });
        const send = async () => {
            if (!active || AppState.currentState !== 'active') return;
            try {
                await confirm({ roomId, cycleId });
            } catch (error) {
                LogService.warn('MultiplayerAdCycle', 'Unable to confirm interstitial.', error);
                if (active) timer = setTimeout(() => { void send(); }, 2500);
            }
        };
        void send();
        return () => {
            active = false;
            if (timer) clearTimeout(timer);
        };
    }, [completedId, cycleId, eligible, foreground, roomId]);

    return Boolean(eligible && completedId !== cycleId);
}
