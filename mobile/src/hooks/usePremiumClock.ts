import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { premiumDay } from '../core/services/premium.service';

export function usePremiumClock(expiresAt?: number) {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const midnight = new Date(now);
        midnight.setHours(24, 0, 0, 0);
        const end = expiresAt !== undefined && expiresAt > now ? expiresAt : Infinity;
        const next = Math.min(midnight.getTime(), end);
        const timer = setTimeout(() => setNow(Date.now()), Math.max(1, next - Date.now()));
        const subscription = AppState.addEventListener('change', state => {
            if (state === 'active') setNow(Date.now());
        });
        return () => {
            clearTimeout(timer);
            subscription.remove();
        };
    }, [expiresAt, now]);
    return { now, day: premiumDay(new Date(now)) };
}
