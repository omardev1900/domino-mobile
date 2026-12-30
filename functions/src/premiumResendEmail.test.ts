import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildResendRechargeEmail } from './premiumResendEmail';

describe('Resend recharge email', () => {
    it('contains the deterministic code and the purchased offer details', () => {
        const email = buildResendRechargeEmail('joueur@example.com', 'DM-ABCD-EF12-3456', 'premium_recharge_7d');
        assert.equal(email.to[0], 'joueur@example.com');
        assert.match(email.html, /DM-ABCD-EF12-3456/);
        assert.match(email.text, /7 jours Premium et 700 coins/);
    });
});
