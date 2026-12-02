import { act, renderHook } from '@testing-library/react-native';
import { usePremiumClock } from '../usePremiumClock';

it('met à jour l’heure à l’expiration puis la date à minuit', () => {
    jest.useFakeTimers();
    const today = new Date(2026, 11, 2, 23, 59, 50).getTime();
    const expiresAt = today + 5000;
    jest.setSystemTime(today);
    try {
        const { result, unmount } = renderHook(() => usePremiumClock(expiresAt));
        expect(result.current.day).toBe('2026-12-2');
        act(() => jest.advanceTimersByTime(5000));
        expect(result.current.now).toBe(expiresAt);
        act(() => jest.advanceTimersByTime(5000));
        expect(result.current.day).toBe('2026-12-3');
        unmount();
    } finally {
        jest.useRealTimers();
    }
});
