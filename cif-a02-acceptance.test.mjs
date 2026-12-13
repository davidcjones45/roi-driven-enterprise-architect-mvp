// Place beside logistics-release.test.mjs in an isolated checkout.
// Characterization tests, not a claim that CIF-A02 classification exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import {logisticsFixture} from './logistics-release-fixture.mjs';
import {analyzeCase,validateCase,recordReview} from './logistics-release-diagnostic.mjs';
const at=t=>`2026-10-05T${t}:00-05:00`;
const event=(c,t)=>c.events.find(e=>e.event_type===t);
const row=(c,k)=>analyzeCase(c).shipments[0].rows[k];
const handoff=c=>analyzeCase(c).shipments[0].handoff;
function move(c,t,time,recorded=time){const e=event(c,t);e.occurred_at=at(time);e.recorded_at=at(recorded);}
function evidence(c,id,description){c.evidence.push({id,synthetic:true,classification:'SYNTHETIC',review_state:'NOT REVIEWED',locator:`synthetic-test/${id}`,description});}
function reversed(){const c=logisticsFixture();move(c,'RECONCILIATION_APPROVED','10:04');return c;}
function missing(){const c=logisticsFixture();c.events=c.events.filter(e=>e.event_type!=='RECONCILIATION_APPROVED');c.readiness.reconciliation_complete=null;return c;}
function unchanged(c,fn){const before=structuredClone(c);const result=fn(c);assert.deepEqual(c,before);return result;}
test('T01 baseline',()=>assert.equal(row(logisticsFixture(),'reviewToRelease').value,4));
for(const [id,description] of [['T02','Mandatory reconciliation before release; independent evidence confirms reversed order.'],['T03','Applicable synthetic procedure permits provisional release before reconciliation.'],['T08','Independent clock audit confirms reconciliation source clock is six minutes fast.'],['T09','No independent evidence resolves reversed order.']])test(`${id} reversed interval characterization`,()=>{const c=reversed();evidence(c,id,description);const r=unchanged(c,x=>row(x,'reviewToRelease'));assert.equal(r.value,null);assert.equal(r.excluded_n,1);assert.match(r.quality_flags.join(' '),/Negative interval/);assert.deepEqual(r.evidence_refs,['E-8','E-10']);});
for(const [id,description] of [['T04','Complete synthetic audit independently confirms reconciliation omitted.'],['T05','Audit coverage incomplete; reconciliation occurrence unknown.']])test(`${id} missing endpoint characterization`,()=>{const c=missing();evidence(c,id,description);const r=unchanged(c,x=>row(x,'resolution'));assert.equal(r.value,null);assert.equal(r.censored_n,1);assert.match(r.quality_flags.join(' '),/Missing endpoint/);assert.equal(analyzeCase(c).readiness.releaseAuthorized,'NOT ESTABLISHED');});
test('T06 delayed recording does not change occurrence duration',()=>{const c=logisticsFixture();event(c,'RECONCILIATION_APPROVED').recorded_at=at('10:15');assert.equal(row(c,'reviewToRelease').value,4);});
test('T07 current implementation includes post-cutoff recording',()=>{const c=logisticsFixture();event(c,'RECONCILIATION_APPROVED').recorded_at=at('14:05');assert.equal(row(c,'reviewToRelease').value,4);});
for(const [id,description] of [['T10','Independent synthetic evidence confirms verbal transfer at 09:00; electronic send at 09:06.'],['T11','Independent synthetic evidence confirms no transfer until 09:06; policy requires transfer before acknowledgement.']])test(`${id} reversed handoff characterization`,()=>{const c=logisticsFixture();move(c,'HANDOFF_ACKNOWLEDGED','09:01');evidence(c,id,description);const h=unchanged(c,handoff);assert.equal(h.acknowledged,null);assert.equal(h.escalationDue,null);});
test('T12 repeated send remains unresolved',()=>{const c=logisticsFixture();c.events.push({...event(c,'HANDOFF_SENT'),id:'EV-repeat',occurred_at:at('11:00'),recorded_at:at('11:00')});assert.equal(handoff(c).acknowledged,null);});
test('T13 input ordering does not change baseline metrics',()=>{const c=logisticsFixture();const a=analyzeCase(c);c.events.reverse();assert.deepEqual(analyzeCase(c),a);});
test('T14 confirmation boundary',()=>{const c=logisticsFixture();assert.throws(()=>recordReview(c,{kind:'evidence',reviewer:'Synthetic reviewer',rationale:'Test',confirmed:false}),/confirmation/);assert.equal(analyzeCase(c).readiness.confersAuthority,false);});
test('T15 later snapshot does not resolve historical reversal in current output',()=>{const c=reversed();c.readiness.as_of=at('10:06');c.readiness.source_at=at('10:05');const a=analyzeCase(c);assert.equal(a.readiness.eligible,'TRUE');assert.equal(a.readiness.confersAuthority,false);assert.equal(a.shipments[0].rows.reviewToRelease.value,null);});
test('T16 payment outside current vocabulary',()=>{const c=logisticsFixture();event(c,'CUSTOMER_RECEIPT').event_type='PAYMENT_MADE';assert.throws(()=>validateCase(c),/Unknown event type/);});
import {reviewTimeline} from './logistics-release-diagnostic.mjs';
const interval=(c,fs=[],key='reviewToRelease',view)=>unchanged(c,x=>reviewTimeline(x,fs,view)).shipments[0].intervals[key];
function finding(c,f,key='reviewToRelease'){
 const ref='independent-'+c.evidence.length;
 evidence(c,ref,'Synthetic independent review for '+f);
 return {caseId:c.id,revision:c.revision,shipmentId:c.shipments[0].id,metric:key,
   confirmed:true,reviewer:'Synthetic reviewer',rationale:'Independent synthetic procedure and record review',
   reviewedAt:at('12:00'),ref,finding:f,eventIds:interval(c,[],key).endpoints.map(e=>e.id)};
}
for(const f of ['verifiedDeviation','permittedSequence','verifiedClockError'])test('T02/03/08 '+f,()=>{
 const c=reversed(),r=interval(c,[finding(c,f)]);
 assert.equal(r.signedMinutes,-2);assert.equal(r.interpretation,f);
 assert.equal(r.evidence.length,1);assert.equal(row(c,'reviewToRelease').value,null);
});
test('T09 uncertainty, disagreement and evidence scope',()=>{
 const c=reversed(),a=finding(c,'verifiedDeviation'),b=finding(c,'permittedSequence');
 for(const change of [{confirmed:false},{revision:999},{eventIds:[]},{ref:'missing'},{reviewedAt:at('14:01')},{reviewer:''}]){
  assert.equal(interval(c,[{...a,...change}]).interpretation,'unresolved');
 }
 assert.equal(interval(c,[a,b]).interpretation,'conflicting');
});
test('T04/05 independent confirmation of absence',()=>{
 const c=missing();assert.equal(interval(c).interpretation,'unresolved');
 assert.equal(interval(c,[finding(c,'confirmedOmission')]).interpretation,'confirmedOmission');
});
test('T06/07 receipt time boundary and lag',()=>{
 const c=logisticsFixture(),e=event(c,'RECONCILIATION_APPROVED');
 e.recorded_at=at('14:00');assert.equal(interval(c).signedMinutes,4);
 e.recorded_at=at('14:05');assert.equal(interval(c).signedMinutes,null);
 const r=interval(c,[],'reviewToRelease','retrospective');
 assert.equal(r.signedMinutes,4);assert.equal(r.endpoints[0].recordingLagMinutes,247);
 assert.equal(reviewTimeline(c).summary.reviewToRelease.eligible_n,0);
});
test('T10/11/12 transfer channel, deviation, repeated episode',()=>{
 const c=logisticsFixture(),k='handoffSequence';move(c,'HANDOFF_ACKNOWLEDGED','09:01');
 for(const f of ['verifiedOtherChannel','verifiedDeviation']){
  const a=finding(c,f,k);assert.equal(interval(c,[a],k).interpretation,f);
 }
 c.events.push({...event(c,'HANDOFF_SENT'),id:'duplicate'});
 assert.equal(interval(c,[finding(c,'verifiedOtherChannel',k)],k).observation,'ambiguous');
 assert.equal(interval(c,[],k).signedMinutes,null);
});
test('T15 current readiness grants no historical approval',()=>{
 const c=reversed();c.readiness.as_of=at('10:06');c.readiness.source_at=at('10:05');
 assert.equal(analyzeCase(c).readiness.eligible,'TRUE');
 assert.equal(interval(c).interpretation,'unresolved');assert.equal(reviewTimeline(c).confersAuthority,false);
});
