import { AdEventType, InterstitialAd, TestIds } from 'react-native-google-mobile-ads';
import { AdMobIds, isAdMobEnabled, multiplayerTestAdsEnabled } from './AdMobAdapter';
import { LogService } from './LogService';

let interstitial: InterstitialAd | undefined;

export function createMultiplayerInterstitial() {
    if (!isAdMobEnabled && !multiplayerTestAdsEnabled) return null;
    if (!interstitial) {
        interstitial = InterstitialAd.createForAdRequest(
            multiplayerTestAdsEnabled ? TestIds.INTERSTITIAL : AdMobIds.INTERSTITIAL_FIN_PARTIE,
        );
        interstitial.addAdEventListener(AdEventType.LOADED, () => LogService.debug('MultiplayerAdCycle', 'loaded'));
        interstitial.addAdEventListener(AdEventType.ERROR, error => LogService.warn('MultiplayerAdCycle', 'SDK error', error));
    }
    const ad = interstitial;
    return {
        get loaded() { return ad.loaded; },
        load: () => {
            if (ad.loaded) return;
            try {
                LogService.debug('MultiplayerAdCycle', 'requested');
                ad.load();
            } catch (error) {
                LogService.warn('MultiplayerAdCycle', 'Preload failed.', error);
            }
        },
        show: () => ad.show(),
        subscribe(events: { opened: () => void; closed: () => void; error: (error: unknown) => void }) {
            const subscriptions = [
                ad.addAdEventListener(AdEventType.OPENED, events.opened),
                ad.addAdEventListener(AdEventType.CLOSED, events.closed),
                ad.addAdEventListener(AdEventType.ERROR, events.error),
            ];
            return () => subscriptions.forEach(unsubscribe => unsubscribe());
        },
    };
}
