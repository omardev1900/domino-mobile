jest.unmock('firebase/firestore');
jest.unmock('firebase/app');
jest.unmock('firebase/auth');
jest.unmock('firebase/storage');
jest.unmock('../services/firebase');

global.XMLHttpRequest = require('xhr2');



import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, onSnapshot, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

jest.setTimeout(30000); // 30 seconds for all tests in this file

let testEnv: RulesTestEnvironment;

const playerProfile = (uid: string) => ({
    uid,
    displayName: uid,
    gamesPlayed: 0,
    gamesWon: 0,
});

beforeAll(async () => {
    const emulatorAddress = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8082';
    const emulatorUrl = new URL(`http://${emulatorAddress}`);
    testEnv = await initializeTestEnvironment({
        projectId: 'domino-martinique-v1',
        firestore: {
            host: emulatorUrl.hostname,
            port: Number(emulatorUrl.port),
            rules: fs.readFileSync(path.resolve(__dirname, '../../../../firestore.rules'), 'utf8'),
        },
    });
}, 30000);

beforeEach(async () => {
    if (testEnv) {
        await testEnv.clearFirestore();
    }
});

afterAll(async () => {
    if (testEnv) {
        await testEnv.cleanup();
    }
});

describe('Multiplayer Synchronization (Firestore Emulator)', () => {

    it('delivers the first quick chat between the two players in a coordinated room with a bot', async () => {
        const roomId = 'COORD_CHAT';
        const players = ['host', 'guest', 'bot'].map(uid => ({
            ...playerProfile(uid), status: uid === 'bot' ? 'BOT' : 'HUMAN',
        }));
        await testEnv.withSecurityRulesDisabled(async context => {
            await setDoc(doc(context.firestore(), 'rooms', roomId), {
                roomId, status: 'PLAYING', coordinatorVersion: 1, lobbyCreatorId: 'host',
                playerIds: ['host', 'guest'], players,
                gameState: { phase: 'PLAYING', players },
            });
        });
        const host = doc(testEnv.authenticatedContext('host').firestore(), 'rooms', roomId);
        const guest = doc(testEnv.authenticatedContext('guest').firestore(), 'rooms', roomId);
        const outsider = doc(testEnv.authenticatedContext('outsider').firestore(), 'rooms', roomId);
        const greeting = { content: 'Bien joué !', timestamp: Date.now(), nonce: 'first' };
        const reply = { content: '👏', timestamp: Date.now(), nonce: 'reply' };

        let unsubscribe: (() => void) | undefined;
        const received = new Promise<unknown>((resolve, reject) => {
            unsubscribe = onSnapshot(guest, snapshot => {
                const entry = snapshot.data()?.quickChats?.host;
                if (entry) resolve(entry);
            }, reject);
        });
        try {
            await assertSucceeds(updateDoc(host, { 'quickChats.host': greeting }));
            expect(await received).toEqual(greeting);
            await assertSucceeds(updateDoc(guest, { 'quickChats.guest': reply }));
            expect((await getDoc(host)).get('quickChats')).toEqual({ host: greeting, guest: reply });
            await assertFails(updateDoc(guest, { 'quickChats.host': reply }));
            await assertFails(updateDoc(outsider, { 'quickChats.outsider': reply }));
            await assertFails(updateDoc(guest, { 'quickChats.guest': { ...reply, nonce: 'combined' }, 'gameState.phase': 'MATCH_END' }));
        } finally {
            unsubscribe?.();
        }
    });

    it('Scenario 1: Creates a room, players join, state transitions to PLAYING', async () => {
        const hostContext = testEnv.authenticatedContext('user_host');
        const guestContext = testEnv.authenticatedContext('user_guest');

        const hostDb = hostContext.firestore();
        const guestDb = guestContext.firestore();

        // 1. Host creates a WAITING room
        await assertSucceeds(setDoc(doc(hostDb, 'rooms', 'ROOM_TEST'), {
            roomId: 'ROOM_TEST',
            status: 'WAITING',
            hostId: 'user_host',
            playerIds: ['user_host'],
            players: [playerProfile('user_host')],
            gameState: null
        }));

        // 2. Guest joins the room
        await assertSucceeds(updateDoc(doc(guestDb, 'rooms', 'ROOM_TEST'), {
            playerIds: ['user_host', 'user_guest'],
            players: [playerProfile('user_host'), playerProfile('user_guest')],
        }));

        // 3. Host starts the game (Transitions to PLAYING and sets gameState)
        const initialGameState = {
            phase: 'PLAYING',
            turnId: 1,
            mancheNumber: 1,
            roundNumber: 1,
            players: []
        };

        await assertSucceeds(updateDoc(doc(hostDb, 'rooms', 'ROOM_TEST'), {
            status: 'PLAYING',
            gameState: initialGameState
        }));

        let data: Record<string, unknown> | undefined;
        await testEnv.withSecurityRulesDisabled(async context => {
            const snap = await getDoc(doc(context.firestore(), 'rooms', 'ROOM_TEST'));
            data = snap.data();
        });
        expect(data?.status).toBe('PLAYING');
        expect((data?.gameState as { phase?: string } | undefined)?.phase).toBe('PLAYING');
    });

    it('Scenario 2: State changes sync properly via onSnapshot', async () => {
        const hostContext = testEnv.authenticatedContext('user_host');
        const guestContext = testEnv.authenticatedContext('user_guest');

        const hostDb = hostContext.firestore();
        const guestDb = guestContext.firestore();

        // Initialize a playing room
        await setDoc(doc(hostDb, 'rooms', 'ROOM_SYNC'), {
            roomId: 'ROOM_SYNC',
            status: 'PLAYING',
            hostId: 'user_host',
            playerIds: ['user_host', 'user_guest'],
            players: [playerProfile('user_host'), playerProfile('user_guest')],
            gameState: {
                phase: 'PLAYING',
                turnId: 1
            }
        });

        // Set up listener for guest
        let snapshotData: any = null;
        const unsubscribe = onSnapshot(doc(guestDb, 'rooms', 'ROOM_SYNC'), (snap) => {
            snapshotData = snap.data();
        });

        // Wait for the initial snapshot
        let attempts = 0;
        while (!snapshotData && attempts < 100) {
            await new Promise(resolve => setTimeout(resolve, 100));
            attempts++;
        }
        expect(snapshotData?.gameState?.turnId).toBe(1);

        // Host plays a turn
        await updateDoc(doc(hostDb, 'rooms', 'ROOM_SYNC'), {
            'gameState.turnId': 2,
            'gameState.lastActionTimestamp': Date.now()
        });

        // Wait for snapshot sync
        attempts = 0;
        while (snapshotData?.gameState?.turnId !== 2 && attempts < 100) {
            await new Promise(resolve => setTimeout(resolve, 100));
            attempts++;
        }
        expect(snapshotData?.gameState?.turnId).toBe(2);

        unsubscribe();
    });

    it('Scenario 3: coordinated rooms accept only a member own heartbeat lease', async () => {
        const memberDb = testEnv.authenticatedContext('user_guest').firestore();
        const roomRef = doc(memberDb, 'rooms', 'ROOM_COORDINATED');
        const gameState = {
            phase: 'PLAYING',
            turnId: 1,
            currentPlayerId: 'user_host',
            players: [
                { id: 'user_host', status: 'HUMAN', hand: [] },
                { id: 'user_guest', status: 'HUMAN', hand: [] },
            ],
        };

        await testEnv.withSecurityRulesDisabled(async context => {
            await setDoc(doc(context.firestore(), 'rooms', 'ROOM_COORDINATED'), {
                roomId: 'ROOM_COORDINATED',
                status: 'PLAYING',
                coordinatorVersion: 1,
                createdBy: 'user_host',
                playerIds: ['user_host', 'user_guest'],
                players: [playerProfile('user_host'), playerProfile('user_guest')],
                gameState,
            });
        });

        await assertFails(updateDoc(roomRef, {
            gameState: { ...gameState, turnId: 2, currentPlayerId: 'user_guest' },
        }));
        await assertFails(updateDoc(roomRef, { 'gameState.turnId': 2 }));
        await assertFails(updateDoc(roomRef, {
            'gameState.players': [
                { ...gameState.players[0], status: 'SURRENDERED' },
                gameState.players[1],
            ],
        }));
        await assertFails(updateDoc(roomRef, {
            'gameState.players': [
                gameState.players[0],
                { ...gameState.players[1], status: 'DISCONNECTED' },
            ],
        }));
        await assertFails(updateDoc(roomRef, {
            'gameState.players': [
                { ...gameState.players[0], status: 'DISCONNECTED' },
                gameState.players[1],
            ],
        }));
        await assertFails(updateDoc(roomRef, { 'heartbeats.user_host': serverTimestamp() }));
        await assertSucceeds(updateDoc(roomRef, { 'heartbeats.user_guest': serverTimestamp() }));
        const presenceSnapshot = await getDoc(roomRef);
        expect(presenceSnapshot.data()?.heartbeats?.user_guest.toMillis()).toEqual(expect.any(Number));
    });

    it('Scenario 3b: coordinated waiting rooms accept an atomic player join', async () => {
        const guestDb = testEnv.authenticatedContext('user_guest').firestore();

        await testEnv.withSecurityRulesDisabled(async context => {
            await setDoc(doc(context.firestore(), 'rooms', 'ROOM_COORDINATED_WAITING'), {
                roomId: 'ROOM_COORDINATED_WAITING',
                status: 'WAITING',
                coordinatorVersion: 1,
                createdBy: 'user_host',
                playerIds: ['user_host'],
                players: [playerProfile('user_host')],
                gameState: null,
            });
        });

        await assertSucceeds(updateDoc(doc(guestDb, 'rooms', 'ROOM_COORDINATED_WAITING'), {
            playerIds: ['user_host', 'user_guest'],
            players: [playerProfile('user_host'), playerProfile('user_guest')],
            lastActivity: Date.now(),
        }));
    });

    it('protects the creator and the seats of a managed lobby from direct client writes', async () => {
        const host = 'user_host';
        const guest = 'user_guest';
        const hostDb = testEnv.authenticatedContext(host).firestore();
        const guestDb = testEnv.authenticatedContext(guest).firestore();
        const roomRef = doc(hostDb, 'rooms', 'PROTECTED_LOBBY');
        const guestRef = doc(guestDb, 'rooms', roomRef.id);
        const room = {
            roomId: roomRef.id, createdBy: host, lobbyCreatorId: host, status: 'WAITING', gameState: null,
            players: [playerProfile(host)], playerIds: [host],
        };
        await assertFails(setDoc(guestRef, room));
        await assertSucceeds(setDoc(roomRef, room));
        await assertFails(updateDoc(guestRef, {
            playerIds: [host, guest],
            players: [{ ...playerProfile(host), isHost: false }, { ...playerProfile(guest), isHost: true }],
            lastActivity: Date.now(),
        }));
        await assertSucceeds(updateDoc(guestRef, {
            playerIds: [host, guest], players: [playerProfile(host), playerProfile(guest)], lastActivity: Date.now(),
        }));
        await assertSucceeds(updateDoc(guestRef, { [`heartbeats.${guest}`]: serverTimestamp() }));
        await assertFails(updateDoc(roomRef, { lobbyCreatorId: guest }));
        await assertFails(updateDoc(roomRef, { playerIds: [host], players: [playerProfile(host)] }));
    });

    it('publishes joining and the first server heartbeat together', async () => {
        const host = 'user_host';
        const guest = 'user_guest';
        const hostRoom = doc(testEnv.authenticatedContext(host).firestore(), 'rooms', 'LOBBY_INITIAL_PRESENCE');
        const guestRoom = doc(testEnv.authenticatedContext(guest).firestore(), 'rooms', hostRoom.id);
        const room = {
            roomId: hostRoom.id, createdBy: host, lobbyCreatorId: host, status: 'WAITING', gameState: null,
            players: [playerProfile(host)], playerIds: [host],
        };
        await assertFails(setDoc(hostRoom, { ...room, heartbeats: { [guest]: serverTimestamp() } }));
        await assertFails(setDoc(hostRoom, { ...room, heartbeats: { [host]: 1 } }));
        await assertSucceeds(setDoc(hostRoom, { ...room, heartbeats: { [host]: serverTimestamp() } }));

        const append = {
            playerIds: [host, guest], players: [playerProfile(host), playerProfile(guest)], lastActivity: Date.now(),
        };
        await assertFails(updateDoc(guestRoom, { ...append, [`heartbeats.${host}`]: serverTimestamp() }));
        await assertFails(updateDoc(guestRoom, { ...append, [`heartbeats.${guest}`]: 1 }));
        await assertSucceeds(updateDoc(guestRoom, { ...append, [`heartbeats.${guest}`]: serverTimestamp() }));
        const result = (await getDoc(hostRoom)).data();
        expect(result?.playerIds).toEqual([host, guest]);
        expect(result?.heartbeats?.[host]?.toMillis()).toBeGreaterThan(0);
        expect(result?.heartbeats?.[guest]?.toMillis()).toBeGreaterThan(0);
    });

    it('Scenario 4: the creator can still start a coordinated rematch from the lobby', async () => {
        const hostDb = testEnv.authenticatedContext('user_host').firestore();
        const guestDb = testEnv.authenticatedContext('user_guest').firestore();
        const roomRef = doc(hostDb, 'rooms', 'ROOM_REMATCH');

        await testEnv.withSecurityRulesDisabled(async context => {
            await setDoc(doc(context.firestore(), 'rooms', 'ROOM_REMATCH'), {
                roomId: 'ROOM_REMATCH',
                status: 'WAITING',
                coordinatorVersion: 1,
                createdBy: 'user_host',
                playerIds: ['user_host', 'user_guest'],
                players: [playerProfile('user_host'), playerProfile('user_guest')],
                gameState: null,
            });
        });

        await assertFails(updateDoc(doc(guestDb, 'rooms', 'ROOM_REMATCH'), {
            status: 'PLAYING',
            gameState: { phase: 'PLAYING', turnId: 1, players: [] },
        }));
        await assertSucceeds(updateDoc(roomRef, {
            status: 'PLAYING',
            gameState: { phase: 'PLAYING', turnId: 1, players: [] },
        }));
    });

    it('Scenario 5: rejects a fourth player atomically and never creates an accidental spectator', async () => {
        const fourthDb = testEnv.authenticatedContext('user_fourth').firestore();
        const fifthDb = testEnv.authenticatedContext('user_fifth').firestore();
        const roomId = 'ROOM_FULL';
        const players = ['user_host', 'user_guest', 'user_third'].map((uid, index) => ({
            uid,
            displayName: `Joueur ${index + 1}`,
            gamesPlayed: 0,
            gamesWon: 0,
        }));

        await testEnv.withSecurityRulesDisabled(async context => {
            await setDoc(doc(context.firestore(), 'rooms', roomId), {
                roomId,
                status: 'WAITING',
                createdBy: 'user_host',
                isPrivate: false,
                players,
                playerIds: players.map(player => player.uid),
                gameState: null,
            });
        });

        const tryJoin = async (clientDb: Firestore, uid: string) =>
            runTransaction(clientDb, async transaction => {
                const roomRef = doc(clientDb, 'rooms', roomId);
                const snapshot = await transaction.get(roomRef);
                const room = snapshot.data()!;
                const profile = { uid, displayName: uid, gamesPlayed: 0, gamesWon: 0 };
                transaction.update(roomRef, {
                    players: [...room.players, profile],
                    playerIds: [...room.playerIds, uid],
                    lastActivity: Date.now(),
                });
            });

        await Promise.all([
            assertFails(tryJoin(fourthDb, 'user_fourth')),
            assertFails(tryJoin(fifthDb, 'user_fifth')),
        ]);

        await testEnv.withSecurityRulesDisabled(async context => {
            const finalRoom = await getDoc(doc(context.firestore(), 'rooms', roomId));
            expect(finalRoom.data()?.players).toHaveLength(3);
            expect(finalRoom.data()?.playerIds).toEqual([
                'user_host',
                'user_guest',
                'user_third',
            ]);
            expect(finalRoom.data()?.players.some((player: { uid: string }) => player.uid === 'user_fourth')).toBe(false);
        });
    });
});
