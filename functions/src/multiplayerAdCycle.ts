import { LogService } from './core/services/LogService';
import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions';
import { z } from 'zod';
import { GameRoom, GameState, MultiplayerAdCycle } from './gameCore/types';
import { computeCoordinatorDecision } from './gameCoordinator';
import { isFreshPresenceLease } from './presenceCoordinator';
import { prepareRoomBuyIn } from './coordinatedRoomBuyIn';
import { getReplaySessionId, recordReplayTransition } from './replayCapture';

const MANCHES_BETWEEN_ADS = 3;
const AD_WINDOW_MS = 75_000;
const RECONNECT_WINDOW_MS = 45_000;

export function makeAdCycle(
    session: string,
    kind: MultiplayerAdCycle['kind'],
    state: GameState,
    now: number,
): MultiplayerAdCycle {
    return {
        id: [session, kind, state.mancheNumber].join(':'),
        kind,
        confirmedPlayerIds: [],
        deadline: now + AD_WINDOW_MS,
        reconnecting: false,
    };
}

export function needsIntermission(room: GameRoom): boolean {
    const state = room.gameState;
    return room.adPolicy === 'SYNCHRONIZED'
        && state?.phase === 'MANCHE_END' && state.mancheNumber > 0 && state.mancheNumber % MANCHES_BETWEEN_ADS === 0;
}

// A participant already absent when the break began cannot hold up the table.
function adReadiness(room: GameRoom, cycle: MultiplayerAdCycle, now: number, confirmingUid?: string) {
    const remaining = (room.gameState?.players ?? []).filter(player =>
        player.status !== 'BOT' && player.status !== 'SURRENDERED');
    const present = remaining.filter(player =>
        player.id === confirmingUid || isFreshPresenceLease(room, player.id, now));
    const presentIds = new Set(present.map(player => player.id));
    const required = remaining.filter(player => presentIds.has(player.id)
        || (!cycle.reconnecting && now < cycle.deadline
            && isFreshPresenceLease(room, player.id, cycle.deadline - AD_WINDOW_MS)));
    return {
        remaining,
        presentIds,
        ready: presentIds.size > 0 && required.every(player =>
            player.id === confirmingUid || cycle.confirmedPlayerIds.includes(player.id)),
    };
}

export function shouldRecheckAdCycle(room: GameRoom, now = Date.now()): boolean {
    const cycle = room.adCycle;
    if (!cycle || cycle.kind === 'FINAL') return false;
    const readiness = adReadiness(room, cycle, now);
    return readiness.ready || !readiness.remaining.length || now >= cycle.deadline;
}

