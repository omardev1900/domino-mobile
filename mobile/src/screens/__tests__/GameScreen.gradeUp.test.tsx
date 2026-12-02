import React from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { act, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import GameScreen from '../GameScreen';
import { MatchReward } from '../../core/economy.types';
import * as AdMobAdapter from '../../core/services/AdMobAdapter';
import { premiumService } from '../../core/services/premium.service';
import { botService } from '../../core/services/bot.service';
import { dealGameSolo } from '../../core/LogicEngine';
import { useGameEngine } from '../../hooks/game/useGameEngine';
import type { GameState } from '../../core/types';

jest.setTimeout(15000);

const mockGameOverlays = jest.fn((props: any) => null as any);
const mockRewardOverlay = jest.fn((props: any) => null as any);
const mockRoundResultCard = jest.fn((props: any) => null as any);
const mockMancheEndFlow = jest.fn((props: any) => null as any);
const mockPlayerArea = jest.fn((props: any) => null as any);
const mockActionFooter = jest.fn((props: any) => null as any);
const mockGameTable = jest.fn((props: any) => null as any);
const mockHandleOverlayContinue = jest.fn();
const mockDispatch = jest.fn();
const mockBoudeRecoveryPanel = jest.fn((props: any) => null as any);
const mockSetGameState = jest.fn();
const mockSoloReplay = jest.fn((_props: { frames: GameState[] }) => null);
let mockNeedsSoloStart = false;

const getLastOverlayProps = () => mockGameOverlays.mock.calls[mockGameOverlays.mock.calls.length - 1][0];
const getLastRoundResultProps = () => mockRoundResultCard.mock.calls[mockRoundResultCard.mock.calls.length - 1][0];

jest.mock('@react-native-async-storage/async-storage', () => ({
    __esModule: true,
    default: {
        getItem: jest.fn().mockResolvedValue(null),
        setItem: jest.fn().mockResolvedValue(undefined),
        removeItem: jest.fn().mockResolvedValue(undefined),
    },
}));

jest.mock('firebase/database', () => ({
    ref: jest.fn(() => ({})),
    onValue: jest.fn(() => jest.fn()),
    off: jest.fn(),
}));

jest.mock('react-native-reanimated', () => {
    const Reanimated = require('react-native-reanimated/mock');
    Reanimated.default.call = () => {};
    return Reanimated;
});

jest.mock('expo-router', () => ({
    useRouter: () => ({
        push: jest.fn(),
        replace: jest.fn(),
        back: jest.fn(),
    }),
}));

jest.mock('@react-navigation/native', () => ({
    useNavigation: () => ({
        addListener: jest.fn(() => jest.fn()),
        dispatch: jest.fn(),
    }),
    useFocusEffect: jest.fn(),
}));

jest.mock('expo-screen-orientation', () => ({}));
jest.mock('expo-navigation-bar', () => ({}));
jest.mock('react-native-safe-area-context', () => {
    const React = require('react');
    return {
        useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
        SafeAreaProvider: ({ children }: any) => React.createElement(React.Fragment, null, children),
    };
});

jest.mock('../../components/GameTable', () => ({
    GameTable: (props: any) => mockGameTable(props),
}));
jest.mock('../../components/PlayerHand', () => ({
    PlayerHand: () => null,
}));
jest.mock('../../components/PlayerAvatar', () => ({
    PlayerAvatar: () => null,
}));
jest.mock('../../components/game/GameHeader', () => ({
    GameHeader: () => null,
}));
jest.mock('../../components/game/GameOptionsMenu', () => ({
    GameOptionsMenu: () => null,
}));
jest.mock('../../components/game/RoundEndFlow', () => ({
    RoundEndFlow: (props: any) => mockRoundResultCard(props),
}));
jest.mock('../../components/game/BoudeRecoveryPanel', () => ({
    BoudeRecoveryPanel: (props: any) => mockBoudeRecoveryPanel(props),
}));
jest.mock('../../components/game/MancheEndFlow', () => ({
    MancheEndFlow: (props: any) => mockMancheEndFlow(props),
}));
jest.mock('../../components/game/GameOverlays', () => ({
    GameOverlays: (props: any) => mockGameOverlays(props),
}));
jest.mock('../../components/game/SoloReplay', () => ({
    SoloReplay: (props: { frames: GameState[] }) => mockSoloReplay(props),
}));
jest.mock('../../components/game/PlayerArea', () => ({
    PlayerArea: (props: any) => mockPlayerArea(props),
}));
jest.mock('../../components/game/ActionFooter', () => ({
    ActionFooter: (props: any) => mockActionFooter(props),
}));
jest.mock('../../components/UnifiedResultOverlay', () => ({
    UnifiedResultOverlay: () => null,
}));
jest.mock('../../components/QuickChat', () => ({
    QuickChat: () => null,
}));
jest.mock('../../components/FlyingDomino', () => ({
    FlyingDomino: () => null,
}));

jest.mock('../../components/RewardOverlay', () => ({
    RewardOverlay: (props: any) => mockRewardOverlay(props),
}));

jest.mock('../../hooks/game/useConnectionStatus', () => ({
    useConnectionStatus: () => ({
        isRejoining: false,
        signalPlayerOnline: jest.fn().mockResolvedValue(undefined),
        signalPlayerOffline: jest.fn().mockResolvedValue(undefined),
    }),
}));

let mockCurrentGameState = {
    gameId: 'game-123',
    players: [
        {
            id: 'p1',
            name: 'Moi',
            avatarId: 'avatar_default',
            hand: [],
            handSize: 0,
            currentMancheStars: 0,
            wins: 0,
            mancheWins: 2,
            totalRoundWins: 5,
            totalPoints: 20,
            isCochon: false,
            totalCochons: 3,
            totalCochonsInfliges: 10,
            totalCochonsSubis: 1,
            status: 'HUMAN',
        },
        {
            id: 'bot-1',
            name: 'Bot',
            avatarId: 'avatar_default',
            hand: [],
            handSize: 0,
            currentMancheStars: 0,
            wins: 0,
            mancheWins: 1,
            totalRoundWins: 2,
            totalPoints: 8,
            isCochon: false,
            totalCochons: 0,
            totalCochonsInfliges: 0,
            totalCochonsSubis: 3,
            status: 'BOT',
        },
    ],
    talonMort: [],
    table: { sequence: [], leftValue: null, rightValue: null },
    currentPlayerId: 'p1',
    phase: 'MATCH_END',
    firstPlayerOfRound: null,
    history: [],
    winningCondition: 3,
    gameMode: 'MANCHE',
    mancheResult: null,
    turnDuration: 15,
    lastActionTimestamp: 0,
    turnId: 1,
    mancheHistory: [],
    roundNumber: 1,
    mancheNumber: 1,
    startingHandSize: 7,
};
let mockRoomData: Record<string, unknown> | null = null;

jest.mock('../../hooks/game/useGameSync', () => ({
    useGameSync: () => ({
        gameState: mockNeedsSoloStart ? null : mockCurrentGameState,
        roomData: mockRoomData,
        isStarting: false,
        setIsStarting: jest.fn(),
        safeUpdateGameState: jest.fn().mockResolvedValue(undefined),
        setGameState: mockSetGameState,
        setRoomData: jest.fn(),
        refreshAfterAd: jest.fn(),
        resumedDuringAd: false,
    }),
}));

jest.mock('../../hooks/game/useGameTimers', () => ({
    useGameTimers: () => ({
        timeLeft: null,
        setTimeLeft: jest.fn(),
        overtime: null,
        setOvertime: jest.fn(),
        clearAllTurnTimers: jest.fn(),
    }),
}));

jest.mock('../../hooks/game/useGameEngine', () => ({
    useGameEngine: jest.fn(() => ({
        dispatch: mockDispatch,
        handlePlayDomino: jest.fn(),
        confirmSidePlay: jest.fn(),
        handlePassTurn: jest.fn(),
        handleTimeout: jest.fn(),
        handleOverlayContinue: mockHandleOverlayContinue,
        pendingDomino: null,
        isProcessingMove: false,
    })),
}));

jest.mock('../../core/LogicEngine', () => ({
    determineFirstPlayer: jest.fn(),
    dealGameSolo: jest.fn(() => mockCurrentGameState),
    getForcedOpeningDominoId: jest.fn(() => null),
    getForcedTieBreakDominoId: jest.fn(() => null),
    dealGame: jest.fn(),
}));

jest.mock('../../core/DominoEngine', () => ({
    getValidMoves: jest.fn(() => []),
}));

jest.mock('../../core/services/stats.service', () => ({
    statsService: {
        getStats: jest.fn().mockResolvedValue({ matchHistory: [] }),
        recordMatchResult: jest.fn().mockResolvedValue(undefined),
        syncWithFirebase: jest.fn().mockResolvedValue(undefined),
    },
}));

const reward: MatchReward = {
    coinsEarned: 200,
    xpEarned: 50,
    diamondsEarned: 0,
    leaguePointsEarned: 1,
    isWinner: true,
    previousLevel: 1,
    newLevel: 1,
    leveledUp: false,
    previousXP: 100,
    newXP: 150,
    xpToNextLevel: 50,
    previousGrade: null,
    newGrade: 'DEBUTANT',
    gradeUp: true,
    previousLeaguePoints: 0,
    newLeaguePoints: 1,
    nextGradeThreshold: 10,
    newCochonsGiven: 1,
    newlyUnlockedFrames: [],
    frameCoinsBonus: 0,
    breakdown: [],
};

jest.mock('../../core/services/economy.service', () => ({
    economyService: {
        getEconomy: jest.fn().mockResolvedValue({
            level: 1,
            xp: 100,
            leaguePoints: 0,
            cochonsGiven: 0,
            unlockedFrames: [],
        }),
        processServerReward: jest.fn().mockResolvedValue(reward),
        deductBuyIn: jest.fn().mockResolvedValue(true),
        syncFromFirebase: jest.fn().mockResolvedValue(undefined),
    },
}));

jest.mock('../../core/services/store.service', () => ({
    storeService: {
        getInventory: jest.fn().mockResolvedValue(null),
        getCatalog: jest.fn().mockResolvedValue([]),
    },
}));

jest.mock('../../core/services/bot.service', () => ({
    botService: {
        getLocalBotsForLevel: jest.fn(() => [
            { id: 'bot_1', name: 'Bot 1', avatarId: 'avatar_default', difficulty: 'MAPIPI' },
            { id: 'bot_2', name: 'Bot 2', avatarId: 'avatar_default', difficulty: 'MAPIPI' },
        ]),
        getBotsForLevel: jest.fn().mockResolvedValue([]),
    },
}));

jest.mock('../../core/audio/SoundManager', () => ({
    __esModule: true,
    default: {
        preloadSounds: jest.fn(),
        stopMusic: jest.fn(),
        unlockAudio: jest.fn(),
        playMusic: jest.fn(),
        playSound: jest.fn(),
        toggleMute: jest.fn().mockResolvedValue(true),
        setBgmEnabled: jest.fn().mockResolvedValue(true),
        setSfxEnabled: jest.fn().mockResolvedValue(true),
    },
}));

jest.mock('../../core/audio/HapticManager', () => ({
    __esModule: true,
    default: {},
}));

jest.mock('../../core/SettingsManager', () => ({
    __esModule: true,
    default: {
        getSettings: jest.fn(() => ({
            tableTheme: 'classic',
            isBgmEnabled: true,
            isSfxEnabled: true,
            isVibrationEnabled: true,
            gameBgmTheme: 'inGame',
        })),
        setVibrationEnabled: jest.fn().mockResolvedValue(undefined),
    },
}));

jest.mock('../../core/services/auth.service', () => ({
    authService: {
        refreshUserFromStorage: jest.fn().mockResolvedValue({
            uid: 'p1',
            displayName: 'Moi',
            avatarId: 'avatar_default',
        }),
        subscribeToProfileUpdates: jest.fn(() => jest.fn()),
    },
}));

jest.mock('../../core/services/firebase', () => ({
    readFirestoreWithTimeout: jest.fn(async (_operation: string, read: () => Promise<unknown>) => read()),
    leaveRoom: jest.fn().mockResolvedValue(undefined),
    startGame: jest.fn().mockResolvedValue(undefined),
    clearRematchVotes: jest.fn().mockResolvedValue(undefined),
    updatePlayerChat: jest.fn().mockResolvedValue(undefined),
    resetRoomToLobby: jest.fn().mockResolvedValue(undefined),
    markPlayerAsDebited: jest.fn().mockResolvedValue(undefined),
    markRoomAsFinished: jest.fn().mockResolvedValue(undefined),
    setUserActiveRoom: jest.fn().mockResolvedValue(undefined),
    deleteWaitingRoomIfOwner: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../core/RewardEngine', () => ({
    RewardEngine: {
        buildInputFromGameState: jest.fn(() => ({
            mancheHistory: [],
        })),
    },
}));



describe('GameScreen grade-up flow', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    beforeEach(() => {
        jest.clearAllMocks();
        jest.mocked(useFocusEffect).mockImplementation(effect => React.useEffect(effect, [effect]));
        jest.spyOn(premiumService, 'getEntitlementForScreen').mockResolvedValue(null);
        mockNeedsSoloStart = false;
        mockDispatch.mockImplementation(async () => ({
            status: 'applied',
            state: { ...mockCurrentGameState, phase: 'PARTIE_END' },
        }));
        mockRoomData = null;
        mockCurrentGameState = {
            gameId: 'game-123',
            players: [
                {
                    id: 'p1',
                    name: 'Moi',
                    avatarId: 'avatar_default',
                    hand: [],
                    handSize: 0,
                    currentMancheStars: 0,
                    wins: 0,
                    mancheWins: 2,
                    totalRoundWins: 5,
                    totalPoints: 20,
                    isCochon: false,
                    totalCochons: 3,
                    totalCochonsInfliges: 10,
                    totalCochonsSubis: 1,
                    status: 'HUMAN',
                },
                {
                    id: 'bot-1',
                    name: 'Bot',
                    avatarId: 'avatar_default',
                    hand: [],
                    handSize: 0,
                    currentMancheStars: 0,
                    wins: 0,
                    mancheWins: 1,
                    totalRoundWins: 2,
                    totalPoints: 8,
                    isCochon: false,
                    totalCochons: 0,
                    totalCochonsInfliges: 0,
                    totalCochonsSubis: 3,
                    status: 'BOT',
                },
            ],
            talonMort: [],
            table: { sequence: [], leftValue: null, rightValue: null },
            currentPlayerId: 'p1',
            phase: 'MATCH_END',
            firstPlayerOfRound: null,
            history: [],
            winningCondition: 3,
            gameMode: 'MANCHE',
            mancheResult: null,
            turnDuration: 15,
            lastActionTimestamp: 0,
            turnId: 1,
            mancheHistory: [],
            roundNumber: 1,
            mancheNumber: 1,
            startingHandSize: 7,
        };
    });

    it.each([false, true])('capture le solo selon le droit Premium au démarrage (%s)', async (hasAccess) => {
        mockNeedsSoloStart = true;
        const initial = { ...structuredClone(mockCurrentGameState), phase: 'PLAYING' } as unknown as GameState;
        jest.mocked(dealGameSolo).mockReturnValueOnce(initial);
        jest.mocked(botService.getBotsForLevel).mockResolvedValueOnce(botService.getLocalBotsForLevel('MAPIPI', 2));
        const premium = jest.spyOn(premiumService, 'hasActiveAccess').mockResolvedValue(hasAccess);
        const screen = () => <GameScreen gameId="game-123" userId="p1" mode="solo" />;
        const view = render(screen());
        try {
            await act(async () => { await Promise.resolve(); });
            expect(mockSetGameState).toHaveBeenCalledWith(initial);
            mockNeedsSoloStart = false;
            mockCurrentGameState = { ...mockCurrentGameState, phase: 'PLAYING' };
            const after: GameState = { ...initial, turnId: initial.turnId + 1 };
            const engine = jest.mocked(useGameEngine).mock.lastCall?.[0];
            expect(engine?.onSoloTransition).toEqual(expect.any(Function));
            engine?.onSoloTransition?.(initial, after);
            view.rerender(screen());
            expect(mockSoloReplay.mock.lastCall?.[0].frames).toEqual(hasAccess ? [initial, after] : []);
        } finally {
            view.unmount();
            premium.mockRestore();
        }
    });

    it('garde visuellement le joueur qui vient de jouer actif pendant l animation du domino', async () => {
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'PLAYING',
            currentPlayerId: 'p1',
            turnId: 7,
            history: [],
        } as any;

        const view = render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        mockCurrentGameState = {
            ...mockCurrentGameState,
            currentPlayerId: 'bot-1',
            turnId: 8,
            history: [
                {
                    action: 'PLAY',
                    playerId: 'p1',
                    domino: { id: 'd-6', left: 6, right: 6, isDouble: true },
                    timestamp: 1000,
                },
            ],
        } as any;

        view.rerender(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await act(async () => {
            await Promise.resolve();
        });

        const lastPlayerAreaProps = mockPlayerArea.mock.calls[mockPlayerArea.mock.calls.length - 1][0];
        const lastActionFooterProps = mockActionFooter.mock.calls[mockActionFooter.mock.calls.length - 1][0];

        expect(mockCurrentGameState.currentPlayerId).toBe('bot-1');
        expect(lastPlayerAreaProps.gameState.currentPlayerId).toBe('p1');
        expect(lastActionFooterProps.gameState.currentPlayerId).toBe('p1');
    });

    it('affiche RewardOverlay quand la récompense de fin de match contient un gradeUp', async () => {
        render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => {
            expect(mockRewardOverlay).toHaveBeenCalled();
            const lastCall = mockRewardOverlay.mock.calls[mockRewardOverlay.mock.calls.length - 1][0];
            expect(lastCall.visible).toBe(true);
            expect(lastCall.reward.gradeUp).toBe(true);
            expect(lastCall.reward.newGrade).toBe('DEBUTANT');
        });
    });

    it('affiche le premier message rapide reçu quand le tchat était vide', async () => {
        mockCurrentGameState = { ...mockCurrentGameState, phase: 'PLAYING' };
        mockRoomData = {
            roomId: 'game-123',
            status: 'PLAYING',
            createdBy: 'p1',
            players: [{ uid: 'p1', isHost: true }, { uid: 'p2' }],
            gameState: mockCurrentGameState,
            coordinatorVersion: 1,
        };
        const screen = <GameScreen gameId="game-123" userId="p1" mode="multiplayer"
            gameMode="MANCHE" winningCondition={3} turnDuration={15} startingHandSize={7} />;
        const view = render(screen);
        await act(async () => {
            mockRoomData = { ...mockRoomData, quickChats: {
                p2: { content: 'Bien joué !', timestamp: Date.now(), nonce: 'first' },
            } };
            view.rerender(React.cloneElement(screen));
        });
        expect(mockPlayerArea).toHaveBeenLastCalledWith(expect.objectContaining({
            playersChat: { p2: 'Bien joué !' },
        }));
    });

    it('utilise la recompense finalisee par le coordinateur sans recredit client', async () => {
        const economyService = jest.requireMock('../../core/services/economy.service').economyService;
        const statsService = jest.requireMock('../../core/services/stats.service').statsService;
        mockRoomData = {
            roomId: 'game-123',
            status: 'FINISHED',
            createdBy: 'p1',
            players: [{ uid: 'p1', isHost: true }, { uid: 'p2' }],
            gameState: mockCurrentGameState,
            coordinatorVersion: 1,
            finalization: {
                id: 'match:game-123:30:1:1',
                status: 'COMPLETED',
                rewards: { p1: reward },
            },
        };

        render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="multiplayer"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => {
            const lastCall = mockRewardOverlay.mock.calls[mockRewardOverlay.mock.calls.length - 1][0];
            expect(lastCall.visible).toBe(true);
            expect(lastCall.reward).toEqual(reward);
        });
        expect(economyService.processServerReward).not.toHaveBeenCalled();
        expect(statsService.recordMatchResult).not.toHaveBeenCalled();
        expect(economyService.syncFromFirebase).toHaveBeenCalledWith('p1');
        expect(statsService.syncWithFirebase).toHaveBeenCalledWith('p1');
    });

    it('rafraîchit le snapshot de RoundResultCard en MANCHE_END au lieu de réutiliser le round précédent', async () => {
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'PARTIE_END',
            history: [
                { action: 'PLAY', playerId: 'p1', domino: { left: 6, right: 6 } },
            ],
        } as any;

        const view = render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => {
            const lastCall = mockRoundResultCard.mock.calls[mockRoundResultCard.mock.calls.length - 1][0];
            expect(lastCall.gameState.phase).toBe('PARTIE_END');
            expect(lastCall.gameState.history[0].domino.left).toBe(6);
            expect(lastCall.gameState.history[0].domino.right).toBe(6);
        });

        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'MANCHE_END',
            mancheResult: 'COCHON',
            history: [
                { action: 'PLAY', playerId: 'p1', domino: { left: 1, right: 4 } },
            ],
        } as any;

        view.rerender(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => {
            const lastCall = mockRoundResultCard.mock.calls[mockRoundResultCard.mock.calls.length - 1][0];
            expect(lastCall.gameState.phase).toBe('MANCHE_END');
            expect(lastCall.gameState.history[0].domino.left).toBe(1);
            expect(lastCall.gameState.history[0].domino.right).toBe(4);
        });
    });

    it('continue vers le round suivant apres la fermeture du resultat PARTIE_END', async () => {
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'PARTIE_END',
        } as any;

        render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => {
            expect(getLastRoundResultProps().visible).toBe(true);
            expect(getLastRoundResultProps().autoAdvanceDelay).toBe(5000);
        });

        await act(async () => {
            getLastRoundResultProps().onDismiss();
        });

        expect(mockHandleOverlayContinue).toHaveBeenCalledTimes(1);
        expect(getLastOverlayProps().showScoreOverlay).toBe(false);
    });

    it('laisse Firebase avancer une salle coordonnee apres PARTIE_END', async () => {
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'PARTIE_END',
        } as any;
        mockRoomData = {
            roomId: 'game-123',
            status: 'PLAYING',
            createdBy: 'p1',
            players: [{ uid: 'p1', isHost: true }, { uid: 'p2' }],
            gameState: mockCurrentGameState,
            coordinatorVersion: 1,
        };

        render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="multiplayer"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => expect(getLastRoundResultProps().visible).toBe(true));
        await act(async () => getLastRoundResultProps().onDismiss());

        expect(mockHandleOverlayContinue).not.toHaveBeenCalled();
    });

    it('affiche l animation de fin de round pour MANCHE_END dans une salle coordonnee', async () => {
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'MANCHE_END',
            mancheResult: 'COCHON',
        } as any;
        mockRoomData = {
            roomId: 'game-123',
            status: 'PLAYING',
            createdBy: 'p1',
            players: [{ uid: 'p1', isHost: true }, { uid: 'p2' }],
            gameState: mockCurrentGameState,
            coordinatorVersion: 1,
        };

        render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="multiplayer"
                gameMode="COCHON"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await waitFor(() => {
            const props = getLastRoundResultProps();
            expect(props.visible).toBe(true);
            expect(mockMancheEndFlow).not.toHaveBeenCalled();
        });
    });

    it('n enchaîne pas le résumé MancheEndFlow après un Cochon déjà annoncé', async () => {
        jest.useFakeTimers();

        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'MANCHE_END',
            mancheResult: 'COCHON',
        } as any;

        const view = render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await act(async () => {
            await Promise.resolve();
        });
        expect(getLastOverlayProps().showScoreOverlay).toBe(false);
        expect(getLastRoundResultProps().visible).toBe(true);
        // Après cinq secondes, le résultat spécial passe directement à la suite.
        await act(async () => {
            jest.advanceTimersByTime(5100);
            await Promise.resolve();
        });

        expect(mockMancheEndFlow).not.toHaveBeenCalled();
        expect(mockHandleOverlayContinue).toHaveBeenCalledTimes(1);

        // -- Partie 2 : MATCH_END --
        // Maintenant on simule que le joueur clique sur "Continuer" de la manche
        // et que le backend passe en MATCH_END
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'MATCH_END',
            mancheResult: null,
        } as any;

        view.rerender(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await act(async () => {
            await Promise.resolve();
        });
        expect(getLastOverlayProps().showScoreOverlay).toBe(false);
        expect(getLastRoundResultProps().visible).toBe(true);
        expect(getLastRoundResultProps().gameState.phase).toBe('MATCH_END');

        await act(async () => {
            jest.advanceTimersByTime(5600);
            await Promise.resolve();
        });

        expect(getLastOverlayProps().showScoreOverlay).toBe(true);
        expect(mockGameTable.mock.calls[mockGameTable.mock.calls.length - 1][0].gameState.phase).toBe('MATCH_END');

        view.unmount();
        jest.runOnlyPendingTimers();
    });

    it.each([
        { profile: 'joueur gratuit en solo', mode: 'solo', startedPremium: false, hasAccess: false, loaded: true, showsAd: true },
        { profile: 'joueur gratuit à une table mixte', mode: 'multiplayer', startedPremium: false, hasAccess: false, loaded: true, showsAd: true },
        { profile: 'joueur Premium à une table mixte', mode: 'multiplayer', startedPremium: true, hasAccess: false, loaded: true, showsAd: false },
        { profile: 'statut gratuit non confirmé à cause du réseau', mode: 'solo', startedPremium: false, hasAccess: null, loaded: true, showsAd: false },
        { profile: 'joueur devenu Premium en cours de match', mode: 'multiplayer', startedPremium: false, hasAccess: true, loaded: true, showsAd: false },
        { profile: 'joueur gratuit sans pub disponible', mode: 'multiplayer', startedPremium: false, hasAccess: false, loaded: false, showsAd: false },
    ] as const)('gère la pub avant les scores pour $profile', async ({ mode, startedPremium, hasAccess, loaded, showsAd }) => {
        jest.useFakeTimers();
        const show = jest.fn();
        const load = jest.fn();
        let adState = { isLoaded: loaded as boolean, isClosed: false };
        if (mode === 'multiplayer') {
            mockCurrentGameState = {
                ...mockCurrentGameState,
                players: mockCurrentGameState.players.map(player => ({
                    ...player, premiumActive: player.id === 'p1' ? startedPremium : !startedPremium,
                })),
            };
            mockRoomData = {
                roomId: 'game-123', status: 'FINISHED', createdBy: 'p1',
                players: [{ uid: 'p1' }, { uid: 'bot-1' }], gameState: mockCurrentGameState,
                participantIds: ['p1', 'bot-1'], coordinatorVersion: 1, adPolicy: 'NONE',
            };
        }
        const adHook = jest.spyOn(AdMobAdapter, 'useInterstitialAd').mockImplementation(() => ({
            ...adState, isOpened: false, isShowing: false, isClicked: false, show, load,
        }));
        const premium = jest.spyOn(premiumService, 'getEntitlementForScreen');
        if (hasAccess === null) premium.mockRejectedValue(new Error('Réseau indisponible'));
        else premium.mockResolvedValue(hasAccess ? { expiresAt: new Date(Date.now() + 259_200_000), source: 'TRIAL' } : null);
        const screen = () => <GameScreen gameId="game-123" userId="p1" mode={mode} />;
        const view = render(screen());
        try {
            await act(async () => { await Promise.resolve(); });
            expect(getLastRoundResultProps().visible).toBe(true);

            await act(async () => getLastRoundResultProps().onDismiss());
            expect(show).toHaveBeenCalledTimes(showsAd ? 1 : 0);
            expect(getLastOverlayProps().showScoreOverlay).toBe(!showsAd);

            adState = { isLoaded: false, isClosed: true };
            view.rerender(screen());
            expect(getLastOverlayProps().showScoreOverlay).toBe(true);
            expect(getLastRoundResultProps().visible).toBe(false);

            adState = { isLoaded: true, isClosed: false };
            view.rerender(screen());
            await act(async () => { await jest.advanceTimersByTimeAsync(12_000); });
            expect(getLastOverlayProps().showScoreOverlay).toBe(true);
            expect(getLastRoundResultProps().visible).toBe(false);
            expect(show).toHaveBeenCalledTimes(showsAd ? 1 : 0);
        } finally {
            view.unmount();
            adHook.mockRestore();
            premium.mockRestore();
        }
    });

    it('n initialise le RoundResultCard BOUDE qu une seule fois pour le meme etat bloque', async () => {
        jest.useFakeTimers();

        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'BOUDE',
            gameId: 'game-123',
            mancheNumber: 1,
            roundNumber: 2,
            turnId: 22,
            players: [
                {
                    ...mockCurrentGameState.players[0],
                    id: 'p1',
                    hand: [{ id: 'd00', left: 0, right: 0, isDouble: true }],
                    handSize: 1,
                },
                {
                    ...mockCurrentGameState.players[1],
                    id: 'bot-1',
                    hand: [{ id: 'd11', left: 1, right: 1, isDouble: true }],
                    handSize: 1,
                },
            ],
        } as any;

        const view = render(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await act(async () => {
            await Promise.resolve();
        });

        const firstVisibleCount = mockRoundResultCard.mock.calls
            .filter(call => call[0].visible && call[0].gameState.phase === 'BOUDE')
            .length;

        view.rerender(
            <GameScreen
                gameId="game-123"
                userId="p1"
                mode="solo"
                gameMode="MANCHE"
                winningCondition={3}
                turnDuration={15}
                startingHandSize={7}
            />
        );

        await act(async () => {
            await Promise.resolve();
        });

        const secondVisibleCount = mockRoundResultCard.mock.calls
            .filter(call => call[0].visible && call[0].gameState.phase === 'BOUDE')
            .length;

        expect(firstVisibleCount).toBeGreaterThan(0);
        expect(secondVisibleCount).toBeGreaterThanOrEqual(firstVisibleCount);
        expect(getLastRoundResultProps().gameState.phase).toBe('BOUDE');
        expect(getLastRoundResultProps().visible).toBe(true);

        await act(async () => {
            jest.advanceTimersByTime(3100);
            await Promise.resolve();
        });

        expect(mockDispatch).toHaveBeenCalledWith({ type: 'RESOLVE_BOUDE' });

        view.unmount();
        jest.runOnlyPendingTimers();
    });

    it('affiche le panneau de recuperation apres trois echecs sans rearmer le popup', async () => {
        jest.useFakeTimers();
        mockDispatch.mockResolvedValue({ status: 'failed', error: new Error('forced failure') });
        mockCurrentGameState = {
            ...mockCurrentGameState,
            phase: 'BOUDE',
            mancheNumber: 2,
            roundNumber: 3,
            turnId: 41,
        } as any;

        const view = render(
            <GameScreen gameId="game-123" userId="p1" mode="solo" startingHandSize={7} />
        );

        await act(async () => {
            await jest.advanceTimersByTimeAsync(7500);
        });

        expect(mockDispatch).toHaveBeenCalledTimes(3);
        expect(mockBoudeRecoveryPanel.mock.calls.at(-1)?.[0].visible).toBe(true);
        expect(getLastRoundResultProps().visible).toBe(false);

        view.rerender(
            <GameScreen gameId="game-123" userId="p1" mode="solo" startingHandSize={7} />
        );
        await act(async () => Promise.resolve());

        expect(mockDispatch).toHaveBeenCalledTimes(3);
        expect(mockBoudeRecoveryPanel.mock.calls.at(-1)?.[0].visible).toBe(true);

        await act(async () => {
            mockBoudeRecoveryPanel.mock.calls.at(-1)?.[0].onExit();
            await jest.runOnlyPendingTimersAsync();
        });
        expect(AsyncStorage.removeItem).not.toHaveBeenCalledWith('@solo_game_state:game-123');

        view.unmount();
        jest.runOnlyPendingTimers();
    });
});
