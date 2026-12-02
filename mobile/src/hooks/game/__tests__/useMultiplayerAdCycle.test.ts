import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createBaseGameState } from './testUtils';
import { AppState } from 'react-native';
import { httpsCallable } from 'firebase/functions';
import { GameRoom, RoomStatus } from '../../../core/types';
import { createMultiplayerInterstitial } from '../../../core/services/multiplayerInterstitial';
import { useMultiplayerAdCycle } from '../useMultiplayerAdCycle';

jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('../../../core/services/firebase', () => ({ gameFunctions: {} }));
jest.mock('../../../core/services/multiplayerInterstitial', () => ({ createMultiplayerInterstitial: jest.fn() }));
jest.mock('../presenceDiagnostics', () => ({ getEstimatedPresenceServerNow: () => undefined }));
jest.mock('../../../core/services/LogService', () => ({ LogService: { warn: jest.fn(), debug: jest.fn() } }));

const room: GameRoom = {
    roomId: 'ROOM01',
    createdAt: 1,
    lastActivity: 1,
    status: RoomStatus.PLAYING,
    playerIds: ['player'],
    participantIds: ['player'],
    players: [{ uid: 'player', displayName: 'Player', gamesPlayed: 0, gamesWon: 0, multiplayerAdVersion: 1 }],
    adPolicy: 'SYNCHRONIZED',
    gameState: createBaseGameState({ phase: 'DEALING' }),
    createdBy: 'player',
    isPrivate: true,
    adCycle: { kind: 'START', id: 'cycle-one', confirmedPlayerIds: [], reconnecting: false, deadline: Infinity },
};

describe('useMultiplayerAdCycle', () => {
    const refresh = jest.fn();
    let sequence = 0;
    let confirm: jest.Mock;
    let events: Parameters<NonNullable<ReturnType<typeof createMultiplayerInterstitial>>['subscribe']>[0];

    beforeEach(() => {
        room.adCycle!.id = 'cycle-' + (++sequence);
        refresh.mockClear();
        AppState.currentState = 'active';
        confirm = jest.fn().mockResolvedValue({ data: { received: true } });
        (httpsCallable as jest.Mock).mockReturnValue(confirm);
        (createMultiplayerInterstitial as jest.Mock).mockReturnValue({
            loaded: true,
            load: jest.fn(),
            show: jest.fn().mockResolvedValue(undefined),
            subscribe: (callbacks: typeof events) => {
                events = callbacks;
                return jest.fn();
            },
        });
    });

    it('confirms only after native close once the ad has opened', async () => {
        renderHook(() => useMultiplayerAdCycle(room, 'player', false, true, refresh));
        await act(async () => {
            events.opened();
            events.error(new Error('An open ad is not a completed ad'));
        });
        expect(confirm).not.toHaveBeenCalled();
        await act(async () => { events.closed(); });
        expect(confirm).toHaveBeenCalledWith({ roomId: 'ROOM01', cycleId: room.adCycle!.id });
    });

    it('confirms when the native SDK cannot open the ad', async () => {
        renderHook(() => useMultiplayerAdCycle(room, 'player', false, true, refresh));
        await act(async () => { events.error(new Error('Failed to show')); });
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('confirms without displaying an ad during reconnection', async () => {
        const ad = (createMultiplayerInterstitial as jest.Mock)();
        const reconnecting = { ...room, adCycle: { ...room.adCycle!, reconnecting: true } };
        renderHook(() => useMultiplayerAdCycle(reconnecting, 'player', false, true, refresh));
        expect(ad.show).not.toHaveBeenCalled();
        await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    });

    it('libère les résultats locaux même si un autre joueur attend encore', async () => {
        const final = {
            ...room,
            gameState: createBaseGameState({ phase: 'MATCH_END' }),
            participantIds: ['player', 'other-player'],
            adCycle: { ...room.adCycle!, kind: 'FINAL' as const },
        };
        const { result } = renderHook(() => useMultiplayerAdCycle(final, 'player', true, true, refresh));

        expect(result.current).toBe(true);
        await act(async () => { events.closed(); });
        expect(result.current).toBe(false);
        expect(final.adCycle.confirmedPlayerIds).toEqual([]);
        expect(confirm).toHaveBeenCalledWith({ roomId: 'ROOM01', cycleId: room.adCycle!.id });
    });

    it.each([
        ['compte Premium', false, 'DEALING' as const],
        ['tour déjà lancé', true, 'PLAYING' as const],
    ] as const)('passe le cycle si %s', async (_reason, free, phase) => {
        const ad = (createMultiplayerInterstitial as jest.Mock)();
        const current = { ...room, gameState: createBaseGameState({ phase }) };
        renderHook(() => useMultiplayerAdCycle(current, 'player', true, free, refresh));
        await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
        expect(ad.show).not.toHaveBeenCalled();
    });

    it('attend la fermeture après remontage sans deuxième affichage', async () => {
        const ad = (createMultiplayerInterstitial as jest.Mock)();
        const render = () => renderHook(() => useMultiplayerAdCycle(room, 'player', true, true, refresh));
        const first = render();
        act(() => events.opened());
        first.unmount();
        render();
        expect(ad.show).toHaveBeenCalledTimes(1);
        expect(confirm).not.toHaveBeenCalled();
        await act(async () => events.closed());
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('précharge au lobby et passe une occasion manquée sans la rejouer', async () => {
        const ad = (createMultiplayerInterstitial as jest.Mock)();
        ad.loaded = false;
        const waiting = { ...room, status: RoomStatus.WAITING, adCycle: null, adPolicy: null };
        const hook = renderHook(({ current }: { current: GameRoom }) =>
            useMultiplayerAdCycle(current, 'player', true, true, refresh),
            { initialProps: { current: waiting as GameRoom } });
        expect(ad.load).toHaveBeenCalled();
        hook.rerender({ current: room });
        await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
        ad.loaded = true;
        hook.rerender({ current: { ...room, adCycle: { ...room.adCycle! } } });
        expect(ad.show).not.toHaveBeenCalled();
    });
});
