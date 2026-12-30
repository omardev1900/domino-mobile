// Default is strictly read-only. Apply only the reviewed metadata and manual links.
const { execFileSync } = require('node:child_process');
const { Firestore } = require('@google-cloud/firestore');
const { OAuth2Client } = require('google-auth-library');
const auth = require(
    execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim() + '/firebase-tools/lib/auth',
);
const projectId = 'domino-martinique-v1';
async function run() {
    const account = auth.getGlobalDefaultAccount();
    const token = await auth.getAccessToken(account.tokens.refresh_token, [
        'https://www.googleapis.com/auth/cloud-platform',
    ]);
    const client = new OAuth2Client();
    client.setCredentials({ access_token: token.access_token });
    const db = new Firestore({ projectId, authClient: client, preferRest: true });
    for (const name of ['STRIPE_SECRET_KEY', 'PREMIUM_CODE_SECRET']) {
        process.env[name] = execFileSync('firebase', ['functions:secrets:access', name, '--project', projectId], {
            encoding: 'utf8',
        }).trim();
    }
    if (!/^[sr]k_live_\w+$/.test(process.env.STRIPE_SECRET_KEY)) throw Error('Mode invalide');
    const { syncSale } = require('../lib/premiumSync');
    if(process.argv[2]==='--one'){
        const id=process.argv[3];
        if(!/^[A-Za-z0-9]{20}$/.test(id))throw Error('ID invalide');
        const doc=await db.doc('premium_sales/'+id).get();
        const result=await syncSale(db,id,'audit','preview');
        const plan=[result,doc.get('productId'),doc.get('coins'),doc.get('paidCents'),doc.get('stripeChargeId'),doc.get('accountUid'),id];
        const hash=require('crypto').createHash('sha256').update(JSON.stringify(plan)).digest('hex');
        process.stdout.write(JSON.stringify(plan.slice(0,4))+' '+hash+'\n');
        if(result==='RECOVER'&&process.argv[4]===hash){
            const applied=await syncSale(db,id,account.user.email,'recover');
            process.stdout.write(applied+'\n');
        }
        return;
    }
    const sales = await db.collection('premium_sales').get();
    const planned = [];
    for (const doc of sales.docs) {
        if (!doc.get('stripeCheckoutSessionId')?.startsWith('cs_live_') || doc.get('syncVersion')) continue;
        const result = await syncSale(db, doc.id, 'audit', 'preview');
        planned.push([doc.id, result]);
        process.stdout.write(doc.id.slice(-6) + ' ' + result + '\n');
    }
    const hash = require('crypto').createHash('sha256').update(JSON.stringify(planned)).digest('hex');
    process.stdout.write('Simulation ' + hash + '\n');
    if (process.argv[2] !== hash) return;
    for (const [id, state] of planned) {
        if (!['EXPIRED', 'LINK_ONLY', 'REFUNDED', 'PAID', 'REVIEW'].includes(state)) continue;
        const result = await syncSale(db, id, account.user.email, state === 'LINK_ONLY' ? 'link' : 'sync');
        process.stdout.write(id.slice(-6) + ' ' + result + '\n');
    }
}
run().catch((e) => {
    process.stderr.write(
        String(e.code || e.name) +
            ' ' +
            String(e.message)
                .replace(/\S{30,}/g, '…')
                .slice(0, 100) +
            '\n',
    );
    process.exitCode = 1;
});