export async function advanceAdCycle(
    db: admin.firestore.Firestore,
    roomId: string,
    cycleId: string,
    uid?: string,
    clock = Date.now,
): Promise<void> {
    const ref = db.collection('rooms').doc(roomId);
    const outcome = await db.runTransaction(async tx => {
        const room = (await tx.get(ref)).data() as GameRoom | undefined;
        if (!room || room.adPolicy !== 'SYNCHRONIZED' || !room.gameState || !room.replaySessionId) return;
        const cycle = room.adCycle;
        if (!cycle || cycle.id !== cycleId) return;
        if (cycle.kind === 'FINAL' ? room.status !== 'FINISHED' : room.status !== 'PLAYING') return;
        const now = clock();
        const { remaining, presentIds, ready } = adReadiness(room, cycle, now, uid);
        if (uid && !remaining.some(player => player.id === uid)) return;

        const expired = now >= cycle.deadline;
        const confirmed = uid && !cycle.confirmedPlayerIds.includes(uid)
            ? [...cycle.confirmedPlayerIds, uid] : cycle.confirmedPlayerIds;

        if (uid && cycle.kind !== 'FINAL' && confirmed !== cycle.confirmedPlayerIds) {
            // An authenticated acknowledgement is fresh presence even if the
            // foreground heartbeat from the same phone is still in flight.
            tx.update(ref, new admin.firestore.FieldPath('heartbeats', uid), admin.firestore.Timestamp.fromMillis(now));
        }
        if (cycle.kind === 'FINAL' && (expired || remaining.every(player => confirmed.includes(player.id)))) {
            tx.update(ref, { adCycle: null });
            return 'final_revealed';
        }
        if (cycle.kind !== 'FINAL' && ready) {
            const state = room.gameState;
            const decision = cycle.kind === 'INTERMISSION' ? computeCoordinatorDecision(state) : null;
            if (cycle.kind === 'INTERMISSION' && decision?.kind !== 'ADVANCE') return;
            const playable = decision?.kind === 'ADVANCE' ? decision.nextState : state;
            const nextState: GameState = {
                ...playable,
                players: playable.players.map(player => {
                    if (!remaining.some(seat => seat.id === player.id)) return player;
                    return { ...player, status: presentIds.has(player.id) ? 'HUMAN' : 'DISCONNECTED' };
                }),
                phase: 'PLAYING',
                lastActionTimestamp: now,
            };
            if (cycle.kind === 'INTERMISSION') {
                recordReplayTransition(db, tx, roomId, room, state, nextState);
            }
            tx.update(ref, { adCycle: null, gameState: withoutUndefined(nextState), lastActivity: now });
            return cycle.reconnecting ? 'resumed' : 'advanced';
        }
        const empty = presentIds.size === 0;
        if (cycle.kind !== 'FINAL' && (!remaining.length || (empty && expired && cycle.reconnecting))) {
            const participants = room.participantIds ?? room.gameState.players
                .filter(player => player.status !== 'BOT').map(player => player.id);
            const refund = await prepareRoomBuyIn(db, tx, roomId, room.replaySessionId, participants, room.managedBuyIn ?? 0, 'refund', now);
            if (refund.blocked) throw new Error('Unable to refund cancelled multiplayer match.');
            refund.apply();
            const replayId = getReplaySessionId(roomId, room);
            if (replayId && cycle.kind === 'INTERMISSION') {
                tx.set(db.collection('replay_sessions').doc(replayId), { status: 'CANCELLED' }, { merge: true });
            }
            tx.update(ref, {
                status: 'FINISHED',
                adCycle: null,
                adCancelled: true,
                gameState: null,
                lastActivity: now,
            });
            return 'cancelled';
        }
        if (expired) {
            // A connected player still watching must be allowed to finish, including
            // after the reconnect deadline. A late confirmation is accepted above.
            tx.update(ref, {
                adCycle: { ...cycle, confirmedPlayerIds: confirmed, reconnecting: true, deadline: now + RECONNECT_WINDOW_MS },
                lastActivity: now,
            });
            return 'reconnecting';
        }
        if (confirmed !== cycle.confirmedPlayerIds) {
            tx.update(ref, { 'adCycle.confirmedPlayerIds': confirmed });
        }
        return undefined;
    });
    if (outcome) LogService.info('MultiplayerAdCycle', 'Multiplayer ad cycle updated.', { roomId, cycleId, outcome });
}

function withoutUndefined(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(withoutUndefined);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value)
            .filter(([, child]) => child !== undefined)
            .map(([key, child]) => [key, withoutUndefined(child)]));
    }
    return value;
}

const confirmationSchema = z.object({
    roomId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
    cycleId: z.string().min(1).max(160),
}).strict();

export const createConfirmMultiplayerAd = (db: admin.firestore.Firestore) =>
    functions.region('europe-west1').https.onCall(async (raw: unknown, context) => {
        if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Connexion requise.');
        const input = confirmationSchema.safeParse(raw);
        if (!input.success) throw new functions.https.HttpsError('invalid-argument', 'Cycle publicitaire invalide.');
        await advanceAdCycle(db, input.data.roomId, input.data.cycleId, context.auth.uid);
        return { received: true };
    });

export const createExpireMultiplayerAds = (db: admin.firestore.Firestore) =>
    functions.region('europe-west1').pubsub.schedule('* * * * *').onRun(async () => {
        const expired = await db.collection('rooms').where('adCycle.deadline', '<=', Date.now()).get();
        const outcomes = await Promise.allSettled(expired.docs.map(snapshot => {
            const cycle = (snapshot.data() as GameRoom).adCycle;
            return cycle ? advanceAdCycle(db, snapshot.id, cycle.id) : undefined;
        }));
        const failure = outcomes.find(result => result.status === 'rejected');
        if (failure?.status === 'rejected') throw failure.reason;
    });
