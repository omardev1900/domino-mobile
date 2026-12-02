export const RELEASE_VERSION = '2.5.8';

export const RELEASE_SECTIONS = [
    { title: 'Premium', notes: [
        'Dès l’activation de ton essai ou de ton code, les pubs automatiques sont désactivées.',
        'Le statut Premium est vérifié une fois par jour. Tu peux aussi l’actualiser depuis l’écran Premium après un achat sur le site.',
        'Le popup de réserve faible est masqué tant que ton accès Premium est actif.',
    ] },
] as const;

export const PREVIOUS_RELEASE_VERSION = '2.5.7';

export const PREVIOUS_RELEASE_SECTIONS = [
    { title: 'Multijoueur', notes: [
        'Les autres joueurs voient tes messages rapides dès le premier envoi, même à une table avec un bot.',
        'Si un message est refusé, un avis te le signale.',
    ] },
] as const;

export const RELEASE_NOTES = RELEASE_SECTIONS.flatMap(section => section.notes);
export const RELEASE_NOTES_ACKNOWLEDGMENT_KEY = '@release_notes_acknowledged_version';
export function hasAcknowledgedReleaseNotes(acknowledgedVersion: string | null): boolean {
    return acknowledgedVersion === RELEASE_VERSION;
}
