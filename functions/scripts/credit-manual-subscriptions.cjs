// Preview by default. Pass the printed plan hash to apply the four reviewed credits.
const {execFileSync}=require('node:child_process')
const {Firestore,FieldValue}=require('@google-cloud/firestore')
const {OAuth2Client}=require('google-auth-library')
const auth=require(execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim()+'/firebase-tools/lib/auth')
async function run(){
 const project='domino-martinique-v1'
 const account=auth.getGlobalDefaultAccount()
 const token=await auth.getAccessToken(account.tokens.refresh_token,['https://www.googleapis.com/auth/cloud-platform'])
 const client=new OAuth2Client();client.setCredentials({access_token:token.access_token})
 const db=new Firestore({projectId:project,authClient:client,preferRest:true})
 const ids=['og4Yb5','WfdroH','KlPwQx','Y0POHI']
 const all=await db.collection('premium_sales').get()
 const plan=[]
 for(const suffix of ids){
  const matches=all.docs.filter(d=>d.id.endsWith(suffix))
  if(matches.length!==1)throw Error('Vente ambiguë')
  const d=matches[0],s=d.data(),end=s.currentPeriodEnd?.toMillis()
  if(!s.stripeCheckoutSessionId?.startsWith('cs_live_')||s.verification!=='SUBSCRIPTION_ACTIVE'||s.refundCents||!end||end<Date.now()||!s.stripeSubscriptionId||!s.accountUid||![2000,30000].includes(s.coins))throw Error('Vente à vérifier')
  const key=s.stripeSubscriptionId+'_'+end
  const period=await db.doc('premium_subscription_periods/'+key).get()
  const entry=await db.doc('coin_wallets/'+s.accountUid+'/entries/premium_period_'+key).get()
  const rights=await db.doc('premium_entitlements/'+s.accountUid).get()
  const user=await db.doc('users/'+s.accountUid).get()
  if(!period.exists||!period.get('linkedManual')||period.get('coins')!==0||entry.exists||!user.exists||rights.get('source')!=='ADMIN_GRANT'||rights.get('revokedAt'))throw Error('Droit ou crédit à vérifier')
  const entries=await db.collection('coin_wallets').doc(s.accountUid).collection('entries').where('subscriptionId','==',s.stripeSubscriptionId).get()
  if(entries.docs.some(e=>e.get('periodEnd')===end))throw Error('Crédit existant')
  plan.push({id:d.id,uid:s.accountUid,sub:s.stripeSubscriptionId,end,coins:s.coins,key})
 }
 const hash=require('crypto').createHash('sha256').update(JSON.stringify(plan)).digest('hex')
 console.log(plan.map(p=>[p.id.slice(-6),p.coins]),'Simulation',hash)
 if(process.argv[2]!==hash)return
 for(const p of plan){
  await db.runTransaction(async tx=>{
   const sale=db.doc('premium_sales/'+p.id),period=db.doc('premium_subscription_periods/'+p.key),entry=db.doc('coin_wallets/'+p.uid+'/entries/premium_period_'+p.key),user=db.doc('users/'+p.uid),rights=db.doc('premium_entitlements/'+p.uid)
   const [s,t,e,u,r]=await Promise.all([tx.get(sale),tx.get(period),tx.get(entry),tx.get(user),tx.get(rights)])
   if(e.exists)return
   if(s.get('verification')!=='SUBSCRIPTION_ACTIVE'||s.get('refundCents')||s.get('currentPeriodEnd').toMillis()!==p.end||s.get('coins')!==p.coins||!t.get('linkedManual')||t.get('coins')!==0||!u.exists||r.get('source')!=='ADMIN_GRANT'||r.get('revokedAt'))throw Error('Dossier modifié')
   const economy=u.get('economy')||{},balance=typeof economy.coins==='number'?economy.coins:0
   tx.create(entry,{amount:p.coins,reason:'PREMIUM_SUBSCRIPTION_CREDIT',subscriptionId:p.sub,periodEnd:p.end,saleId:p.id,createdAt:Date.now(),balanceAfter:balance+p.coins})
   tx.set(user,{economy:{...economy,coins:balance+p.coins}},{merge:true})
   tx.update(period,{coins:p.coins,coinCreditedAt:FieldValue.serverTimestamp()})
   tx.create(sale.collection('history').doc(),{actor:'support',action:'credit-manual-coins',result:String(p.coins),at:FieldValue.serverTimestamp()})
  })
  console.log('Crédité',p.id.slice(-6),p.coins)
 }
}
run().catch(e=>{console.error(e.code||e.message);process.exitCode=1})
