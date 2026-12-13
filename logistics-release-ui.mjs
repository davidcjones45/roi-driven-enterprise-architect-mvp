import { createLogisticsStore,LOGISTICS_KEY } from './logistics-release-store.mjs';
import { logisticsFixture } from './logistics-release-fixture.mjs';
import { effectiveReview,reviewTimeline,recordReview,replaceCaseSource,economics,compareOutcomes } from './logistics-release-diagnostic.mjs';
import { projection,mergeArchitecture,mergeRoi,ARCHITECTURE_KEY,ALTERNATIVES } from './logistics-release-adapter.mjs';
import { createGuardedStore,isRecord } from './ux-safety-model.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const current=effectiveReview;
function download(name,content,type='application/json'){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),0);}
function reportHtml(pkg){return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Synthetic outbound release diagnostic</title><style>body{font:12pt/1.5 Arial;max-width:8in;margin:30px auto;padding:20px;color:#123}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:9pt/1.4 monospace}h2{border-bottom:1px solid #abc} @media print{body{margin:0}}</style><h1>SYNTHETIC outbound release diagnostic</h1><p>Decision support only. No client observations, live release authority or realized savings.</p><h2>Selected timing view</h2><p>${esc(pkg.timing.view)} · ${esc(pkg.timing.cutoff)}. Full source and native projection below include retrospective evidence.</p><pre>${esc(JSON.stringify(pkg.timing,null,2))}</pre><h2>Case and provenance</h2><pre>${esc(JSON.stringify(pkg.case,null,2))}</pre><h2>Retrospective analysis</h2><pre>${esc(JSON.stringify(pkg.projection.analysis,null,2))}</pre><h2>Reviewed decisions, native records and export manifest</h2><pre>${esc(JSON.stringify(pkg.projection,null,2))}</pre><footer>© 2026 David C. Jones. All rights reserved. AI at Human Scale.</footer></html>`;}
export function mountLogisticsWorkspace({getRoi,saveRoi,notify=()=>{}}){
 const root=document.querySelector('#logistics');if(!root)return;
 const store=createLogisticsStore(()=>localStorage);let selected=store.list()[0]?.id||null,preview=null,dirty=false;const pending=new Set();
 const $=s=>root.querySelector(s);const caseNow=()=>store.list().find(c=>c.id===selected);
 function status(msg,error=false){$('#log-status').textContent=msg;$('#log-status').setAttribute('role',error?'alert':'status');}
 function save(c){store.save(c);preview=null;dirty=false;pending.clear();render();return c;}
 function run(fn){try{fn();}catch(e){status(e.message,true);}}
 function reviewForm(kind,choices){return `<form data-log-review="${kind}" class="form-grid"><label>Reviewer<input name="reviewer" required></label><label>Rationale<textarea name="rationale" required></textarea></label>${choices?`<label>Disposition<select name="choice">${choices.map(([v,l])=>`<option value="${v}">${esc(l)}</option>`).join('')}</select></label>`:''}${kind==='hypothesis'?'<label>Evidence IDs (comma separated)<input name="evidenceRefs" placeholder="E-2, E-5, E-6, E-capacity"></label>':''}<label class="log-confirm"><input type="checkbox" name="confirmed"> I confirm this synthetic review for the displayed case revision.</label><button type="submit">Record ${kind} review</button></form>`;}
 function render(){
  const c=caseNow(),blocked=store.state().blocked;
  root.innerHTML=`<div class="section-heading"><div><span class="eyebrow">CDEA / SYNTHETIC LOGISTICS</span><h2>Outbound shipment readiness and release handoffs</h2><p>Reconstruct the evidence, challenge the constraint, compare interventions and review outcomes.</p></div><span class="status-pill">${c?'Revision '+c.revision:'No case'}</span></div><p class="federated-caveat"><strong>SYNTHETIC diagnostic:</strong> No real client evidence, live integrations, model calls or shipment execution. Human review here cannot grant operational authority.</p><p id="log-status" role="status">${blocked?esc(store.state().error?.message):'Review evidence before accepting a finding.'}</p><div class="card log-actions"><label>Reference case<select id="log-fixture">${['primary','delegate','dock','transfer','conflict','missing','stale','unacknowledged','reopened','parallel'].map(v=>`<option>${v}</option>`).join('')}</select></label><button data-log="load" ${blocked?'disabled':''}>Add synthetic case</button><label>Saved case<select id="log-selected"><option value="">Select</option>${store.list().map(x=>`<option value="${esc(x.id)}" ${x.id===selected?'selected':''}>${esc(x.id)} r${x.revision}</option>`).join('')}</select></label><button data-log="recovery">Export recovery</button></div><div id="log-case">${c?caseHtml(c):'<div class="card"><h3>No diagnostic cases yet</h3><p>Add the primary case to begin; dock and transfer cases challenge the initial explanation.</p></div>'}</div>`;
  $('[data-log="load"]').onclick=()=>run(()=>{if(!discard())return;const seed=logisticsFixture($('#log-fixture').value);if(store.list().some(x=>x.id===seed.id))throw Error('Case already exists. Select it; existing work is retained.');store.save(seed);selected=seed.id;preview=null;render();status('Synthetic case added. Evidence remains unreviewed.');});
  $('#log-selected').onchange=e=>{if(!discard()){e.target.value=selected||'';return;}selected=e.target.value;preview=null;render();};
  $('[data-log="recovery"]').onclick=()=>download('logistics-recovery.json',store.recovery());
  if(!c)return;
  const timeline=()=>reviewTimeline(c,[],$('#log-view').value);
  const exportCase=()=>{
   if(dirty)throw Error('Save or discard pending edits before export.');
   return {case:c,timing:timeline(),projection:projection(c)};
  };
  $('#log-view').onchange=()=>{
   $('#log-timing').innerHTML=timingHtml(timeline());
  };
  $('#log-source').oninput=()=>{dirty=true;pending.add('source');preview=null;};
  $('[data-log="source"]').onclick=()=>run(()=>{if(!discardOthers('source'))return;save(replaceCaseSource(caseNow(),JSON.parse($('#log-source').value)));status('New source revision saved. Earlier reviews retained but ineffective.');});
  root.querySelectorAll('[data-log-review]').forEach(form=>{form.oninput=()=>{dirty=true;pending.add(form.dataset.logReview);preview=null;};form.onsubmit=e=>{e.preventDefault();run(()=>{if(!discardOthers(form.dataset.logReview))return;const f=Object.fromEntries(new FormData(form));const next=recordReview(caseNow(),{kind:form.dataset.logReview,reviewer:f.reviewer,rationale:f.rationale,confirmed:f.confirmed==='on',choice:f.choice,evidenceRefs:(f.evidenceRefs||'').split(',').map(x=>x.trim()).filter(Boolean)});save(next);status('Synthetic review recorded; no operational authority created.');});};});
  $('[data-log="preview"]').onclick=()=>run(()=>{
   if(dirty)throw Error('Save or discard pending edits before projection review.');
   if(!current(c,'decisions'))throw Error('Record a decision for the current revision first.');
   const architecture=createGuardedStore({key:ARCHITECTURE_KEY,storage:()=>localStorage,empty:()=>({}),normalize:x=>{if(!isRecord(x))throw Error('Invalid architecture.');return x;}}),arch=architecture.read();
   let archNext=null,roiNext=null,archError='',roiError='';try{if(architecture.getState().blocked)throw architecture.getState().error;archNext=mergeArchitecture(arch,c);}catch(e){archError=e.message;}try{roiNext=mergeRoi(getRoi(),c);}catch(e){roiError=e.message;}
   preview={source:JSON.stringify(c),roiSource:JSON.stringify(getRoi()),architecture,archNext,roiNext};
   $('#log-projection').innerHTML=`<h3>Reviewed native workspace handoff</h3><p>Case ${esc(c.id)} r${c.revision}; graph, evidence, reliance/constraint/reassessment records. Existing identities and history are retained; ID collisions block writes.</p><p>Architecture: ${esc(archError||'Ready for additive projection')}</p><p>ROI: ${esc(roiError||'Ready for empty assessment sections')}</p><p>Stores are written separately. A partial success is reported precisely; export remains available.</p><label class="log-confirm"><input id="log-projection-confirm" type="checkbox"> I confirm this exact preview.</label><button type="button" data-log="commit">Confirm selected available handoffs</button><button type="button" data-log="cancel">Cancel preview</button>`;
   $('[data-log="cancel"]').onclick=()=>{preview=null;$('#log-projection').textContent='Preview cancelled; no writes.';};
   $('[data-log="commit"]').onclick=()=>run(()=>{
    if(!preview||!$('#log-projection-confirm').checked)throw Error('Confirm the reviewed preview first.');
    if(localStorage.getItem(LOGISTICS_KEY)!==store.state().raw)throw Error('Stored diagnostic source changed. Reload and reconcile before projection.');
    if(dirty||preview.source!==JSON.stringify(caseNow())||preview.roiSource!==JSON.stringify(getRoi()))throw Error('Reviewed source or ROI state changed. Review a fresh preview.');
    const results=[];
    if(preview.archNext){try{preview.architecture.save(preview.archNext);results.push('Architecture saved');window.dispatchEvent(new CustomEvent('roi-ea-modernization-data-changed',{detail:{key:ARCHITECTURE_KEY}}));}catch(e){results.push('Architecture failed: '+e.message);}}
    if(preview.roiNext){try{saveRoi(preview.roiNext);results.push('ROI saved');}catch(e){results.push('ROI failed: '+e.message);}}
    preview=null;$('#log-projection').textContent=results.join(' | ')||'No handoff available. Export native records for manual mapping.';status(results.join(' | ')||'No writes.');
   });
  });
  $('[data-log="export"]').onclick=()=>run(()=>download(`${c.id}-r${c.revision}.json`,JSON.stringify(exportCase(),null,2)));
  $('[data-log="report"]').onclick=()=>run(()=>download(`${c.id}-r${c.revision}.html`,reportHtml(exportCase()),'text/html'));
 }
 function timingHtml(t){
  const asOf=t.view==='asRecorded';
  const label=asOf?'As recorded at cutoff':'Retrospective';
  const notice=asOf?'Excluded from this calculation':'Included in this calculation';
  const time=v=>v==null?'UNKNOWN':esc(v)+' min';
  const content=t.shipments.map(s=>{
   const rows=Object.entries(s.metrics).map(([key,m])=>{
    const pair=s.intervals[key];
    const signed=pair?.observation==='reversed' && !m.quality_flags.includes('Out of scope.')
      ? `<br>Signed difference: ${time(pair.signedMinutes)} · reason unresolved`:'';
    return `<tr data-measure="${esc(key)}"><th scope="row">${esc(key)}</th><td>${time(m.value)}${signed}</td><td>${esc(m.evidence_refs.join(', '))}</td><td>${esc(m.quality_flags.join('; ')||'Eligible')}</td></tr>`;
   }).join('');
   const h=s.handoff, sequence=s.intervals.handoffSequence;
   const escalation=h.escalationDue===null?'UNKNOWN — reconstruct handoff episodes':h.escalationDue?'YES':'No escalation indicated';
   return `<h4>Shipment ${esc(s.shipmentId)}</h4><p>Handoff escalation due: ${escalation}. ${sequence.observation==='reversed'?'Signed send-to-acknowledgement difference: '+time(sequence.signedMinutes)+'. Cause unresolved.':''}</p>
    <div class="log-table" tabindex="0" role="region" aria-label="Timing for ${esc(s.shipmentId)}"><table><thead><tr><th>Measure</th><th>Value</th><th>Evidence</th><th>Quality</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }).join('');
  return `<p role="status"><strong>${label}</strong> · ${esc(t.cutoff)}. Events recorded later: ${t.laterRecordCount}. ${notice}.</p>${content||'<p>No shipments.</p>'}`;
 }
 function caseHtml(c){
  const p=projection(c),a=p.analysis;
  return `<div class="card"><h3>1. Scope and evidence · full source</h3><p>${esc(c.scope)}</p><p>${esc(c.id)} / revision ${c.revision} / cutoff ${esc(c.cutoff)}. ${current(c,'reviews')?'Current evidence review recorded':'Evidence not reviewed'}. Reviews attest fictional evidence only.</p><div class="log-table"><table><thead><tr><th>Event</th><th>Occurred</th><th>Recorded</th><th>Evidence / source revision</th><th>Detail</th></tr></thead><tbody>${c.events.map(e=>`<tr><td>${esc(e.event_type)}</td><td>${esc(e.occurred_at)}</td><td>${esc(e.recorded_at)}${Date.parse(e.recorded_at)>Date.parse(c.cutoff)?' · after cutoff':''}</td><td>${esc(e.evidence_ref)} / ${esc(e.source_system)} r${esc(e.source_revision)}</td><td>${esc(e.detail)}</td></tr>`).join('')}</tbody></table></div><p><strong>E-capacity:</strong> ${esc(JSON.stringify(c.context))}</p>${reviewForm('evidence')}<details><summary>Revise synthetic source (invalidates earlier reviews)</summary><label>Versioned case JSON<textarea id="log-source" rows="12">${esc(JSON.stringify(c,null,2))}</textarea></label><button data-log="source">Save new source revision</button></details></div>
  <div class="card"><h3>2. Evidence timing</h3>
  <label>Event timing view<select id="log-view" aria-describedby="log-view-help"><option value="asRecorded">As recorded at cutoff</option><option value="retrospective">Retrospective</option></select></label>
  <p id="log-view-help">Both views require occurrence by the cutoff. Retrospective includes later recordings. Switching changes only event timing and handoff calculations for the saved revision. Neither view grants release authority.</p>
  <div id="log-timing">${timingHtml(reviewTimeline(c))}</div>
  <h4>Separate snapshot and labor records</h4><p>These do not reconstruct historical readiness. Diagnostic eligibility: <strong>${esc(a.readiness.eligible)}</strong> · ${esc(a.readiness.releaseAuthorized)}. ${esc(a.readiness.flags.join('; '))}</p>
  <p>${esc(JSON.stringify(a.readiness.conditions))}</p><p>Labor minutes: ${a.laborMinutes??'UNKNOWN'}. ${esc(a.laborFlags.join('; '))}</p>
  <p>Single-shipment results are not population performance. Missing endpoints and repeated or reopened episodes remain unresolved. Queue time is not labor.</p></div>
  <div class="card"><h3>3. Challenge the constraining dependency</h3><p>Compare authorized reconciliation review, dock capacity, physical shortage and synchronization. Review packet completeness, current versions and role/dock calendars. Structural concentration alone cannot validate a constraint.</p><p>Reliance state (existing Continuity model): ${esc(p.evaluations.reliance.effectiveStatus)} / ${esc(p.evaluations.reliance.evidenceState)}.</p><p>Constraint disposition: ${esc(p.evaluations.constraint.effectiveValidationStatus)}. ${esc(p.evaluations.constraint.issues.join('; '))} Any validation applies to this synthetic case only.</p>${reviewForm('hypothesis',[['UNRESOLVED','Unresolved'],['D-03','Authorized reconciliation review'],['D-DOCK','Dock capacity']])}</div>
  <div class="card"><h3>4. Alternatives, economics and human decision</h3>${ALTERNATIVES.map(x=>`<p><strong>${esc(x.id+' '+x.name)}</strong>: ${esc(x.benefit)}. ${esc(x.feasibility)}. ${esc(x.risk)}.</p>`).join('')}<p>Cash and capacity are separate. All assumptions are synthetic; invoice evidence is absent. Full cost includes the proposed engagement fee.</p><pre>${esc(JSON.stringify(economics(c),null,2))}</pre><details><summary>Charge-verified scenario (hypothetical only)</summary><pre>${esc(JSON.stringify(economics(c,{chargesVerified:true}),null,2))}</pre></details>${reviewForm('decision',ALTERNATIVES.map(x=>[x.id,x.id+' '+x.name]).concat([['DEFERRED','Defer decision']]))}</div>
  <div class="card"><h3>5. Pilot, outcome challenge and reassessment</h3>${Object.entries(c.pilot).map(([k,v])=>`<p><strong>${esc(k)}:</strong> ${esc(v)}</p>`).join('')}<p>Shipment release remains with the operational shipping supervisor; customer quantity changes require customer-service authority. Review acknowledgement after 5 minutes, unresolved review after 15, or immediately when cutoff remaining time is below remaining work plus a 10-minute buffer. These are fictional policies. No notifications are sent.</p>${reviewForm('outcome',[['delegate','Approved delegate replay'],['dock','Dock-limited replay'],['transfer','Transferred-delay replay']])}${p.comparison?`<pre>${esc(JSON.stringify(p.comparison,null,2))}</pre>`:''}<p>Native outcome remains unresolved: no real intervention completion or measured outcome is recorded.</p></div>
  <div class="card"><h3>6. Native handoff and export</h3><p>Export includes the selected timing view, full source and review history. Native ROI and Continuity projections always use retrospective analysis. Projection requires current reviews and explicit confirmation.</p><div class="log-actions"><button data-log="preview">Review native handoff</button><button data-log="export">Export diagnostic JSON</button><button data-log="report">Download printable appendix</button></div><div id="log-projection"></div></div>`;
 }
 function discardOthers(owner){return ![...pending].some(x=>x!==owner)||window.confirm('Saving this review will discard other unsaved Logistics edits. Continue?');}
 function discard(){if(dirty&&!window.confirm('Discard unsaved Logistics edits?'))return false;dirty=false;pending.clear();return true;}
 document.addEventListener('click',event=>{const target=event.target.closest('[data-workspace-select],.nav-link,[data-cycle-view],[data-reference-view]');if(target&&document.body.dataset.workspace==='logistics'&&target.dataset.workspaceSelect!=='logistics'&&target.dataset.view!=='logistics'&&!discard()){event.preventDefault();event.stopImmediatePropagation();}},true);
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
 render();return {addSample(){run(()=>{if(!discard())return;const seed=logisticsFixture();if(store.list().some(x=>x.id===seed.id))throw Error('Primary case exists; select it.');store.save(seed);selected=seed.id;render();});},refresh:render};
}
