import {
    hasAcknowledgedReleaseNotes,
    RELEASE_NOTES,
    RELEASE_VERSION,
} from '../releaseNotes';

describe('release notes', () => {
    it('are acknowledged only for the current version', () => {
        expect(hasAcknowledgedReleaseNotes(RELEASE_VERSION)).toBe(true);
        expect(hasAcknowledgedReleaseNotes('2.5.4')).toBe(false);
        expect(hasAcknowledgedReleaseNotes(null)).toBe(false);
    });

    it('contains player-facing changes', () => {
        expect(RELEASE_VERSION).toBe('2.5.8');
        expect(RELEASE_NOTES).toEqual(expect.arrayContaining([
            expect.stringContaining('vérifié une fois par jour'),
            expect.stringContaining('popup de réserve faible'),
        ]));
    });
});
