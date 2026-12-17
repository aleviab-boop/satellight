(() => {
  'use strict';
  const STORAGE_KEY = 'fieldnote-space-pv-v01';
  const $ = (id) => document.getElementById(id);
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const num = (id, fallback = 0) => {
    const value = Number($(id)?.value);
    return Number.isFinite(value) ? value : fallback;
  };
  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (n, digits=2) => Number.isFinite(n) ? n.toLocaleString(undefined,{minimumFractionDigits:digits,maximumFractionDigits:digits}) : '—';
  const pct = (n, digits=1) => Number.isFinite(n) ? `${fmt(n,digits)}%` : '—';
  const uid = () => `run-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
  const defaultState = () => ({
    candidates:[
      {id:'cand-reduced',name:'Reduced Ga/Ge stack',compositionDescription:'Illustrative reduced-Ga/Ge architecture; exact layer recipe is unspecified.',eff:27,mass:1.8,ga:55,ge:45,retention:80,coeff:-0.05,evidence:'illustrative',source:'Illustrative demo assumptions',locked:true},
      {id:'cand-perovskite',name:'Perovskite trial architecture',compositionDescription:'Illustrative perovskite-based architecture; exact composition and layer recipe are unspecified.',eff:24,mass:1.2,ga:0,ge:0,retention:69,coeff:-0.08,evidence:'illustrative',source:'Illustrative demo assumptions',locked:true},
      {id:'cand-silicon',name:'Silicon tandem trial',compositionDescription:'Illustrative silicon tandem architecture; exact layer recipe is unspecified.',eff:25.5,mass:1.45,ga:0,ge:0,retention:82,coeff:-0.04,evidence:'illustrative',source:'Illustrative demo assumptions',locked:true}
    ],
    runs:[],
    paperRuns:[],
    aiMixtureSuggestions:[],
    baselineCompositionDescription:'III–V multijunction reference; exact layer recipe unspecified in the starter data.',
    selectedCandidate:'cand-reduced',
    mode:'manual',
    iterationCounter:0
  });
  let state;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    state = saved && Array.isArray(saved.candidates) && Array.isArray(saved.runs) ? {...defaultState(),...saved} : defaultState();
  } catch { state = defaultState(); }
  if(!Array.isArray(state.paperRuns)) state.paperRuns=[];
  if(!Array.isArray(state.aiMixtureSuggestions)) state.aiMixtureSuggestions=[];
  let latestRunId = null;
  let toastTimer;

  function persist(){
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); updateCounts(); }
    catch { showToast('Could not save locally. Export your notebook to keep a backup.'); }
  }
  function showToast(message){
    document.querySelector('.toast')?.remove();
    const t=document.createElement('div'); t.className='toast'; t.textContent=message; document.body.appendChild(t);
    clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.remove(),2600);
  }
  function renderMixtureSuggestions(){
    const list=$('mixture-suggestion-list');
    if(!list)return;
    const batches=state.aiMixtureSuggestions.slice(0,5);
    list.innerHTML=batches.map(batch=>`<article class="ai-mixture-batch"><div class="ai-mixture-batch-head"><b>AI idea batch · ${escapeHtml(new Date(batch.generatedAt).toLocaleString())}</b><span>HYPOTHESES · NOT VERIFIED</span></div><div class="ai-mixture-cards">${batch.suggestions.map((idea,index)=>`<section class="ai-mixture-card"><div class="ai-mixture-card-kicker">IDEA ${index+1} · UNVALIDATED</div><h3>${escapeHtml(idea.name)}</h3><p><b>Proposed composition:</b> ${escapeHtml(idea.composition)}</p><p><b>Ratio basis:</b> ${escapeHtml(idea.mixtureBasis)}</p><p><b>Question to test:</b> ${escapeHtml(idea.designQuestion)}</p><p><b>Why explore it:</b> ${escapeHtml(idea.whyExplore)}</p><p><b>Still unknown:</b> ${escapeHtml(idea.unknowns)}</p><details><summary>Suggested validation steps</summary><ul>${idea.validationChecks.map(step=>`<li>${escapeHtml(step)}</li>`).join('')}</ul></details></section>`).join('')}</div><p class="ai-mixture-disclaimer">${escapeHtml(batch.disclaimer||'AI-generated hypothesis only. No material performance has been measured or calculated.')}</p></article>`).join('');
  }
  async function checkMixtureApi(){
    const status=$('mixture-status');
    if(!status)return;
    try{
      const response=await fetch('/api/ai-mixtures',{headers:{accept:'application/json'}});
      const data=await response.json();
      status.classList.toggle('is-ready',Boolean(data.configured));
      status.classList.toggle('is-missing',!data.configured);
      status.textContent=data.configured?'Groq is connected. New suggestions will be saved separately from measured paper results.':'Groq key not configured on this deployment. Add GROQ_API_KEY in Vercel Environment Variables, then redeploy.';
    }catch{
      status.classList.add('is-missing');
      status.textContent='AI suggestions need the live website or local server and a server-side GROQ_API_KEY.';
    }
  }
  async function suggestMixtures(){
    const button=$('suggest-mixtures'),status=$('mixture-status');
    if(!button||button.disabled)return;
    button.disabled=true;button.textContent='Generating ideas…';
    if(status){status.classList.remove('is-ready','is-missing');status.textContent='Asking Groq for new composition hypotheses…';}
    try{
      const previousCompositions=state.aiMixtureSuggestions.flatMap(batch=>batch.suggestions.map(idea=>idea.composition)).slice(0,12);
      const response=await fetch('/api/ai-mixtures',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({goal:'Explore investigational space photovoltaic material mixtures or layer combinations that could reduce reliance on gallium or germanium while maintaining useful photovoltaic behavior. Prefer explicit formula and ratio basis; prioritize testability and state unknowns.',previousCompositions})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||`Mixture request failed (${response.status}).`);
      const batch={id:uid(),generatedAt:data.generatedAt||new Date().toISOString(),model:data.model||'Groq',suggestions:data.suggestions,disclaimer:data.disclaimer};
      state.aiMixtureSuggestions.unshift(batch);if(state.aiMixtureSuggestions.length>20)state.aiMixtureSuggestions.length=20;
      persist();renderMixtureSuggestions();
      if(status){status.classList.add('is-ready');status.textContent='Saved 3 AI-generated hypotheses. They are not validated and have no calculated power or radiation result.';}
    }catch(error){
      if(status){status.classList.add('is-missing');status.textContent=error.message||'Could not generate mixture ideas.';}
    }finally{button.disabled=false;button.textContent='Suggest mixture ideas';}
  }
  $('suggest-mixtures')?.addEventListener('click',suggestMixtures);
  function updateCounts(){
    $('nav-run-count').textContent=state.runs.length;
    $('overview-runs').innerHTML=`${state.runs.length} <small>${state.runs.length===1?'run':'runs'}</small>`;
  }
  function switchView(name){
    document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${name}`));
    document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
    $('crumb-current').textContent=name.toUpperCase().replaceAll('-',' ');
    window.scrollTo({top:0,behavior:'smooth'});
    if(name==='notebook') renderLog();
    if(name==='overview') renderOverview();
  }
  document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
  document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{
    if(b.dataset.setMode) setMode(b.dataset.setMode);
    switchView(b.dataset.go);
  }));
  document.querySelectorAll('[data-run-auto]').forEach(b=>b.addEventListener('click',()=>{
    switchView('simulator');
    runAutomaticSweep();
  }));
  document.querySelectorAll('[data-run-ai]').forEach(b=>b.addEventListener('click',()=>{
    switchView('simulator');
    runPublishedStudy();
  }));

  const baselineFields=['baseline-name','baseline-eff','baseline-temp-coeff','baseline-mass','baseline-ga','baseline-ge','baseline-retention'];
  function getBaseline(){return {
    id:'baseline',name:$('baseline-name').value.trim()||'Reference cell',compositionDescription:state.baselineCompositionDescription||'III–V multijunction reference; exact layer recipe unspecified in the starter data.',eff:num('baseline-eff'),coeff:num('baseline-temp-coeff'),mass:num('baseline-mass'),ga:num('baseline-ga'),ge:num('baseline-ge'),retention:num('baseline-retention'),evidence:'reference'
  };}
  baselineFields.forEach(id=>$(id).addEventListener('input',()=>{renderRunPreview();markComparisonOutputStale();}));
  const missionProfiles={
    leo:{distance:1,eclipse:35,note:'LEO screening preset: 1 AU sunlight and a representative 35% eclipse fraction. Actual eclipse time depends on orbit altitude, inclination, season and beta angle.',source:'https://www.nasa.gov/learning-resources/for-kids-and-students/what-is-an-orbit/',sourceLabel:'NASA orbit context'},
    geo:{distance:1,eclipse:5,note:'GEO screening preset: 1 AU sunlight and 5% eclipse duty during an eclipse-season example. GEO eclipses are seasonal; use an orbit-specific value for a mission study.',source:'https://www.nasa.gov/solar-system/eclipse-season-starts-for-nasas-sdo/',sourceLabel:'NASA eclipse-season context'},
    lunar:{distance:1,eclipse:50,note:'Lunar screening preset: 1 AU sunlight and 50% night fraction for a simple equatorial day/night cycle. Surface location, terrain and local horizon can change this substantially.',source:'https://science.nasa.gov/moon/moonlight/',sourceLabel:'NASA lunar day/night context'},
    'deep-space':{distance:1.5,eclipse:0,note:'Deep-space demo preset: 1.5 AU from the Sun and no eclipse. This is an example point, not a complete trajectory; update distance as the spacecraft travels.'}
  };
  function updateSolarInput(){
    const au=num('sun-distance-au',1);
    $('irradiance').value=au>0?(1361/(au*au)).toFixed(1):'0';
    renderRunPreview();
  }
  function markComparisonOutputStale(){
    if($('result-content').classList.contains('hidden'))return;
    $('result-content').classList.add('hidden');
    $('result-empty').classList.remove('hidden');
    $('result-title').textContent='Inputs changed — rerun comparison';
    $('result-empty').querySelector('p').innerHTML='The mission assumptions changed. Click <b>Run comparison</b> to calculate and save the updated output.';
  }
  function applyMissionProfile(){
    const profile=missionProfiles[$('mission').value];
    if(profile){$('sun-distance-au').value=profile.distance;$('eclipse-pct').value=profile.eclipse;}
    const note=$('mission-profile-note');
    if(!profile)note.innerHTML='Custom scenario: set the Sun distance and eclipse/night fraction for your specific mission. Solar input is estimated as 1361 W/m² ÷ distance². <a href="https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science" target="_blank" rel="noopener">NASA solar-irradiance reference ↗</a>';
    else note.innerHTML=`${profile.note} Solar input uses 1361 W/m² ÷ distance². ${profile.source?`<a href="${profile.source}" target="_blank" rel="noopener">${profile.sourceLabel} ↗</a> · `:''}<a href="https://earth.gsfc.nasa.gov/climate/projects/solar-irradiance/science" target="_blank" rel="noopener">NASA solar-irradiance reference ↗</a>`;
    updateSolarInput();
    markComparisonOutputStale();
  }
  $('mission').addEventListener('change',applyMissionProfile);
  $('sun-distance-au').addEventListener('input',()=>{updateSolarInput();markComparisonOutputStale();});
  $('eclipse-pct').addEventListener('input',markComparisonOutputStale);
  ['mission-years','area','temperature','target-power'].forEach(id=>$(id).addEventListener('input',()=>{renderRunPreview();markComparisonOutputStale();}));
  function getScenario(){return {
    name:(()=>{const base=$('experiment-name').value.trim()||'Material screen';const mission=$('mission').selectedOptions[0]?.textContent||$('mission').value;const missionShort=mission.split('—')[0].trim();const candidate=selectedCandidate()?.name||'candidate';const next=Math.max(0,...state.runs.map(r=>Number(r.number)||0))+1;return `${base} · ${missionShort} · ${candidate} · Run ${String(next).padStart(3,'0')}`;})(),mission:$('mission').selectedOptions[0]?.textContent||$('mission').value,missionProfile:$('mission').value,years:num('mission-years'),sunDistanceAU:num('sun-distance-au',1),eclipsePct:num('eclipse-pct'),areaCm2:num('area'),irradiance:num('irradiance'),temperature:num('temperature'),targetPower:num('target-power')
  };}
  function selectedCandidate(){return state.candidates.find(c=>c.id===state.selectedCandidate) || state.candidates[0];}
  function renderRunPreview(){
    const preview=$('sim-run-preview'); if(!preview)return;
    const candidate=selectedCandidate(), mission=$('mission')?.selectedOptions[0]?.textContent?.split('—')[0]?.trim()||'Mission';
    const reference=$('baseline-name')?.value?.trim()||'Reference cell';
    preview.textContent=`${candidate?.name||'Candidate'} vs ${reference} · ${mission} · ${num('area',200)} cm² · ${num('temperature',25)}°C`;
  }
  function getCandidateFromForm(){
    const c=selectedCandidate(); if(!c)return null;
    Object.assign(c,{eff:num('candidate-eff',c.eff),coeff:num('candidate-temp-coeff',c.coeff),mass:num('candidate-mass',c.mass),ga:num('candidate-ga',c.ga),ge:num('candidate-ge',c.ge),retention:num('candidate-retention',c.retention),evidence:$('candidate-evidence').value});
    persist(); return c;
  }
  function populateCandidateSelect(){
    const select=$('candidate-select');
    select.innerHTML=state.candidates.map(c=>`<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
    if(!state.candidates.some(c=>c.id===state.selectedCandidate)) state.selectedCandidate=state.candidates[0]?.id;
    select.value=state.selectedCandidate||'';
    loadSelectedCandidate();
  }
  function loadSelectedCandidate(){
    const c=selectedCandidate(); if(!c)return;
    $('candidate-eff').value=c.eff; $('candidate-temp-coeff').value=c.coeff; $('candidate-mass').value=c.mass;
    $('candidate-ga').value=c.ga; $('candidate-ge').value=c.ge; $('candidate-retention').value=c.retention;
    $('candidate-evidence').value=c.evidence||'illustrative';
    renderRunPreview();
  }
  $('candidate-select').addEventListener('change',()=>{getCandidateFromForm();state.selectedCandidate=$('candidate-select').value;loadSelectedCandidate();persist();renderRunPreview();markComparisonOutputStale();});
  ['candidate-eff','candidate-temp-coeff','candidate-mass','candidate-ga','candidate-ge','candidate-retention','candidate-evidence'].forEach(id=>$(id).addEventListener('input',()=>{getCandidateFromForm();renderRunPreview();markComparisonOutputStale();}));
  $('candidate-evidence').addEventListener('change',getCandidateFromForm);

  function setMode(mode){
    state.mode=mode==='rank'?'rank':'manual';
    document.querySelectorAll('.method-choice').forEach(b=>b.classList.toggle('active',b.dataset.mode===state.mode));
    $('ranking-weights').classList.toggle('visible',state.mode==='rank');
    const ranked=state.mode==='rank';
    if($('run-simulation')) $('run-simulation').innerHTML=ranked?'<span class="play-icon">↕</span> Run ranked screen':'<span class="play-icon">▶</span> Run comparison';
    if($('sim-run-main-title')) $('sim-run-main-title').textContent=ranked?'Rank the candidate library':'Compare the selected candidate';
    if($('sim-run-main-copy')) $('sim-run-main-copy').textContent=ranked?'Calculates every saved candidate and sorts the results using the weighted formula below.':'Calculates the selected candidate against the reference using the values already loaded.';
    persist();
  }
  document.querySelectorAll('.method-choice').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));
  function getWeights(){return {power:num('weight-power'),material:num('weight-material'),mass:num('weight-mass')};}
  function weightTotal(){const w=getWeights();return w.power+w.material+w.mass;}
  ['weight-power','weight-material','weight-mass'].forEach(id=>$(id).addEventListener('input',()=>{
    const total=weightTotal(); $('weight-warning').textContent=total===100?'Weights total 100%.':`Current total: ${total}%. Adjust to 100% before screening.`;
  }));

  function validateInputs(){
    const base=getBaseline(), scenario=getScenario(), candidate=selectedCandidate();
    const required=[['cell area',scenario.areaCm2],['solar input',scenario.irradiance],['baseline efficiency',base.eff],['baseline areal mass',base.mass],['candidate efficiency',candidate?.eff],['candidate areal mass',candidate?.mass]];
    const missing=required.filter(([,v])=>!Number.isFinite(v)||v<=0).map(([k])=>k);
    if(missing.length)return `Enter a value above zero for ${missing.join(', ')}.`;
    if(base.retention<0||base.retention>100||candidate.retention<0||candidate.retention>100)return 'EOL retention must be between 0 and 100%. If the value is a degradation percentage, convert it to retention first.';
    if(base.eff>80||candidate.eff>80)return 'Efficiency seems too high for this prototype. Check the unit and enter a percentage.';
    if(scenario.areaCm2<=0||scenario.irradiance<=0||scenario.sunDistanceAU<=0)return 'Cell area and Sun distance must be greater than zero.';
    if(scenario.eclipsePct<0||scenario.eclipsePct>100)return 'Eclipse/night fraction must be between 0 and 100%. Enter 100 for continuous darkness.';
    if(state.mode==='rank'&&weightTotal()!==100)return 'Ranking weights must add up to 100.';
    return '';
  }
  function calcDesign(design,scenario){
    const areaM2=scenario.areaCm2/10000;
    const tempFactor=1+(design.coeff/100)*(scenario.temperature-25);
    const effAtTemp=clamp((design.eff/100)*tempFactor,0,1);
    const bolW=scenario.irradiance*areaM2*effAtTemp;
    const retention=clamp(design.retention/100,0,1);
    const eolW=bolW*retention;
    const averageEolW=eolW*(1-clamp((scenario.eclipsePct||0)/100,0,1));
    const massKg=design.mass*areaM2;
    const specificPower=massKg>0?eolW/massKg:0;
    const averageSpecificPower=massKg>0?averageEolW/massKg:0;
    return {...design,areaM2,temperatureFactor:tempFactor,effAtTemp:effAtTemp*100,bolW,eolW,averageEolW,massKg,specificPower,averageSpecificPower,degradation:100-design.retention};
  }
  function reduction(ref,cand){return ref>0?100*(1-cand/ref):null;}
  function scoreCandidate(result,baseResult,weights,target){
    const gaRed=reduction(baseResult.ga,result.ga),geRed=reduction(baseResult.ge,result.ge);
    const reductions=[gaRed,geRed].filter(x=>x!==null);
    const materialScore=reductions.length?clamp(reductions.reduce((a,b)=>a+b,0)/reductions.length,0,100):0;
    const powerScore=baseResult.eolW>0?clamp(result.eolW/baseResult.eolW*100,0,150):0;
    const massScore=baseResult.specificPower>0?clamp(result.specificPower/baseResult.specificPower*100,0,150):0;
    const total=weights.power+weights.material+weights.mass;
    const score=total?(weights.power*powerScore+weights.material*materialScore+weights.mass*massScore)/total:0;
    return {...result,gaReduction:gaRed,geReduction:geRed,materialScore,powerScore,massScore,score,meetsTarget:result.eolW>=target};
  }
  function resultSnapshot(base,candidate,scenario,weights,method){
    const baseResult=calcDesign(base,scenario);
    const raw=method==='rank'?state.candidates.map(c=>calcDesign(c,scenario)):[calcDesign(candidate,scenario)];
    let results=raw.map(r=>({...scoreCandidate(r,baseResult,weights,scenario.targetPower),scenario}));
    if(method==='rank') results.sort((a,b)=>Number(b.meetsTarget)-Number(a.meetsTarget)||b.score-a.score);
    const winner=results[0];
    return {baseResult,results,winner,gaReduction:reduction(base.ga,winner.ga),geReduction:reduction(base.ge,winner.ge),powerDelta:baseResult.eolW>0?(winner.eolW-baseResult.eolW)/baseResult.eolW*100:null};
  }
  function addRun(method,scenario,base,candidate,weights,output,notes=''){
    const lastNumber=state.runs.reduce((max,run)=>Math.max(max,Number(run.number)||0),0);
    const record={id:uid(),number:lastNumber+1,createdAt:new Date().toISOString(),method,scenario,baseline:base,candidateSnapshot:structuredClone(candidate),weights,results:output.results,baseResult:output.baseResult,winnerId:output.winner.id,winnerName:output.winner.name,notes,model:'Fieldnote calculator v0.1',assumptionMode:candidate.evidence||'illustrative'};
    state.runs.unshift(record); if(state.runs.length>200)state.runs.length=200;
    latestRunId=record.id; persist(); renderLog(); renderOverview(); renderSimulatorHistory();
    return record;
  }
  function describeDesignChanges(oldDesign,newDesign,oldMassKg,newMassKg){
    if(!oldDesign||!newDesign)return [];
    const describePercent=(label,key)=>{
      const oldValue=Number(oldDesign[key]),newValue=Number(newDesign[key]);
      if(!Number.isFinite(oldValue)||!Number.isFinite(newValue))return '';
      const delta=newValue-oldValue;
      if(Math.abs(delta)<1e-8)return `${label} stayed the same at ${fmt(newValue,2)}%.`;
      const relative=oldValue!==0?`${fmt(Math.abs(delta/oldValue*100),1)}% relative`:'change';
      const pp=`${delta>0?'+':''}${fmt(delta,2)} percentage points`;
      return `${label} ${delta>0?'increased':'decreased'} by ${relative} compared with the other design (${fmt(oldValue,2)}% → ${fmt(newValue,2)}%; ${pp}).`;
    };
    const lines=[describePercent('Efficiency','eff')];
    if(Number.isFinite(oldMassKg)&&Number.isFinite(newMassKg)){
      const delta=newMassKg-oldMassKg;
      if(Math.abs(delta)<1e-10)lines.push(`Solar-cell mass stayed the same at ${fmt(newMassKg*1000,2)} g.`);
      else{
        const relative=oldMassKg!==0?`${fmt(Math.abs(delta/oldMassKg*100),1)}%`:'an unquantified percentage';
        lines.push(`Solar-cell mass ${delta<0?'decreased':'increased'} by ${relative} (${fmt(oldMassKg*1000,2)} g → ${fmt(newMassKg*1000,2)} g).`);
      }
    }
    lines.push(describePercent('EOL power-retention estimate','retention'));
    return lines.filter(Boolean);
  }
  function runConclusionSummary(record){
    const winner=record.results.find(r=>r.id===record.winnerId)||record.results[0];
    if(!winner)return 'No usable output was stored for this run.';
    if(record.paperStudyId==='cigs-vs-shj')return 'Changed the bottom cell from CIGS to silicon heterojunction while keeping the perovskite top cell; the paper reports 173 versus 4 W/m² after the same 68 MeV proton exposure. This is a study-specific measured comparison.';
    if(record.paperStudyId==='all-perovskite-vs-iiiv')return 'Compared an all-perovskite tandem with a commercial III–V / Ge reference under the same 68 MeV proton exposure. The reported retention is at least 94% versus below 78%, normalized to the same 1 W starting output.';
    if(record.paperStudyId==='electron-mix')return 'The published recipe changes bromide from 15% to 20% and reports 73% versus about 80% electron-test retention.';
    const target=Number(record.scenario?.targetPower)||0;
    const passes=winner.meetsTarget===true||winner.eolW>=target;
    const previous=state.runs.filter(r=>Number(r.number)<Number(record.number)).sort((a,b)=>Number(b.number)-Number(a.number))[0];
    const tested=record.trialChange?.label?`Tested ${record.trialChange.label}. `:'';
    if(!previous){
      const baseline=record.baseResult||{};
      const changes=describeDesignChanges(baseline,winner,baseline.massKg,winner.massKg).join(' ');
      const powerDelta=Number.isFinite(baseline.eolW)&&baseline.eolW!==0?` Sunlit EOL output ${winner.eolW>=baseline.eolW?'increased':'decreased'} by ${fmt(Math.abs((winner.eolW-baseline.eolW)/baseline.eolW*100),1)}% versus the reference cell.`:'';
      return `${tested}${changes}${powerDelta} ${passes?'The example power target is met.':'The example power target is not met.'} ${record.trialChange?.method==='one-factor sensitivity'?'This is a hypothetical sensitivity calculation, not a measured material result.':''}`;
    }
    const priorWinner=previous.results.find(r=>r.id===previous.winnerId)||previous.results[0];
    if(!priorWinner)return `${tested}${winner.name} estimates ${fmt(winner.eolW,3)} W sunlit EOL. Previous output data were unavailable for a comparison.`;
    const average=winner.averageEolW??winner.eolW*(1-(record.scenario?.eclipsePct||0)/100);
    const priorAverage=priorWinner.averageEolW??priorWinner.eolW*(1-(previous.scenario?.eclipsePct||0)/100);
    const eolDelta=winner.eolW-priorWinner.eolW;
    const avgDelta=average-priorAverage;
    const spDelta=winner.specificPower-priorWinner.specificPower;
    const direction=eolDelta>1e-8?'increased':eolDelta< -1e-8?'decreased':'stayed the same';
    const eolText=Math.abs(eolDelta)>1e-8?`${direction} by ${fmt(Math.abs(eolDelta),3)} W`:'stayed the same';
    const spText=Math.abs(spDelta)>1e-8?`${spDelta>0?'increased':'decreased'} by ${fmt(Math.abs(spDelta),2)} W/kg`:'stayed the same';
    const designChanges=describeDesignChanges(priorWinner,winner,priorWinner.massKg,winner.massKg).join(' ');
    return `${tested}Compared with Run ${String(previous.number).padStart(3,'0')}: ${designChanges} Sunlit EOL power ${eolText}; mission-average output ${avgDelta>=0?'increased':'decreased'} by ${fmt(Math.abs(avgDelta),3)} W; specific power ${spText}. ${passes?'The example power target is met.':'The example power target is not met.'} ${record.trialChange?.method==='one-factor sensitivity'?'This is a hypothetical sensitivity calculation, not a measured material result.':''}`;
  }
  function renderSimulatorHistory(){
    const list=$('simulator-history-list'); if(!list)return;
    const allRuns=[...state.runs].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
    const query=$('sim-history-search')?.value.trim().toLowerCase()||'';
    const matching=allRuns.filter(record=>{
      if(!query)return true;
      const winner=record.results.find(r=>r.id===record.winnerId)||record.results[0];
      const searchable=[record.number,record.id,record.createdAt,record.trialChange?.label,record.winnerName,record.scenario?.name,record.scenario?.mission,record.aiResearch?'AI research':'example calculation',runConclusionSummary(record),JSON.stringify(record.results)].join(' ').toLowerCase();
      return searchable.includes(query);
    });
    const items=matching.slice(0,50);
    $('sim-history-count').textContent=query?`${items.length} shown · ${matching.length} match${matching.length===1?'':'es'}`:`${items.length} shown · ${allRuns.length} total`;
    if(!allRuns.length){list.innerHTML='<div class="empty-log">No runs yet. Click Run simulator to calculate a result and save it here.</div>';return;}
    if(!matching.length){list.innerHTML='<div class="empty-log">No saved runs match that search. Try a run number, candidate name, metric or iteration.</div>';return;}
    list.innerHTML=`<div class="sim-run-history-table-wrap"><table class="sim-run-history-table"><thead><tr><th>Run / time</th><th>Iteration tested</th><th>Top candidate</th><th>Primary output</th><th>Second output</th><th>Specific power</th><th>Plain-language change</th><th>Conclusion</th><th></th></tr></thead><tbody>${items.map(record=>{const winner=record.results.find(r=>r.id===record.winnerId)||record.results[0];return `<tr><td><b>RUN ${String(record.number).padStart(3,'0')}</b><small>${escapeHtml(new Date(record.createdAt).toLocaleString())}</small><small>${record.paperBased?'Published-paper calculation':record.aiResearch?'AI research':record.localExample?'Example calculation':'Saved run'}</small></td><td>${escapeHtml(record.trialChange?.label||'Initial comparison')}</td><td>${escapeHtml(record.winnerName||winner?.name||'Result')}</td><td>${record.paperStudyId==='cigs-vs-shj'?`${fmt(winner?.eolW,0)} W/m² after test`:record.paperStudyId==='all-perovskite-vs-iiiv'?`≥ ${fmt(winner?.retention,0)}% retained`:record.paperBased?`${fmt(winner?.eolW,5)} W <small>after electron test</small>`:`${fmt(winner?.eolW,3)} W`}</td><td>${record.paperStudyId==='cigs-vs-shj'?`${fmt(record.paperRows?.[1]?.after,0)} W/m² other design`:record.paperStudyId==='all-perovskite-vs-iiiv'?`< ${fmt(record.paperRows?.[1]?.retention,0)}% III–V/Ge`:record.paperBased?`${fmt(winner?.protonOutputW,5)} W <small>after proton test</small>`:`${fmt(winner?.averageEolW??winner?.eolW*(1-(record.scenario.eclipsePct||0)/100),3)} W`}</td><td>${record.paperBased?'Not reported':`${fmt(winner?.specificPower,1)} W/kg`}</td><td>${renderPlainRunChange(record)}</td><td>${escapeHtml(runConclusionSummary(record))}</td><td><button type="button" class="run-history-open" data-open-sim-run="${escapeHtml(record.id)}">View output</button></td></tr>`;}).join('')}</tbody></table><p class="sim-history-footnote">Published-paper runs use the materials and test conditions stated in each linked study. Separate irradiation studies are not pooled into one ranking; mass or W/kg is shown only where the paper supports it.</p></div>`;
  }
  function renderPlainRunChange(record){
    const winner=record.results.find(r=>r.id===record.winnerId)||record.results[0];
    if(record.paperBased){
      if(record.paperStudyId==='cigs-vs-shj')return `<div class="plain-run-delta"><div><b>Actual material change:</b> bottom absorber changed from CIGS to silicon heterojunction; the perovskite top cell stayed the same.</div><div><b>Same-test outputs:</b> ${record.paperRows[0].after} vs ${record.paperRows[1].after} W/m² after ${escapeHtml(record.paperTest.particle)}.</div></div>`;
      if(record.paperStudyId==='all-perovskite-vs-iiiv')return `<div class="plain-run-delta"><div><b>Actual stack comparison:</b> all-perovskite tandem vs III–V/Ge commercial reference.</div><div><b>Same-test retention:</b> at least 94% vs less than 78%; normalized to a 1 W start.</div></div>`;
      if(record.paperStudyId==='electron-mix'||record.paperVariants?.length)return `<div class="plain-run-delta"><div><b>Actual mixture change:</b> bromide 15% → 20%, iodide 85% → 80% in the published recipes.</div><div><b>Electron-test retention:</b> 73% → about 80%.</div></div>`;
    }
    const previous=state.runs.filter(r=>(Number(r.number)||0)<(Number(record.number)||0)).sort((a,b)=>(Number(b.number)||0)-(Number(a.number)||0))[0];
    if(!winner)return '<span class="plain-delta-empty">No result recorded.</span>';
    if(!previous)return '<span class="plain-delta-empty">Starting point — no earlier run to compare.</span>';
    const prior=previous.results.find(r=>r.id===previous.winnerId)||previous.results[0];
    if(!prior)return '<span class="plain-delta-empty">Earlier run has no comparable result.</span>';
    const entries=[];
    const currentArea=Number(record.scenario?.areaCm2)/10000;
    const priorArea=Number(previous.scenario?.areaCm2)/10000;
    const cellMass=(result,area)=>Number.isFinite(result.massKg)?result.massKg:(Number.isFinite(result.mass)&&Number.isFinite(area)?result.mass*area:NaN);
    const currentMass=cellMass(winner,currentArea),priorMass=cellMass(prior,priorArea);
    if(Number.isFinite(currentMass)&&Number.isFinite(priorMass)&&priorMass>0){
      const change=(currentMass-priorMass)/priorMass*100;
      const message=Math.abs(change)<0.05?'unchanged':`${change<0?'decreased':'increased'} ${fmt(Math.abs(change),1)}%`;
      entries.push(`<div><b>Estimated cell-only mass:</b> ${message} (${fmt(priorMass,4)} → ${fmt(currentMass,4)} kg)</div>`);
    }
    if(Number.isFinite(prior.retention)&&Number.isFinite(winner.retention)){
      const points=winner.retention-prior.retention;
      const message=Math.abs(points)<0.05?'unchanged':`${points<0?'decreased':'increased'} ${fmt(Math.abs(points),1)} percentage points`;
      entries.push(`<div><b>EOL retention value:</b> ${message} (${fmt(prior.retention,1)}% → ${fmt(winner.retention,1)}%)</div>`);
    }
    for(const [label,key] of [['Ga index','ga'],['Ge index','ge']]){
      if(Number.isFinite(prior[key])&&Number.isFinite(winner[key])&&Math.abs(prior[key]-winner[key])>0.05){
        const direction=winner[key]<prior[key]?'decreased':'increased';
        entries.push(`<div><b>${label}:</b> ${direction} from ${fmt(prior[key],1)} to ${fmt(winner[key],1)} (relative index, not grams)</div>`);
      }
    }
    const changedContext=previous.scenario?.missionProfile!==record.scenario?.missionProfile||['years','sunDistanceAU','eclipsePct','areaCm2','irradiance','temperature'].some(key=>Number.isFinite(previous.scenario?.[key])&&Number.isFinite(record.scenario?.[key])&&Math.abs(previous.scenario[key]-record.scenario[key])>1e-8);
    const changedBaseline=['eff','mass','ga','ge','retention'].some(key=>Number.isFinite(previous.baseline?.[key])&&Number.isFinite(record.baseline?.[key])&&Math.abs(previous.baseline[key]-record.baseline[key])>1e-8);
    if(winner.name!==prior.name)entries.push(`<div><b>Candidate:</b> ${escapeHtml(prior.name)} → ${escapeHtml(winner.name)}; this is a comparison of different designs.</div>`);
    if(changedContext||changedBaseline)entries.push('<div class="plain-delta-caution">Mission or reference settings changed, so this does not isolate one candidate change.</div>');
    if(!entries.length)entries.push('<div>No change in cell mass, retention value, or Ga/Ge indices was recorded.</div>');
    return `<div class="plain-run-delta">${entries.join('')}</div>`;
  }
  $('sim-history-search')?.addEventListener('input',renderSimulatorHistory);
  $('simulator-history-list')?.addEventListener('click',event=>{
    const button=event.target.closest('[data-open-sim-run]');
    if(!button)return;
    const record=state.runs.find(run=>run.id===button.dataset.openSimRun);
    if(!record)return;
    renderResult(record);
    document.querySelector('.result-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
    showToast(`Loaded Run ${String(record.number).padStart(3,'0')} into Live Output.`);
  });
  function renderEquations(base,cand,scen,output){
    const r=output.winner;
    if(output.paperBased){
      if(r.paperStudyId==='cigs-vs-shj'||r.paperStudyId==='all-perovskite-vs-iiiv'){
        const isCigs=r.paperStudyId==='cigs-vs-shj';
        const rows=r.paperRows||[];
        const lines=isCigs?[
          ['Shared top-cell mix',rows[0]?.formula||'Reported triple-cation perovskite / CIGS; compare bottom cell only'],
          ['Changed material', 'Bottom absorber: Cu(In,Ga)Se₂ (CIGS) versus crystalline-silicon heterojunction (SHJ). The perovskite top recipe is the same.'],
          ['Matched radiation test',`${r.paperTest.particle}; fluence ${r.paperTest.fluence}. The paper irradiated both architectures under the same stated condition.`],
          ['CIGS output after test',`${rows[0].before} W/m² before exposure × (${rows[0].after} ÷ ${rows[0].before}) = ${rows[0].after} W/m²; retention ${fmt(rows[0].after/rows[0].before*100,1)}%.`],
          ['SHJ output after test',`${rows[1].before} W/m² before exposure × (${rows[1].after} ÷ ${rows[1].before}) = ${rows[1].after} W/m²; retention ${fmt(rows[1].after/rows[1].before*100,2)}%.`],
          ['What is not calculated','No new mixture is synthesized. Full-cell mass and orbital lifetime are not inferred from this laboratory comparison.']
        ]:[
          ['All-perovskite tandem recipe',rows[0].formula],
          ['Reference design',rows[1].formula],
          ['Matched radiation test',`${r.paperTest.particle}; fluence ${r.paperTest.fluence}.`],
          ['Normalize both to 1 W before exposure',`All-perovskite: 1 W × 0.94 minimum retention = at least 0.94 W. III–V / Ge reference: 1 W × less than 0.78 retention = less than 0.78 W.`],
          ['Difference shown by paper', 'At least 0.16 W more remains per equal 1 W starting output in this test. This is normalized retention, not a measured absolute device watt comparison.'],
          ['What is not calculated','Full-cell mass and W/kg are not reported on a directly matched basis here, so the simulator does not invent them.']
        ];
        $('equation-list').innerHTML=lines.map(([k,v])=>`<div class="equation-line"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join('');
        return;
      }
      const lines=[
        ['Published recipe','Cs₀.₂₂FA₀.₇₈Pb(I₀.₈Br₀.₂)₃ perovskite top cell + 5% MAPbCl₃ + 3% PbCl₂; 100 μm p-type silicon bottom cell; [Bcmim]Cl stabilizing additive'],
        ['Paper AM0 test','1,353 W/m² × 12.56 cm² ÷ 10,000 = 0.001256 m²'],
        ['Measured beginning-of-life power',`1,353 W/m² × 0.001256 m² × 27.49% = ${fmt(r.bolW,5)} W`],
        ['After the paper electron exposure',`BOL power × 80% retention at 1 MeV, 1 × 10¹⁴ e⁻/cm² = ${fmt(r.eolW,5)} W`],
        ['After the paper proton exposure',`BOL power × 93% retention at 150 keV, 1 × 10¹² p⁺/cm² = ${fmt(r.protonOutputW,5)} W`],
        ['Known-layer mass subtotal',`Si 0.232900 + ITO 0.000571 + SnOx 0.000041 + C₆₀ 0.000033 + perovskite 0.003472 + SAM 0.000007 = 0.237024 kg/m²; × 0.001256 m² = ${fmt(r.massKg,6)} kg. Other layers are omitted.`],
        ['Specific-power upper bound',`${fmt(r.eolW,5)} W ÷ ${fmt(r.massKg,6)} kg = ${fmt(r.specificPower,1)} W/kg. This is an upper bound because the mass subtotal omits other layers.`],
        ['Unavailable property','A comparable temperature coefficient is not supplied, so hot/cold extrapolation is not calculated.']
      ];
      $('equation-list').innerHTML=lines.map(([k,v])=>`<div class="equation-line"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join('');
      return;
    }
    const lines=[
      ['Solar flux by Sun distance',`1361 W/m² ÷ ${fmt(scen.sunDistanceAU||1,2)}² AU = ${fmt(scen.irradiance,1)} W/m²`],
      ['Area conversion',`${fmt(scen.areaCm2,2)} cm² ÷ 10,000 = ${fmt(r.areaM2,5)} m²`],
      ['Temp. efficiency',`${fmt(cand.eff,2)}% × [1 + (${fmt(cand.coeff,3)}%/°C ÷ 100) × (${fmt(scen.temperature,1)} − 25°C)] = ${fmt(r.effAtTemp,2)}%`],
      ['BOL power',`${fmt(scen.irradiance,1)} W/m² × ${fmt(r.areaM2,5)} m² × ${fmt(r.effAtTemp/100,4)} = ${fmt(r.bolW,4)} W`],
      ['EOL power',`${fmt(r.bolW,4)} W × ${fmt(cand.retention,1)}% retention = ${fmt(r.eolW,4)} W`],
      ['Mission-average EOL power',`${fmt(r.eolW,4)} W × (1 − ${fmt(scen.eclipsePct||0,1)}% eclipse/night) = ${fmt(r.averageEolW,4)} W`],
      ['Cell mass',`${fmt(cand.mass,3)} kg/m² × ${fmt(r.areaM2,5)} m² = ${fmt(r.massKg,5)} kg`],
      ['Sunlit specific power',`${fmt(r.eolW,4)} W ÷ ${fmt(r.massKg,5)} kg = ${fmt(r.specificPower,2)} W/kg`],
      ['Mission-average specific power',`${fmt(r.averageEolW,4)} W ÷ ${fmt(r.massKg,5)} kg = ${fmt(r.averageSpecificPower,2)} W/kg`]
    ];
    $('equation-list').innerHTML=lines.map(([k,v])=>`<div class="equation-line"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`).join('');
  }
  function renderRanking(results,target,method){
    const block=$('ranking-block');
    if(method!=='rank'){block.classList.add('hidden');return;}
    block.classList.remove('hidden');
    const hasTemperatures=results.some(r=>Number.isFinite(r.trialTemperature));
    const hasConfidence=results.some(r=>Number.isFinite(r.confidencePct));
    $('ranking-table').innerHTML=`<div class="rank-table-wrap"><table class="rank-table"><thead><tr>${hasTemperatures?'<th>Temp.</th>':''}<th>Design / stack</th><th>Sunlit EOL W</th><th>Mission avg W</th>${hasConfidence?'<th>AI confidence*</th>':''}<th>Score</th><th>Target</th></tr></thead><tbody>${results.map((r,i)=>`<tr class="${r.isTrialWinner?'winner-row':''}">${hasTemperatures?`<td>${fmt(r.trialTemperature,0)}°C</td>`:''}<td>${hasTemperatures?`<span class="rank-number">${String(r.rankAtTemperature).padStart(2,'0')}</span>`:`<span class="rank-number">${String(i+1).padStart(2,'0')}</span>`}${escapeHtml(r.name)}${r.compositionDescription?`<small class="rank-composition">${escapeHtml(r.compositionDescription)}</small>`:''}</td><td>${fmt(r.eolW,3)}</td><td>${fmt(r.averageEolW??r.eolW*(1-((r.scenario?.eclipsePct||0)/100)),3)}</td>${hasConfidence?`<td>${Number.isFinite(r.confidencePct)?`${fmt(r.confidencePct,0)}%`:'—'}</td>`:''}<td>${fmt(r.score,1)}</td><td><span class="mini-status ${r.meetsTarget?'pass':'fail'}">${r.meetsTarget?'PASS':'LOW'}</span></td></tr>`).join('')}</tbody></table></div><p class="field-help"><b>Exploratory screen only:</b> this is a heuristic ranking, not a research finding. ${hasTemperatures?'These temperatures are example sensitivity points, not mission predictions. ':''}Candidates that meet the example power target are listed first within each group. The score is a transparent weighted calculation. *AI confidence is a rough model estimate, not a calibrated probability.</p>`;
  }
  function renderResult(record){
    const output={baseResult:record.baseResult,results:record.results,winner:record.results.find(r=>r.id===record.winnerId)||record.results[0],gaReduction:null,geReduction:null,powerDelta:null,paperBased:Boolean(record.paperBased)};
    const base=record.baseline, scen=record.scenario, cand=output.winner;
    if(record.paperBased){cand.paperStudyId=record.paperStudyId;cand.paperRows=record.paperRows;cand.paperTest=record.paperTest;}
    output.gaReduction=reduction(base.ga,cand.ga);output.geReduction=reduction(base.ge,cand.ge);output.powerDelta=base.eolW>0?(cand.eolW-base.eolW)/base.eolW*100:null;
    $('result-empty').classList.add('hidden'); $('result-content').classList.remove('hidden');
    $('result-title').textContent=record.paperStudyId==='electron-mix'?`Run ${String(record.number).padStart(3,'0')} · Perovskite composition comparison`:record.paperStudyId==='cigs-vs-shj'?`Run ${String(record.number).padStart(3,'0')} · Bottom-cell material comparison`:record.paperStudyId==='all-perovskite-vs-iiiv'?`Run ${String(record.number).padStart(3,'0')} · Tandem stack comparison`:record.paperBased?`Paper recipe calculation · Run ${String(record.number).padStart(3,'0')}`:record.localExample?'Example calculation complete':record.aiResearch?'AI research and calculation complete':record.sweep?'Automatic sweep complete':record.method==='rank'?'Best-ranked candidate':'Comparison complete';
    if(record.iteration&&!record.paperBased) $('result-title').textContent=`Run ${String(record.number).padStart(3,'0')} · Material-stack screen ${String(record.iteration).padStart(3,'0')}`;
    $('result-eol').textContent=record.paperStudyId==='cigs-vs-shj'?`${fmt(cand.eolW,0)} W/m²`:record.paperStudyId==='all-perovskite-vs-iiiv'?`${fmt(cand.eolW,2)} W per 1 W start`:`${fmt(cand.eolW,3)} W`;
    $('result-composition-heading').textContent=record.paperBased?'What composition or cell stack was compared?':'Candidate material stack / composition';
    $('result-composition-text').textContent=cand.compositionDescription||'Composition details were not reported for this candidate.';
    const compositionDelta=$('result-composition-delta');
    if(compositionDelta){
      compositionDelta.innerHTML=renderPaperCompositionDelta(record);
      compositionDelta.classList.toggle('hidden',!record.paperBased);
    }
    $('result-target').textContent=record.paperStudyId==='cigs-vs-shj'?`After ${record.paperTest.particle} · fluence ${record.paperTest.fluence}`:record.paperStudyId==='all-perovskite-vs-iiiv'?`Normalized paper retention · ${record.paperTest.particle} · ${record.paperTest.fluence}`:record.paperBased?'Published AM0 test · 25°C · 12.56 cm² cell · electron exposure test case':`Target ${fmt(scen.targetPower,2)} W · ${pct(cand.retention,1)} EOL retention${record.sweep?` · ${fmt(cand.trialTemperature,0)}°C reference trial`:''}`;
    const metricLabels=[...document.querySelectorAll('.result-metrics-grid > div span')];
    if(record.paperBased){
      $('result-content').querySelector('.result-primary span').textContent=record.paperStudyId==='cigs-vs-shj'?'Reported output density after proton exposure':record.paperStudyId==='all-perovskite-vs-iiiv'?'Remaining output per equal 1 W starting output':'Calculated power after published electron exposure';
      if(metricLabels[0])metricLabels[0].textContent=record.paperStudyId==='cigs-vs-shj'?'RETENTION AFTER PROTON TEST':record.paperStudyId==='all-perovskite-vs-iiiv'?'REPORTED RETENTION':'REPORTED AM0 EFFICIENCY';
      if(metricLabels[2])metricLabels[2].textContent=record.paperStudyId==='cigs-vs-shj'?'OTHER BOTTOM-CELL OUTPUT':record.paperStudyId==='all-perovskite-vs-iiiv'?'III–V / GE REMAINING (1 W START)':'AFTER PROTON TEST';
      if(metricLabels[3])metricLabels[3].textContent=record.paperStudyId==='cigs-vs-shj'||record.paperStudyId==='all-perovskite-vs-iiiv'?'MASS DATA':'KNOWN-LAYER MASS FLOOR';
      if(metricLabels[4])metricLabels[4].textContent='GALLIUM CHANGE';
      if(metricLabels[5])metricLabels[5].textContent='GERMANIUM CHANGE';
      if(record.paperStudyId==='cigs-vs-shj'||record.paperStudyId==='all-perovskite-vs-iiiv'){
        if(metricLabels[4])metricLabels[4].textContent=record.paperStudyId==='cigs-vs-shj'?'BOTTOM-CELL CHANGE':'STACK MATERIALS';
        if(metricLabels[5])metricLabels[5].textContent='TEST BASIS';
        $('result-ga-delta').textContent=record.paperStudyId==='cigs-vs-shj'?'CIGS → SHJ':'All-perovskite vs III–V/Ge';
        $('result-ge-delta').textContent=record.paperTest.fluence;
      }
    }else{
      $('result-content').querySelector('.result-primary span').textContent='Candidate sunlit EOL output';
      if(metricLabels[0])metricLabels[0].textContent='SUNLIT OUTPUT CHANGE';
      if(metricLabels[2])metricLabels[2].textContent='MISSION-AVERAGE EOL';
      if(metricLabels[3])metricLabels[3].textContent='MISSION-AVERAGE W/KG';
      if(metricLabels[4])metricLabels[4].textContent='GA REDUCTION';
      if(metricLabels[5])metricLabels[5].textContent='GE REDUCTION';
    }
    const averageEol=Number.isFinite(cand.averageEolW)?cand.averageEolW:cand.eolW*(1-(scen.eclipsePct||0)/100);
    const otherPaper=record.paperRows?.[1];
    $('result-average-eol').textContent=record.paperStudyId==='cigs-vs-shj'?`${fmt(otherPaper?.after,0)} W/m²`:record.paperStudyId==='all-perovskite-vs-iiiv'?`< ${fmt(otherPaper?.retention/100,2)} W per 1 W start`:record.paperBased?`${fmt(cand.protonOutputW,5)} W`:`${fmt(averageEol,3)} W`;
    $('result-average-specific-power').textContent=record.paperStudyId==='cigs-vs-shj'||record.paperStudyId==='all-perovskite-vs-iiiv'?'Not reported':record.paperBased?`${fmt(cand.massKg,6)} kg`:`${fmt(cand.averageSpecificPower??averageEol/cand.massKg,1)} W/kg`;
    const stamp=$('result-status'); stamp.textContent=record.paperBased?'PAPER DATA':cand.meetsTarget?'TARGET MET':'BELOW TARGET'; stamp.classList.toggle('fail',!record.paperBased&&!cand.meetsTarget);
    $('result-output-delta').textContent=record.paperStudyId==='cigs-vs-shj'?`${fmt(cand.retention,1)}%`:record.paperStudyId==='all-perovskite-vs-iiiv'?`≥ ${fmt(cand.retention,0)}%`:record.paperBased?`${fmt(cand.eff,2)}%`:output.powerDelta===null?'—':`${output.powerDelta>=0?'+':''}${fmt(output.powerDelta,1)}%`;
    $('result-specific-power').textContent=record.paperStudyId==='cigs-vs-shj'||record.paperStudyId==='all-perovskite-vs-iiiv'?'Not reported':record.paperBased?`${fmt(cand.specificPower,1)} W/kg (upper bound)`:`${fmt(cand.specificPower,1)} W/kg`;
    $('result-ga-delta').textContent=record.paperStudyId==='cigs-vs-shj'?'CIGS → SHJ':record.paperStudyId==='all-perovskite-vs-iiiv'?'All-perovskite vs III–V/Ge':record.paperBased?'N/A':output.gaReduction===null?'N/A':`${fmt(output.gaReduction,1)}%`;
    $('result-ge-delta').textContent=record.paperBased&&record.paperStudyId!=='cigs-vs-shj'&&record.paperStudyId!=='all-perovskite-vs-iiiv'?'N/A':record.paperBased?record.paperTest.fluence:output.geReduction===null?'N/A':`${fmt(output.geReduction,1)}%`;
    const max=Math.max(output.baseResult.eolW,cand.eolW,.01);
    $('power-bars').innerHTML=record.paperStudyId==='cigs-vs-shj'?record.paperRows.map((row,i)=>`<div class="bar-row"><span class="bar-label">${escapeHtml(row.name)}</span><div class="bar-track"><div class="bar-fill ${i?'candidate':''}" style="width:${Math.max(2,row.after/Math.max(...record.paperRows.map(x=>x.after))*100)}%"></div></div><span class="bar-value">${row.after} W/m²</span></div>`).join('')
      :record.paperStudyId==='all-perovskite-vs-iiiv'?record.paperRows.map((row,i)=>`<div class="bar-row"><span class="bar-label">${escapeHtml(row.name)}</span><div class="bar-track"><div class="bar-fill ${i?'candidate':''}" style="width:${Math.max(2,row.retention/Math.max(...record.paperRows.map(x=>x.retention))*100)}%"></div></div><span class="bar-value">${row.relation==='less than'?'< ':''}${row.retention}% retained</span></div>`).join('')
      :record.paperBased
      ? `<div class="bar-row"><span class="bar-label">Measured BOL at AM0</span><div class="bar-track"><div class="bar-fill" style="width:100%"></div></div><span class="bar-value">${fmt(cand.bolW,5)} W</span></div><div class="bar-row"><span class="bar-label">After 1 MeV electron test</span><div class="bar-track"><div class="bar-fill candidate" style="width:80%"></div></div><span class="bar-value">${fmt(cand.eolW,5)} W</span></div><div class="bar-row"><span class="bar-label">After 150 keV proton test</span><div class="bar-track"><div class="bar-fill candidate" style="width:93%"></div></div><span class="bar-value">${fmt(cand.protonOutputW,5)} W</span></div>`
      : `<div class="bar-row"><span class="bar-label">${escapeHtml(base.name)}</span><div class="bar-track"><div class="bar-fill" style="width:${clamp(output.baseResult.eolW/max*100,2,100)}%"></div></div><span class="bar-value">${fmt(output.baseResult.eolW,2)} W</span></div><div class="bar-row"><span class="bar-label">${escapeHtml(cand.name)}</span><div class="bar-track"><div class="bar-fill candidate" style="width:${clamp(cand.eolW/max*100,2,100)}%"></div></div><span class="bar-value">${fmt(cand.eolW,2)} W</span></div>`;
    renderEquations(base,cand,scen,output); renderRanking(record.results,scen.targetPower,record.method);
    renderAiEvidence(record.aiResearch);
    $('live-run-conclusion').innerHTML=renderRunConclusion(record);
    $('local-example-panel')?.classList.toggle('hidden',!record.localExample);
    document.querySelector('.result-disclaimer').textContent=record.paperBased
      ? 'Paper-based comparison using reported compositions and laboratory radiation data. It is not a newly discovered material, a full device simulation, or a mission radiation prediction.'
      : record.aiResearch
      ? 'The material properties above are AI research estimates. Review the linked sources and evidence notes, then validate them with a device and mission radiation model before using them in research.'
      : record.localExample
        ? 'This output uses the bundled example values and transparent calculator equations. It is not a fresh AI research result or a validated material prediction.'
        : 'This is an older saved comparison from before the current run flow. Treat its values as illustrative and verify them against research sources.';
    latestRunId=record.id;
  }
  function renderPaperCompositionDelta(record){
    if(!record.paperBased)return '';
    if(record.paperStudyId==='electron-mix'){
      const [before,after]=record.paperVariants||[];
      if(!before||!after)return '';
      return `<div class="composition-delta-title">Element-wise mixture change in the published recipe</div><div class="composition-delta-table-wrap"><table class="composition-delta-table"><thead><tr><th>Element</th><th>Earlier recipe</th><th>Other recipe</th><th>Change</th></tr></thead><tbody><tr><td>Bromine (Br)</td><td>${before.bromidePct}%</td><td>${after.bromidePct}%</td><td class="composition-up">+${after.bromidePct-before.bromidePct} percentage points</td></tr><tr><td>Iodine (I)</td><td>${before.iodidePct}%</td><td>${after.iodidePct}%</td><td class="composition-down">${after.iodidePct-before.iodidePct} percentage points</td></tr></tbody></table></div><p class="composition-delta-note">These percentages describe the share of bromide or iodide at the perovskite’s halide sites—not the percentage by weight of the entire solar cell. No other element percentages were changed in this comparison.</p>`;
    }
    if(record.paperStudyId==='cigs-vs-shj'){
      const [cigs,shj]=record.paperRows||[];
      if(!cigs||!shj)return '';
      return `<div class="composition-delta-title">Layer-by-layer comparison from the paper</div><div class="composition-delta-table-wrap"><table class="composition-delta-table"><thead><tr><th>Part of cell</th><th>Design A</th><th>Design B</th><th>What changed?</th></tr></thead><tbody><tr><td>Perovskite top cell</td><td>Same recipe in both</td><td>Same recipe in both</td><td>No change</td></tr><tr><td>Bottom absorber</td><td>CIGS · Cu(In,Ga)Se₂</td><td>Silicon heterojunction · c-Si</td><td class="composition-up">Material swap</td></tr></tbody></table></div><p class="composition-delta-note">The study does not give element-by-element weight percentages for these complete cells. The output below compares each design’s measured W/m² after the same proton exposure.</p>`;
    }
    if(record.paperStudyId==='all-perovskite-vs-iiiv'){
      const [perovskite,reference]=record.paperRows||[];
      if(!perovskite||!reference)return '';
      return `<div class="composition-delta-title">Cell-stack comparison from the paper</div><div class="composition-delta-table-wrap"><table class="composition-delta-table"><thead><tr><th>Part of cell</th><th>All-perovskite tandem</th><th>III–V / Ge reference</th></tr></thead><tbody><tr><td>Top absorber</td><td>FA₀.₆Cs₀.₃DMA₀.₁PbI₂.₄Br₀.₆</td><td>III–V multijunction layers; full recipe not published</td></tr><tr><td>Bottom absorber / substrate</td><td>FA₀.₇₅Cs₀.₂₅Sn₀.₅Pb₀.₅I₃</td><td>Germanium substrate</td></tr><tr><td>Whole-cell element weight %</td><td>Not reported</td><td>Not reported</td></tr></tbody></table></div><p class="composition-delta-note">This is a change in the cell architecture and absorber materials. The paper does not provide a complete element-by-element mass recipe, so the simulator does not invent weight percentages or a mass reduction.</p>`;
    }
    return '';
  }
  function runSimulation(){
    getCandidateFromForm();
    const error=validateInputs(); if(error){showToast(error);return;}
    const base=getBaseline(), scenario=getScenario(), cand=selectedCandidate(), weights=getWeights(), method=state.mode;
    const output=resultSnapshot(base,cand,scenario,weights,method);
    const record=addRun(method,scenario,base,cand,weights,output,'');
    renderResult(record); switchView('simulator'); document.querySelector('.result-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
    showToast(method==='rank'?`Screened ${output.results.length} candidate designs.`:'Comparison saved to the experiment log.');
  }
  $('run-simulation')?.addEventListener('click',runSimulation);
  $('open-sim-inputs')?.addEventListener('click',()=>{
    const controls=document.querySelector('.advanced-controls');
    if(controls){controls.open=true;controls.scrollIntoView({behavior:'smooth',block:'start'});}
  });
  function nextIterationNumber(){
    const savedCounter=Number(state.iterationCounter)||0;
    const previousCounter=state.runs.reduce((max,run)=>Math.max(max,Number(run.iteration)||Number(run.number)||0),0);
    state.iterationCounter=Math.max(savedCounter,previousCounter)+1;
    persist();
    return state.iterationCounter;
  }
  function compositionScreenChange(iteration,aiResearch){
    return {parameter:'material-stack candidates',label:aiResearch?'source-linked candidate recipes compared':'published material recipe calculated',method:'composition-screen',iteration};
  }
  function hasNewMaterialCandidate(candidates){
    const normalize=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
    const specificRecipe=value=>{const recipe=normalize(value);return recipe.length>18&&!/(unspecified|not reported|not specified|unknown|illustrative|details unavailable)/.test(recipe)?recipe:'';};
    const prior=state.runs.filter(run=>run.aiResearch&&run.trialChange?.method!=='one-factor sensitivity');
    if(!prior.length)return true;
    const priorDesigns=[];
    prior.forEach(run=>(run.results||[]).filter(result=>result.trialTemperature===25||result.trialTemperature==null).forEach(result=>{
      const name=normalize(result.name),recipe=specificRecipe(result.compositionDescription);
      if(name)priorDesigns.push({name,recipe});
    }));
    return candidates.some(candidate=>{
      const name=normalize(candidate.name),recipe=specificRecipe(candidate.compositionDescription);
      const alreadyScreened=priorDesigns.some(previous=>recipe&&previous.recipe?recipe===previous.recipe:name===previous.name);
      return !alreadyScreened;
    });
  }
  function runAutomaticSweep(aiResearch=null,options={}){
    const candidates=options.candidates||state.candidates;
    if(!candidates.length){showToast('No candidate values were available to calculate.');return;}
    if(weightTotal()!==100){showToast('In optional settings, make the three ranking weights add up to 100.');return;}
    getCandidateFromForm();
    const base=getBaseline(), baseScenario=getScenario(), weights=getWeights();
    const temperatures=[0,25,60], results=[];
    for(const temperature of temperatures){
      const scenario={...baseScenario,name:options.iteration?`Iteration ${String(options.iteration).padStart(3,'0')} · ${options.trialChange?.label||'candidate trial'} · ${temperature}°C`:`Automatic sweep · ${temperature}°C`,temperature};
      const baseResult=calcDesign(base,scenario);
      const group=candidates.map(candidate=>{
        const result=scoreCandidate(calcDesign(candidate,scenario),baseResult,weights,scenario.targetPower);
        return {...result,id:`${candidate.id}-trial-${temperature}`,sourceCandidateId:candidate.id,trialTemperature:temperature,scenario};
      }).sort((a,b)=>Number(b.meetsTarget)-Number(a.meetsTarget)||b.score-a.score);
      group.forEach((result,index)=>{result.rankAtTemperature=index+1;result.isTrialWinner=index===0&&result.meetsTarget;});
      results.push(...group);
    }
    const referenceGroup=results.filter(r=>r.trialTemperature===25);
    const winner=referenceGroup.find(r=>r.meetsTarget)||referenceGroup[0];
    const winnerCandidate=candidates.find(c=>c.id===winner.sourceCandidateId)||winner;
    const winnerBase=calcDesign(base,winner.scenario);
    const output={baseResult:winnerBase,results,winner,gaReduction:reduction(base.ga,winner.ga),geReduction:reduction(base.ge,winner.ge),powerDelta:winnerBase.eolW>0?(winner.eolW-winnerBase.eolW)/winnerBase.eolW*100:null};
    const record=addRun('rank',winner.scenario,base,winnerCandidate,weights,output,'');
    record.sweep=true;
    if(aiResearch) record.aiResearch=aiResearch;
    if(options.localExample) record.localExample=true;
    if(options.iteration){record.iteration=options.iteration;record.trialChange=options.trialChange;}
    record.winnerId=winner.id;
    record.winnerName=`${winner.name} at ${winner.trialTemperature}°C`;
    persist();renderLog();renderOverview();renderSimulatorHistory();renderResult(record);switchView('simulator');document.querySelector('.result-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
    showToast(`Run ${String(record.number).padStart(3,'0')} complete: ${candidates.length} candidates × ${temperatures.length} temperatures.`);
    return record;
  }
  function renderAiEvidence(research){
    const panel=$('ai-evidence-panel');
    if(!research){panel.classList.add('hidden');return;}
    panel.classList.remove('hidden');
    $('ai-research-summary').textContent=research.summary||'The connected AI provider searched for source-linked material properties and returned preliminary estimates.';
    $('ai-disclaimer').textContent=research.disclaimer||'AI estimates must be verified before research use.';
    const sources=Array.isArray(research.sources)?research.sources:[];
    $('ai-sources-list').innerHTML=sources.length?sources.map(s=>`<a href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title||s.url)} ↗</a>${s.use?`<small>${escapeHtml(s.use)}</small>`:''}`).join(''):'<span>No source links were returned. Treat the generated properties as unverified estimates.</span>';
  }
  function renderGlossaryDataset(baseline,candidates){
    const rows=[baseline,...candidates];
    $('glossary-design-rows').innerHTML=rows.map(d=>`<tr><td>${escapeHtml(d.name)}</td><td>${escapeHtml(d.compositionDescription||'Not reported / unspecified')}</td><td>${fmt(d.eff,1)}%</td><td>${fmt(d.coeff,3)}%/°C</td><td>${fmt(d.mass,2)} kg/m²</td><td>${fmt(d.ga,1)}</td><td>${fmt(d.ge,1)}</td><td>${fmt(d.retention,1)}%</td><td>${Number.isFinite(d.confidencePct)?`${fmt(d.confidencePct,0)}%`:'—'}</td><td>${escapeHtml(d.evidenceNote||'Illustrative demo placeholder; not a validated measurement.')}${Array.isArray(d.sourceUrls)&&d.sourceUrls.length?`<div class="glossary-sources">${d.sourceUrls.map((u,i)=>`<a href="${escapeHtml(u)}" target="_blank" rel="noopener">Source ${i+1} ↗</a>`).join('')}</div>`:''}</td></tr>`).join('');
  }
  async function checkAIConnection(){
    const status=$('ai-connection-status');
    const setup=$('ai-setup-panel');
    if(location.protocol==='file:'){
      status.classList.remove('connected');
      status.textContent='Downloaded-file view · example calculations work locally; live AI research needs the server and API key.';
      if(setup)setup.hidden=false;
      return;
    }
    try{
      const response=await fetch('/api/status');
      if(!response.ok)throw new Error('Local AI server is unavailable.');
      const data=await response.json();
      status.classList.toggle('connected',data.configured);
      status.textContent=data.configured?`AI ready · ${data.provider||'AI'} · ${data.model} · research search available`:'No AI API key configured · local example calculations are still available.';
      if(setup)setup.hidden=Boolean(data.configured);
    }catch{
      status.classList.remove('connected');
      status.textContent='AI server not detected · local example calculations are still available.';
      if(setup)setup.hidden=false;
    }
  }
  let simulatorProgressTimer=null;
  function setSimulatorProgress(stage,message,{complete=false,skipResearch=false}={}){
    const panel=$('sim-run-progress'); if(!panel)return;
    clearTimeout(simulatorProgressTimer);
    panel.hidden=false;
    panel.classList.toggle('is-complete',complete);
    const order=['connect','research','calculate'];
    const activeIndex=order.indexOf(stage);
    panel.querySelectorAll('[data-progress-step]').forEach(step=>{
      const key=step.dataset.progressStep,index=order.indexOf(key);
      step.classList.toggle('is-active',!complete&&key===stage);
      step.classList.toggle('is-complete',complete||(index>=0&&index<activeIndex));
      step.classList.toggle('is-skipped',skipResearch&&key==='research');
    });
    $('sim-run-progress-message').textContent=message;
    if(complete)simulatorProgressTimer=setTimeout(()=>{panel.hidden=true;},7000);
  }
  function yieldToPaint(){return new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));}
  function runPublishedRecipeExample(){
    const source='https://pmc.ncbi.nlm.nih.gov/articles/PMC13418752/';
    const recipe={
      id:'paper-perovskite-psilicon-172',
      name:'1.72 eV perovskite / p-type silicon tandem (published recipe)',
      compositionDescription:'Perovskite top absorber: Cs₀.₂₂FA₀.₇₈Pb(I₀.₈Br₀.₂)₃, with 5% MAPbCl₃ and 3% PbCl₂ added to the precursor and [Bcmim]Cl stabilizing additive; 100 μm p-type silicon heterojunction bottom cell. The reported multilayer stack also includes IWO, Ph-4PACz, C₆₀, SnOₓ, ITO, Ag and MgFₓ.',
      eff:27.49,coeff:0,mass:0.2370237,ga:0,ge:0,retention:80,evidence:'literature',
      evidenceNote:'Lower-bound areal-mass subtotal from reported silicon, ITO, SnOx, C60, perovskite and SAM layers. Other device layers are omitted, so specific power is an upper-bound estimate rather than complete-cell W/kg.',
      source,sourceUrls:[source],protonRetention:93,confidencePct:100,locked:true
    };
    const areaM2=12.56/10000;
    const bolW=1353*areaM2*(27.49/100);
    recipe.protonOutputW=bolW*.93;
    const scenario={name:'Published AM0 + irradiation test conditions',mission:'Paper test case (not an orbit mission)',missionProfile:'paper-test',years:0,sunDistanceAU:1,irradiance:1353,eclipsePct:0,areaCm2:12.56,temperature:25,targetPower:0};
    const massKg=recipe.mass*areaM2;
    const electronOutputW=bolW*.80;
    const result={...recipe,id:recipe.id,areaM2,temperatureFactor:1,effAtTemp:27.49,bolW,eolW:electronOutputW,averageEolW:electronOutputW,massKg,specificPower:electronOutputW/massKg,averageSpecificPower:recipe.protonOutputW/massKg,degradation:20,protonOutputW:recipe.protonOutputW,protonRetention:93,meetsTarget:true,score:null};
    const base={...recipe,id:'paper-bol-reference',name:'Same published cell · beginning of life',retention:100,ga:0,ge:0};
    const baseResult={...result,...base,eolW:bolW,averageEolW:bolW,retention:100};
    const output={baseResult,results:[result],winner:result,gaReduction:null,geReduction:null,powerDelta:null,paperBased:true};
    const record=addRun('paper-based',scenario,base,recipe,{power:0,material:0,mass:0},output,'');
    record.paperBased=true;record.paperStudyId='electron-mix';record.iteration=record.number;state.iterationCounter=Math.max(Number(state.iterationCounter)||0,record.iteration);
    // This is a real composition comparison reported by the source paper: bromide
    // fraction changes from 15% to 20% (iodide 85% to 80%). The paper reports
    // retention for both variants, but only the 1.72 eV variant's matching AM0
    // efficiency, so compare radiation retention on a normalized 1 W basis.
    record.paperVariants=[
      {name:'1.68 eV perovskite / p-Si',formula:'Cs₀.₂₂FA₀.₇₈Pb(I₀.₈₅Br₀.₁₅)₃',iodidePct:85,bromidePct:15,electronRetentionPct:73,reportedEfficiencyPct:null},
      {name:'1.72 eV perovskite / p-Si',formula:'Cs₀.₂₂FA₀.₇₈Pb(I₀.₈Br₀.₂)₃',iodidePct:80,bromidePct:20,electronRetentionPct:80,reportedEfficiencyPct:27.49,bolW,electronOutputW,protonOutputW:recipe.protonOutputW}
    ];
    record.paperMixDelta={iodidePercentagePoints:-5,bromidePercentagePoints:5,retentionPercentagePoints:7,normalizedOutputAt1W:{lower:.73,higher:.80,delta:.07,relativePct:(.80-.73)/.73*100}};
    record.trialChange={parameter:'published material composition',label:'Calculated the reported 1.72 eV perovskite / p-Si recipe; no new blend was synthesized',method:'paper-recipe-calculation'};
    record.aiResearch={summary:'Offline paper-based calculation using the reported composition, certified AM0 efficiency, and the two reported radiation-exposure retention measurements.',disclaimer:'These radiation values apply only to the specified laboratory exposures. They are not mission-specific radiation predictions.',sources:[{title:'Radiation-resilient monolithic wide-bandgap perovskite/p-type heterojunction silicon tandem solar cells for space photovoltaics',url:source,use:'Composition, AM0 efficiency, test area, electron/proton retention, layer dimensions and densities.'},{title:'NIST silicon density standard',url:'https://tsapps.nist.gov/srmext/certificates/archives/1840.pdf',use:'Crystalline silicon density used for the 100 μm substrate mass subtotal.'}]};
    record.winnerId=result.id;record.winnerName=recipe.name;persist();renderLog();renderOverview();renderSimulatorHistory();renderResult(record);switchView('simulator');
    document.querySelector('.result-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
    return record;
  }
  function runPublishedStackStudy(studyId){
    const isCigs=studyId==='cigs-vs-shj';
    const source=isCigs?'https://pmc.ncbi.nlm.nih.gov/articles/PMC7238692/':'https://onlinelibrary.wiley.com/doi/10.1002/aenm.202102246';
    const title=isCigs?'Bottom-cell material swap: CIGS vs silicon heterojunction':'All-perovskite tandem vs III–V on germanium';
    const scenario={name:title,mission:'Published proton-irradiation test (not an orbit mission)',missionProfile:'paper-test',years:0,sunDistanceAU:1,irradiance:1350,eclipsePct:0,areaCm2:1,temperature:25,targetPower:0};
    const rows=isCigs?[
      {id:'perovskite-cigs',name:'Perovskite / CIGS tandem',compositionDescription:'Top: Cs₀.₀₅(MA₀.₁₇FA₀.₈₃)₀.₉₅Pb(I₀.₈₃Br₀.₁₇)₃ (1.62 eV). Bottom absorber: Cu(In,Ga)Se₂ (CIGS).',formula:'Cs₀.₀₅(MA₀.₁₇FA₀.₈₃)₀.₉₅Pb(I₀.₈₃Br₀.₁₇)₃ / Cu(In,Ga)Se₂',before:202,after:173},
      {id:'perovskite-shj',name:'Perovskite / silicon heterojunction tandem',compositionDescription:'Same reported 1.62 eV triple-cation perovskite top absorber; bottom cell changed to crystalline-silicon heterojunction (SHJ).',formula:'Cs₀.₀₅(MA₀.₁₇FA₀.₈₃)₀.₉₅Pb(I₀.₈₃Br₀.₁₇)₃ / c-Si SHJ',before:257,after:4}
    ]:[
      {id:'all-perovskite-2j',name:'All-perovskite 2-junction tandem',compositionDescription:'Top absorber: FA₀.₆Cs₀.₃DMA₀.₁PbI₂.₄Br₀.₆ (1.73 eV). Bottom absorber: FA₀.₇₅Cs₀.₂₅Sn₀.₅Pb₀.₅I₃ (1.27 eV).',formula:'FA₀.₆Cs₀.₃DMA₀.₁PbI₂.₄Br₀.₆ / FA₀.₇₅Cs₀.₂₅Sn₀.₅Pb₀.₅I₃',retention:94,relation:'at least'},
      {id:'iiiv-ge-3j',name:'Commercial III–V 3-junction on Ge',compositionDescription:'Commercial space photovoltaic reference using III–V multijunction absorbers on a germanium substrate; exact proprietary layer recipe is not given in the comparison.',formula:'III–V multijunction / Ge substrate (commercial reference)',retention:78,relation:'less than'}
    ];
    const results=rows.map(row=>{
      const retention=isCigs?(row.after/row.before*100):row.retention;
      return {...row,eff:NaN,coeff:NaN,mass:NaN,massKg:NaN,ga:NaN,ge:NaN,retention,
        bolW:isCigs?row.before:1,eolW:isCigs?row.after:retention/100,
        averageEolW:isCigs?row.after:retention/100,specificPower:NaN,averageSpecificPower:NaN,
        meetsTarget:true,score:null,evidence:'literature',source,sourceUrls:[source]};
    });
    const winner=isCigs?results[0]:results[0];
    const base={id:'paper-comparison-start',name:isCigs?'CIGS tandem before test':'Normalized 1 W starting output',eff:NaN,coeff:NaN,mass:NaN,ga:NaN,ge:NaN,retention:100};
    const baseResult={...winner,id:base.id,name:base.name,bolW:isCigs?202:1,eolW:isCigs?202:1,averageEolW:isCigs?202:1};
    const output={baseResult,results,winner,gaReduction:null,geReduction:null,powerDelta:null,paperBased:true};
    const record=addRun('paper-based',scenario,base,winner,{power:0,material:0,mass:0},output,'');
    record.paperBased=true;record.paperStudyId=studyId;record.paperRows=rows;record.paperTest=isCigs?{particle:'68 MeV protons',fluence:'2 × 10¹² p⁺/cm²',condition:'Same exposure for both bottom-cell architectures'}:{particle:'68 MeV protons',fluence:'1 × 10¹³ p⁺/cm²',condition:'Same exposure for both tandem references'};
    record.paperSource=source;record.iteration=record.number;record.trialChange={parameter:isCigs?'bottom-cell absorber':'tandem material architecture',label:isCigs?'Compared CIGS and silicon heterojunction bottom cells under the same proton test':'Compared all-perovskite tandem with commercial III–V / Ge under the same proton test',method:'published-stack-comparison'};
    record.aiResearch={summary:'Recalculation of values reported by a published radiation test; no new composition was synthesized or predicted.',disclaimer:'The compared devices and proton exposure are specific to the cited laboratory study. They are not a spacecraft lifetime forecast.',sources:[{title:isCigs?'Proton Radiation Hardness of Perovskite Tandem Photovoltaics':'Proton-Radiation Tolerant All-Perovskite Multijunction Solar Cells',url:source,use:'Material stack, exposure conditions and reported output or retention values.'}]};
    record.winnerId=winner.id;record.winnerName=winner.name;persist();renderLog();renderOverview();renderSimulatorHistory();renderResult(record);switchView('simulator');document.querySelector('.result-panel')?.scrollIntoView({behavior:'smooth',block:'start'});
    return record;
  }
  async function runPublishedStudy(){
    const buttons=[...document.querySelectorAll('[data-run-ai]'),$('run-ai-sweep')];
    buttons.forEach(b=>{if(b){b.disabled=true;b.setAttribute('aria-busy','true');if(!b.dataset.originalLabel)b.dataset.originalLabel=b.textContent;b.textContent='Calculating next paper study…';}});
    const status=$('ai-connection-status');
    if(status){status.textContent='Published paper data ready · no API key required for these calculations.';status.classList.add('connected');}
    setSimulatorProgress('connect','Loading the next verified material study…',{skipResearch:true});
    await yieldToPaint();
    setSimulatorProgress('calculate','Calculating the paper-reported material comparison under its own test conditions…',{skipResearch:true});
    await yieldToPaint();
    const completed=new Set(state.runs.map(r=>r.paperStudyId).filter(Boolean));
    if(state.runs.some(r=>r.paperBased&&r.paperVariants?.length))completed.add('electron-mix');
    const next=['electron-mix','cigs-vs-shj','all-perovskite-vs-iiiv'].find(id=>!completed.has(id));
    let record=null;
    if(next==='electron-mix')record=runPublishedRecipeExample();
    else if(next)record=runPublishedStackStudy(next);
    setSimulatorProgress('calculate',record?`${record.trialChange?.label||'Published recipe comparison'} saved as Run ${String(record.number).padStart(3,'0')}.`: 'All three currently verified paper studies have been run. No new trial was created; add another matched research paper to extend the sequence.',{complete:true,skipResearch:true});
    if(record)showToast(`Research iteration ${record.paperStudyId} calculated and saved.`);else{if(status)status.textContent='All verified paper iterations are complete · add another source-backed study to continue.';showToast('All verified paper iterations are complete.');}
    buttons.forEach(b=>{if(b){b.disabled=false;b.removeAttribute('aria-busy');b.textContent=b.dataset.originalLabel||'Run next research iteration';}});
  }
  async function runAiResearchSweep(){
    const buttons=[...document.querySelectorAll('[data-run-ai]'),$('run-ai-sweep')];
    buttons.forEach(b=>{if(b){b.disabled=true;b.setAttribute('aria-busy','true');if(!b.dataset.originalLabel)b.dataset.originalLabel=b.textContent;b.textContent='Checking AI access…';}});
    const status=$('ai-connection-status'),setup=$('ai-setup-panel');
    setSimulatorProgress('connect','Checking the AI connection…');
    const iteration=nextIterationNumber();
    let localRunMade=false;
    const runIteration=(seedCandidates,options={})=>{
      const newMaterialFound=Boolean(options.aiResearch)&&hasNewMaterialCandidate(seedCandidates);
      const candidates=seedCandidates;
      const trialChange=compositionScreenChange(iteration,Boolean(options.aiResearch));
      if(options.aiResearch&&!newMaterialFound)$('ai-connection-status').textContent='No new source-supported recipe was identified. Recalculating the published candidates as-is; no composition or efficiency was changed.';
      renderGlossaryDataset(getBaseline(),candidates);
      return runAutomaticSweep(options.aiResearch||null,{candidates,iteration,trialChange,localExample:Boolean(options.localExample),noNewMaterial:options.aiResearch&&!newMaterialFound});
    };
    const runLocalExample=async(message)=>{
      status.classList.remove('connected');
      status.textContent=message;
      if(setup)setup.hidden=false;
      setSimulatorProgress('calculate','AI is unavailable; calculating a named recipe from published research.',{skipResearch:true});
      await yieldToPaint();
      const record=runPublishedRecipeExample();
      localRunMade=Boolean(record);
      setSimulatorProgress('calculate',record?`Published recipe output saved as Run ${String(record.number).padStart(3,'0')}.`:'The paper calculation could not be saved.',{complete:true,skipResearch:true});
      if(record)showToast('Published material recipe calculated and saved.');
    };
    status.textContent='Checking for AI research access…';
    try{
      if(location.protocol==='file:'){
        await runLocalExample('AI research is unavailable in this downloaded-file view. Calculating a sourced material recipe from a published paper.');
        return;
      }
      const connection=await fetch('/api/status');
      const config=connection.ok?await connection.json():{configured:false};
      if(!config.configured){
        await runLocalExample('No AI API key is configured. Calculating a sourced material recipe from a published paper.');
        return;
      }
      buttons.forEach(b=>{if(b)b.textContent='Searching research sources…';});
      setSimulatorProgress('research','Searching research sources and collecting candidate evidence.');
      $('ai-connection-status').textContent='The connected AI provider is searching research sources for candidate recipes and properties. This can take a little while.';
      const previousCompositions=[...new Set(state.runs.slice(0,4).flatMap(run=>(run.results||[]).map(result=>result.compositionDescription).filter(Boolean)))].slice(0,12);
      const response=await fetch('/api/ai-screen',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({iteration,previousCompositions})});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||`AI request failed (${response.status}).`);
      if(!payload.baseline||!Array.isArray(payload.candidates)||payload.candidates.length<3)throw new Error('The AI response was missing required material values. Try again.');
      const mapDesign=(d,index)=>({
        id:d.id||`ai-candidate-${index+1}`,name:d.name,compositionDescription:d.compositionDescription||'Composition details were not found in the returned sources.',eff:Number(d.efficiencyPct),coeff:Number(d.tempCoeffPctPerC),mass:Number(d.arealMassKgM2),ga:Number(d.gaIndex),ge:Number(d.geIndex),retention:Number(d.eolRetentionPct),evidence:'ai-estimate',source:(d.sourceUrls||[]).join(' · '),sourceUrls:d.sourceUrls||[],evidenceNote:d.evidenceNote||'AI estimate',confidencePct:Number(d.confidencePct),locked:false
      });
      const baseline=mapDesign({...payload.baseline,id:'ai-reference'},-1);
      const candidates=payload.candidates.map(mapDesign);
      const designs=[baseline,...candidates];
      if(designs.some(d=>![d.eff,d.coeff,d.mass,d.ga,d.ge,d.retention,d.confidencePct].every(Number.isFinite)))throw new Error('The AI returned incomplete numeric values. Try another sweep.');
      $('baseline-name').value=baseline.name;$('baseline-eff').value=baseline.eff;$('baseline-temp-coeff').value=baseline.coeff;$('baseline-mass').value=baseline.mass;$('baseline-ga').value=100;$('baseline-ge').value=100;$('baseline-retention').value=baseline.retention;
      state.baselineCompositionDescription=baseline.compositionDescription;
      state.candidates=candidates;state.selectedCandidate=candidates[0].id;setMode('rank');populateCandidateSelect();
      renderGlossaryDataset({...baseline,ga:100,ge:100},candidates);persist();
      const research={summary:payload.summary,sources:payload.sources||[],disclaimer:payload.disclaimer,provider:payload.provider,model:payload.model,generatedAt:payload.generatedAt};
      $('ai-connection-status').textContent=`AI research complete · ${candidates.length} candidates found · values loaded into the simulator`;
      $('ai-connection-status').classList.add('connected');
      setSimulatorProgress('calculate',`Calculating ${candidates.length} candidates across three temperature points…`);
      await yieldToPaint();
      const record=runIteration(candidates,{aiResearch:research});
      setSimulatorProgress('calculate',record?`AI results saved as Run ${String(record.number).padStart(3,'0')}.`:'The calculation could not be saved.',{complete:true});
    }catch(error){
      if(!localRunMade){
        await runLocalExample(`AI research could not connect (${error.message||'service unavailable'}). Calculating the published paper recipe instead.`);
        if(setup)setup.scrollIntoView({behavior:'smooth',block:'nearest'});
      }
    }finally{
      buttons.forEach(b=>{if(b){b.disabled=false;b.removeAttribute('aria-busy');b.textContent=b.dataset.originalLabel||'✳ Find candidates and run';}});
    }
  }
  $('run-ai-sweep').addEventListener('click',runPublishedStudy);
  $('candidate-select').addEventListener('change',()=>{});

  // Candidate library editing
  function openCandidateDialog(candidate=null){
    $('candidate-form').reset(); $('candidate-id').value=candidate?.id||'';
    $('dialog-title').textContent=candidate?'Edit candidate':'Add a candidate';
    $('form-candidate-name').value=candidate?.name||'';
    $('form-candidate-eff').value=candidate?.eff??24;
    $('form-candidate-coeff').value=candidate?.coeff??-0.05;
    $('form-candidate-mass').value=candidate?.mass??1.5;
    $('form-candidate-ga').value=candidate?.ga??0;
    $('form-candidate-ge').value=candidate?.ge??0;
    $('form-candidate-retention').value=candidate?.retention??75;
    $('form-candidate-source').value=candidate?.source||'';
    $('candidate-dialog').showModal();
  }
  $('add-candidate').addEventListener('click',()=>openCandidateDialog());
  $('edit-candidate').addEventListener('click',()=>openCandidateDialog(selectedCandidate()));
  $('candidate-form').addEventListener('submit',e=>{
    e.preventDefault();
    const id=$('candidate-id').value||`user-${Date.now()}`;
    const candidate={id,name:$('form-candidate-name').value.trim(),eff:Number($('form-candidate-eff').value),coeff:Number($('form-candidate-coeff').value),mass:Number($('form-candidate-mass').value),ga:Number($('form-candidate-ga').value),ge:Number($('form-candidate-ge').value),retention:Number($('form-candidate-retention').value),evidence:'literature',source:$('form-candidate-source').value.trim()||'User-entered candidate'};
    const idx=state.candidates.findIndex(c=>c.id===id); if(idx>=0)state.candidates[idx]={...state.candidates[idx],...candidate};else state.candidates.push(candidate);
    state.selectedCandidate=id; persist(); populateCandidateSelect(); $('candidate-dialog').close(); showToast(idx>=0?'Candidate updated.':'Candidate added.');
  });
  $('candidate-dialog').addEventListener('click',e=>{if(e.target===$('candidate-dialog'))$('candidate-dialog').close();});

  function savedRunTitle(record){
    if(record.paperStudyId==='electron-mix')return `RUN ${String(record.number).padStart(3,'0')} — Perovskite bromide / iodide mix · electron-radiation test`;
    if(record.paperStudyId==='cigs-vs-shj')return `RUN ${String(record.number).padStart(3,'0')} — CIGS vs silicon bottom cell · proton test`;
    if(record.paperStudyId==='all-perovskite-vs-iiiv')return `RUN ${String(record.number).padStart(3,'0')} — All-perovskite vs III–V/Ge · proton test`;
    const scenario=record.scenario||{};
    const number=String(record.number||1).padStart(3,'0');
    const storedName=String(scenario.name||'Experiment');
    const base=storedName.replace(/\s·\s[^·]+\s·\s[^·]+\s·\sRun\s\d{3}$/,'');
    const mission=String(scenario.mission||'Custom').split('—')[0].trim();
    const candidate=record.candidateSnapshot?.name||record.winnerName||record.results.find(x=>x.id===record.winnerId)?.name||'candidate';
    const conditions=[];
    if(Number.isFinite(scenario.years))conditions.push(`${fmt(scenario.years,1)} yr`);
    if(Number.isFinite(scenario.sunDistanceAU))conditions.push(`${fmt(scenario.sunDistanceAU,2)} AU`);
    if(Number.isFinite(scenario.eclipsePct))conditions.push(`${fmt(scenario.eclipsePct,1)}% eclipse`);
    if(Number.isFinite(scenario.temperature))conditions.push(`${fmt(scenario.temperature,1)}°C`);
    return `RUN ${number} — ${base} · ${mission} · ${conditions.join(' · ')} · ${candidate}`;
  }
  function nextIterationSuggestion(record){
    if(record.trialChange?.method==='one-factor sensitivity')return 'No material recipe was changed in this run. Search for a distinct, source-supported composition before describing a result as a new material trial.';
    if(record.paperBased)return 'Find another paper with an exact recipe and matching AM0 and radiation test conditions before making a head-to-head comparison.';
    if(record.noNewMaterial)return 'No new material recipe was identified. The existing source-linked recipes were recalculated unchanged; search again before claiming a composition improvement.';
    if(record.aiResearch)return 'The next run searches for a distinct source-reported recipe. If none is found, the simulator reports that instead of creating a synthetic composition or efficiency change.';
    if(record.trialChange?.method==='composition-screen')return 'This run compares the saved source-linked cell-stack examples. It does not invent a new element mixture; connect AI research to search for source-backed alternatives.';
    return 'Keep the mission assumptions fixed and compare one cited candidate property at a time; verify the source and test conditions before interpreting the difference.';
  }
  function renderRunConclusion(record){
    if(record.paperBased){
      const winner=record.results.find(x=>x.id===record.winnerId)||record.results[0];
      if(record.paperStudyId==='cigs-vs-shj'){
        const [cigs,shj]=record.paperRows;
        const retentionGap=cigs.after/cigs.before*100-shj.after/shj.before*100;
        return `<div class="run-conclusion"><div class="eyebrow">PUBLISHED PAPER · BOTTOM-CELL MATERIAL SWAP</div><b>Conclusion in words</b><p class="conclusion-positive-summary"><strong>Positive result in this proton test:</strong> the CIGS design retained ${fmt(cigs.after/cigs.before*100,1)}% of its starting output, compared with ${fmt(shj.after/shj.before*100,1)}% for the silicon heterojunction design — a ${fmt(retentionGap,1)} percentage-point retention advantage for CIGS under these exact test conditions.</p><p><strong>What changed:</strong> the paper kept the perovskite top cell the same and compared a CIGS bottom cell with a silicon heterojunction (SHJ) bottom cell. The top-cell element mixture did not change.</p><p><strong>What the paper measured:</strong> after the same ${escapeHtml(record.paperTest.particle)} exposure (${escapeHtml(record.paperTest.fluence)}), CIGS output changed from ${cigs.before} to ${cigs.after} W/m². SHJ changed from ${shj.before} to ${shj.after} W/m². The two designs had different starting outputs, so retention is the clearer comparison.</p><p>This is a favorable result for CIGS in this particular test; it does not prove CIGS is universally better or predict mission lifetime.</p><p><a href="${record.paperSource}" target="_blank" rel="noopener">Open the research paper ↗</a></p></div>`;
      }
      if(record.paperStudyId==='all-perovskite-vs-iiiv'){
        return `<div class="run-conclusion"><div class="eyebrow">PUBLISHED PAPER · TANDEM STACK COMPARISON</div><b>Conclusion in words</b><p class="conclusion-positive-summary"><strong>Positive radiation-retention result:</strong> the all-perovskite design retained at least 94%, while the III–V/Ge reference retained less than 78% — an advantage of at least 16 percentage points in this reported proton test. From equal 1 W starts, that is ≥0.94 W versus &lt;0.78 W remaining.</p><p><strong>What changed:</strong> an all-perovskite two-junction tandem was compared with a commercial III–V three-junction cell on germanium. The paper reports the perovskite absorber formulas, but not a complete proprietary recipe for the commercial reference.</p><p><strong>What the paper measured:</strong> after the same ${escapeHtml(record.paperTest.particle)} exposure (${escapeHtml(record.paperTest.fluence)}), the all-perovskite design retained at least 94%. The commercial III–V/Ge reference degraded by more than 22%, retaining less than 78%.</p><p>Matched full-cell mass data are not available here, so the simulator does not name a mass or W/kg winner. This is a favorable result for radiation retention in this laboratory test, not proof of flight performance.</p><p><a href="${record.paperSource}" target="_blank" rel="noopener">Open the research paper ↗</a></p></div>`;
      }
      const lower=record.paperVariants?.[0], higher=record.paperVariants?.[1], delta=record.paperMixDelta;
      const actualMix=lower&&higher?`<p class="conclusion-positive-summary"><strong>Positive result in the electron test:</strong> the recipe with 20% bromide retained about 80% of its output, compared with 73% for the 15% bromide recipe — an increase of 7 percentage points in this reported test.</p><p><strong>Real material change compared in the paper:</strong> the lower-bandgap recipe uses 15% bromide / 85% iodide. The higher-bandgap recipe uses 20% bromide / 80% iodide. So the mixture shifts by <strong>+5 percentage points bromide</strong> and <strong>−5 points iodide</strong>; this is a real reported composition comparison, not an invented AI recipe.</p><p><strong>Radiation result on the same 1 W starting-power basis:</strong> after the paper’s 1 MeV electron exposure, the 15% bromide variant retains 0.73 W, while the 20% bromide variant retains about 0.80 W (about ${fmt(delta?.relativePct,1)}% more remaining output relative to 0.73 W). The paper does not report a matched AM0 efficiency for the 1.68 eV variant, so the site does not invent its absolute watt output.</p>`:'';
      return `<div class="run-conclusion"><div class="eyebrow">PUBLISHED RECIPE · REAL COMPOSITION COMPARISON</div><b>Conclusion in words</b>${actualMix}<p><strong>Calculated output for the measured 1.72 eV recipe:</strong> the paper reports 27.49% certified AM0 efficiency for a 12.56 cm² cell. At 1,353 W/m², calculated beginning-of-life output is ${fmt(winner?.bolW,5)} W. The reported electron test leaves about 80% (${fmt(winner?.eolW,5)} W); the separate proton test leaves 93% (${fmt(winner?.protonOutputW,5)} W).</p><p><strong>Weight estimate:</strong> measured layer data yield a partial-stack mass floor of ${fmt(winner?.massKg,6)} kg for this area. The matching ${fmt(winner?.specificPower,1)} W/kg is an upper bound because not every layer is included.</p><p class="conclusion-caveat">The two compositions were studied in the paper; this simulator recalculates their reported results and does not synthesize them. Electron and proton exposures are separate lab tests, not a spacecraft lifetime prediction. Temperature extrapolation is unavailable because a comparable coefficient is not reported.</p><p><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC13418752/" target="_blank" rel="noopener">Open the research paper ↗</a> · <a href="https://tsapps.nist.gov/srmext/certificates/archives/1840.pdf" target="_blank" rel="noopener">Open the NIST silicon density standard ↗</a></p></div>`;
    }
    const winner=record.results.find(x=>x.id===record.winnerId)||record.results[0];
    const target=Number(record.scenario?.targetPower)||0;
    const currentNo=Number(record.number)||0;
    const previous=state.runs.filter(r=>(Number(r.number)||0)<currentNo).sort((a,b)=>(Number(b.number)||0)-(Number(a.number)||0))[0];
    if(!winner)return '<div class="run-conclusion"><b>Conclusion in words</b><p>This run does not contain enough saved output data to create a written summary.</p></div>';
    const powerStatus=winner.meetsTarget===true||winner.eolW>=target?`It meets the saved target of ${fmt(target,2)} W.`:`It is below the saved target of ${fmt(target,2)} W.`;
    const currentIntro=`${escapeHtml(winner.name)} is estimated to deliver ${fmt(winner.eolW,3)} W sunlit EOL and ${fmt(winner.averageEolW??winner.eolW*(1-(record.scenario?.eclipsePct||0)/100),3)} W mission-average EOL. ${powerStatus}`;
    const trialNote=record.trialChange?.method==='one-factor sensitivity'&&record.trialChange?.label?`<p class="conclusion-candidate-change"><b>Iteration tested:</b> ${escapeHtml(record.trialChange.label)}. This is a hypothetical sensitivity adjustment used to show how the equation responds; it is not a measured or paper-reported material value.</p>`:'';
    if(!previous){
      const base=record.baseResult||{};
      const powerVsBase=Number.isFinite(base.eolW)&&base.eolW>0?` That is ${fmt(winner.eolW-base.eolW,3)} W (${fmt((winner.eolW-base.eolW)/base.eolW*100,1)}%) versus the reference cell in this run.`:'';
      const baselineSummary=describeDesignChanges(base,winner,base.massKg,winner.massKg).join(' ');
      return `<div class="run-conclusion"><div class="eyebrow">AUTOMATIC COMPARISON · NUMERIC SUMMARY</div><b>Conclusion in words</b><p class="conclusion-strong-summary">Against the reference cell: ${escapeHtml(baselineSummary)}</p><p>${currentIntro}${powerVsBase}</p>${trialNote}<p class="conclusion-interpretation">This is the starting comparison for this experiment. Review the cited inputs and conditions before treating the differences as material improvements.</p><p class="next-iteration-note"><b>Next iteration:</b> ${escapeHtml(nextIterationSuggestion(record))}</p><small>Generated from saved calculator values; it does not verify the inputs against a paper or predict flight performance.</small></div>`;
    }
    const priorWinner=previous.results.find(x=>x.id===previous.winnerId)||previous.results[0];
    if(!priorWinner)return `<div class="run-conclusion"><div class="eyebrow">AUTOMATIC COMPARISON · NUMERIC SUMMARY</div><b>Conclusion in words</b><p>${currentIntro}</p><p class="conclusion-interpretation">The earlier record has no readable output, so a run-to-run comparison cannot be made.</p></div>`;
    const priorNo=String(previous.number||'').padStart(3,'0');
    const runLabel=`Run ${priorNo} (${escapeHtml(priorWinner.name)})`;
    const deltaLine=(label,oldValue,newValue,unit,digits=3)=>{
      if(!Number.isFinite(oldValue)||!Number.isFinite(newValue))return '';
      const difference=newValue-oldValue;
      const sign=difference>=0?'+':'';
      const relative=oldValue!==0?` · ${sign}${fmt(difference/oldValue*100,1)}%` : '';
      return `<li><b>${label}:</b> ${fmt(oldValue,digits)} → ${fmt(newValue,digits)} ${unit} (${sign}${fmt(difference,digits)} ${unit}${relative})</li>`;
    };
    const currentAverage=winner.averageEolW??winner.eolW*(1-(record.scenario?.eclipsePct||0)/100);
    const priorAverage=priorWinner.averageEolW??priorWinner.eolW*(1-(previous.scenario?.eclipsePct||0)/100);
    const changes=[
      deltaLine('Sunlit EOL power',priorWinner.eolW,winner.eolW,'W'),
      deltaLine('Mission-average EOL power',priorAverage,currentAverage,'W'),
      deltaLine('Cell specific power',priorWinner.specificPower,winner.specificPower,'W/kg',2)
    ].filter(Boolean).join('');
    const material=[];
    for(const [label,key] of [['Ga reduction','gaReduction'],['Ge reduction','geReduction']]){
      const oldValue=priorWinner[key],newValue=winner[key];
      if(Number.isFinite(oldValue)&&Number.isFinite(newValue)){
        const d=newValue-oldValue,sign=d>=0?'+':'';
        material.push(`<li><b>${label} vs reference:</b> ${fmt(oldValue,1)}% → ${fmt(newValue,1)}% (${sign}${fmt(d,1)} percentage points)</li>`);
      }
    }
    const changedInputs=[];
    const compareInput=(label,key,digits=2,unit='')=>{
      const oldValue=previous.scenario?.[key],newValue=record.scenario?.[key];
      if(Number.isFinite(oldValue)&&Number.isFinite(newValue)&&Math.abs(oldValue-newValue)>1e-8)changedInputs.push(`${label} ${fmt(oldValue,digits)}${unit} → ${fmt(newValue,digits)}${unit}`);
    };
    if(previous.scenario?.missionProfile!==record.scenario?.missionProfile)changedInputs.push(`mission ${String(previous.scenario?.mission||'unknown').split('—')[0].trim()} → ${String(record.scenario?.mission||'unknown').split('—')[0].trim()}`);
    compareInput('duration','years',1,' yr');
    compareInput('Sun distance','sunDistanceAU',2,' AU');
    compareInput('eclipse','eclipsePct',1,'%');
    compareInput('cell area','areaCm2',1,' cm²');
    compareInput('solar input','irradiance',1,' W/m²');
    compareInput('temperature','temperature',1,'°C');
    compareInput('power target','targetPower',2,' W');
    const baselineKeys=[['efficiency','eff'],['areal mass','mass'],['Ga index','ga'],['Ge index','ge'],['retention','retention']];
    const changedBaseline=[];
    for(const [label,key] of baselineKeys){
      const oldValue=previous.baseline?.[key],newValue=record.baseline?.[key];
      if(Number.isFinite(oldValue)&&Number.isFinite(newValue)&&Math.abs(oldValue-newValue)>1e-8)changedBaseline.push(`${label} ${fmt(oldValue,2)} → ${fmt(newValue,2)}`);
    }
    const conditionsText=changedInputs.length||changedBaseline.length
      ? `<p class="conclusion-caveat"><b>Comparison caution:</b> ${changedInputs.length?`Mission settings changed: ${escapeHtml(changedInputs.join('; '))}. `:''}${changedBaseline.length?`Reference-cell settings also changed: ${escapeHtml(changedBaseline.join('; '))}. `:''}The output difference cannot be attributed to the candidate change alone.</p>`
      : `<p class="conclusion-caveat">The saved mission settings and reference-cell inputs match Run ${priorNo}, so this is a closer candidate-to-candidate comparison. It is still only as reliable as the entered source data.</p>`;
    const currentPass=winner.eolW>=target,priorPass=priorWinner.eolW>=Number(previous.scenario?.targetPower||0);
    const materialBetter=Number.isFinite(winner.materialScore)&&Number.isFinite(priorWinner.materialScore)&&winner.materialScore>priorWinner.materialScore+0.01;
    const powerBetter=winner.eolW>priorWinner.eolW+1e-8;
    const massBetter=winner.specificPower>priorWinner.specificPower+1e-8;
    let interpretation='The results are a trade-off across power, mass efficiency and material reduction; they do not establish one universally better design.';
    if(changedInputs.length||changedBaseline.length)interpretation='The outputs changed, but mission or reference settings changed too. This run does not isolate the candidate change; repeat it with those settings held constant to tell what the candidate itself changed.';
    else if(currentPass&&!priorPass)interpretation='Positive result: this iteration now meets the saved EOL power target.';
    else if(powerBetter&&massBetter&&(!Number.isFinite(winner.materialScore)||!Number.isFinite(priorWinner.materialScore)||materialBetter))interpretation='Positive result: estimated EOL power and specific power both improved, with no reduction in the material-reduction score.';
    else if(materialBetter&&!powerBetter)interpretation='Positive material-use result: the relative Ga/Ge reduction improved. Power did not increase, so this is a material-versus-power trade-off.';
    else if(!currentPass)interpretation='This iteration remains below its saved EOL power target; the material or mass gains do not remove that requirement gap.';
    const designSummary=describeDesignChanges(priorWinner,winner,priorWinner.massKg,winner.massKg).join(' ');
    const designChangeText=designSummary?`<p class="conclusion-strong-summary">${escapeHtml(designSummary)}</p>`:`<p class="conclusion-candidate-change">Efficiency, solar-cell mass and EOL retention are unchanged in the saved records.</p>`;
    return `<div class="run-conclusion"><div class="eyebrow">AUTOMATIC COMPARISON · NUMERIC SUMMARY</div><b>Conclusion in words</b><p>Compared with ${runLabel}, ${currentIntro}</p>${trialNote}${designChangeText}<ul class="conclusion-deltas">${changes}${material.join('')}</ul><p class="conclusion-interpretation">${interpretation}</p>${conditionsText}<p class="next-iteration-note"><b>Next iteration:</b> ${escapeHtml(nextIterationSuggestion(record))}</p><small>Generated from saved calculator values. “Improvement” refers only to these displayed metrics and target; it is not proof of material performance or a flight prediction.</small></div>`;
  }
  function renderLog(){
    const query=$('experiment-search')?.value.trim().toLowerCase()||'';
    const visibleRuns=state.runs.filter(r=>{
      if(!query)return true;
      const winner=r.results.find(x=>x.id===r.winnerId)||r.results[0];
      const searchable=[r.number,r.id,r.createdAt,savedRunTitle(r),r.scenario?.name,r.scenario?.mission,r.method,r.winnerName,r.candidateSnapshot?.name,r.notes,winner?.name,winner?.eolW,winner?.averageEolW,winner?.specificPower,JSON.stringify(r.results)].join(' ').toLowerCase();
      return searchable.includes(query);
    });
    $('log-count').textContent=query?`${visibleRuns.length} of ${state.runs.length} runs`:`${state.runs.length} ${state.runs.length===1?'experiment':'experiments'}`;
    const missionRuns=state.runs.filter(r=>!r.paperBased);
    const avg=missionRuns.length?missionRuns.reduce((s,r)=>{const w=r.results.find(x=>x.id===r.winnerId);return s+(w?.averageEolW??(w?.eolW||0)*(1-(r.scenario.eclipsePct||0)/100));},0)/missionRuns.length:0;
    $('log-summary').innerHTML=`<article class="metric-card"><div class="metric-top">TOTAL RUNS</div><strong>${state.runs.length}</strong><p>Saved in this browser</p></article><article class="metric-card"><div class="metric-top">${missionRuns.length?'MEAN MISSION-AVERAGE EOL':'MISSION-AVERAGE EOL'}</div><strong>${missionRuns.length?`${fmt(avg,2)} <small>W</small>`:'Not comparable'}</strong><p>${missionRuns.length?`Across ${missionRuns.length} mission-calculator run${missionRuns.length===1?'':'s'}`:'Paper studies use different laboratory units and test conditions.'}</p></article><article class="metric-card"><div class="metric-top">STUDY TYPES</div><strong>${new Set(state.runs.map(r=>r.paperStudyId||r.method)).size}</strong><p>Each paper comparison remains separate</p></article>`;
    if(!state.runs.length){$('run-log-list').innerHTML='<div class="empty-log">No saved experiments yet.<br>Run a comparison to save its inputs, calculations and conclusion.</div>';return;}
    if(!visibleRuns.length){$('run-log-list').innerHTML='<div class="empty-log">No saved experiments match that search. Try a run name, mission, candidate or result.</div>';return;}
    $('run-log-list').innerHTML=visibleRuns.map((r,i)=>{
      const winner=r.results.find(x=>x.id===r.winnerId)||r.results[0]; const date=new Date(r.createdAt);
      const outputGrid=r.paperBased
        ? `<div class="run-output-grid"><div class="run-output"><span>${r.paperStudyId==='cigs-vs-shj'?'BOTTOM-CELL COMPARISON':r.paperStudyId==='all-perovskite-vs-iiiv'?'TANDEM STACK COMPARISON':'PUBLISHED RECIPE'}</span><b>${escapeHtml(r.candidateSnapshot?.name||winner?.name)}</b></div><div class="run-output"><span>${r.paperStudyId==='cigs-vs-shj'?'CIGS AFTER PROTON TEST':r.paperStudyId==='all-perovskite-vs-iiiv'?'PEROVSKITE RETENTION':'AFTER ELECTRON TEST'}</span><b>${r.paperStudyId==='cigs-vs-shj'?`${fmt(winner?.eolW,0)} W/m²`:r.paperStudyId==='all-perovskite-vs-iiiv'?`≥ ${fmt(winner?.retention,0)}%`:`${fmt(winner?.eolW,5)} W`}</b></div><div class="run-output"><span>${r.paperStudyId==='cigs-vs-shj'?'SHJ AFTER PROTON TEST':r.paperStudyId==='all-perovskite-vs-iiiv'?'III–V / GE RETENTION':'AFTER PROTON TEST'}</span><b>${r.paperStudyId==='cigs-vs-shj'?`${fmt(r.paperRows?.[1]?.after,0)} W/m²`:r.paperStudyId==='all-perovskite-vs-iiiv'?`< ${fmt(r.paperRows?.[1]?.retention,0)}%`:`${fmt(winner?.protonOutputW,5)} W`}</b></div><div class="run-output"><span>${r.paperStudyId==='cigs-vs-shj'||r.paperStudyId==='all-perovskite-vs-iiiv'?'MASS / W PER KG':'PARTIAL MASS FLOOR'}</span><b>${r.paperStudyId==='cigs-vs-shj'||r.paperStudyId==='all-perovskite-vs-iiiv'?'Not reported':`${fmt(winner?.massKg,6)} kg`}</b></div></div>`
        : `<div class="run-output-grid"><div class="run-output"><span>REFERENCE WINNER</span><b>${escapeHtml(r.winnerName)}</b></div><div class="run-output"><span>SUNLIT EOL POWER</span><b>${fmt(winner?.eolW,3)} W</b></div><div class="run-output"><span>MISSION-AVERAGE EOL</span><b>${fmt(winner?.averageEolW??winner?.eolW*(1-(r.scenario.eclipsePct||0)/100),3)} W</b></div><div class="run-output"><span>MISSION</span><b>${escapeHtml(r.scenario.mission)}</b></div></div>`;
      return `<article class="run-card" data-run-id="${escapeHtml(r.id)}"><div class="run-card-head" role="button" tabindex="0"><strong>${escapeHtml(r.sweep?`${savedRunTitle(r)} · AUTO SWEEP`:savedRunTitle(r))}</strong><span class="run-meta">${escapeHtml(r.paperBased?'PUBLISHED PAPER':r.aiResearch?'AI RESEARCH':r.localExample?'LOCAL EXAMPLE':r.sweep?'AUTOMATIC SWEEP':r.method==='rank'?'RANKED SCREEN':'CLASSICAL')} · ${escapeHtml(date.toLocaleDateString())}</span><span class="run-expand">⌄</span></div><div class="run-card-body">${outputGrid}${renderRunConclusion(r)}<div class="log-result-table">${renderRunResultsTable(r)}</div><div class="run-card-actions"><button data-delete-run="${escapeHtml(r.id)}">Delete run</button></div><details class="run-details"><summary>Show captured assumptions and AI sources</summary><pre>${escapeHtml(JSON.stringify({scenario:r.scenario,baseline:r.baseline,candidate:r.candidateSnapshot,weights:r.weights,aiResearch:r.aiResearch||null,model:r.model},null,2))}</pre></details></div></article>`;
    }).join('');
    document.querySelectorAll('.run-card-head').forEach(h=>{
      h.addEventListener('click',()=>h.closest('.run-card').classList.toggle('open'));
      h.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();h.click();}});
    });
    document.querySelectorAll('[data-delete-run]').forEach(b=>b.addEventListener('click',()=>{if(confirm('Delete this experiment record?')){state.runs=state.runs.filter(r=>r.id!==b.dataset.deleteRun);persist();renderLog();renderOverview();showToast('Run deleted.');}}));
  }
  function renderRunResultsTable(r){
    if(r.paperBased){
      const x=r.results.find(v=>v.id===r.winnerId)||r.results[0];
      if(r.paperStudyId==='cigs-vs-shj')return `<div class="rank-table-wrap"><table class="rank-table"><thead><tr><th>Design and actual stack change</th><th>Output before test</th><th>Output after same proton test</th><th>Retention</th></tr></thead><tbody>${r.paperRows.map(row=>`<tr><td>${escapeHtml(row.name)}<small class="rank-composition">${escapeHtml(row.formula)}</small></td><td>${row.before} W/m²</td><td>${row.after} W/m²</td><td>${fmt(row.after/row.before*100,2)}%</td></tr>`).join('')}</tbody></table><p class="field-help">Only the bottom absorber changes (CIGS vs silicon heterojunction); the perovskite top-cell recipe is shared. Test condition: ${escapeHtml(r.paperTest.particle)}, ${escapeHtml(r.paperTest.fluence)}.</p></div>`;
      if(r.paperStudyId==='all-perovskite-vs-iiiv')return `<div class="rank-table-wrap"><table class="rank-table"><thead><tr><th>Compared stack</th><th>Reported radiation result</th><th>Remaining from equal 1 W start</th></tr></thead><tbody>${r.paperRows.map(row=>`<tr><td>${escapeHtml(row.name)}<small class="rank-composition">${escapeHtml(row.formula)}</small></td><td>${row.relation==='less than'?'Degraded by more than 22%; ':'At least '}${row.retention}% retention</td><td>${row.relation==='less than'?'< ':''}${fmt(row.retention/100,2)} W</td></tr>`).join('')}</tbody></table><p class="field-help">Both were exposed to ${escapeHtml(r.paperTest.particle)} at ${escapeHtml(r.paperTest.fluence)}. Values are normalized to 1 W because matched absolute starting watts and complete mass data are not available.</p></div>`;
      const variants=r.paperVariants||[];
      if(variants.length)return `<div class="rank-table-wrap"><table class="rank-table"><thead><tr><th>Published material mix</th><th>Iodide / bromide</th><th>Bandgap</th><th>After electron test</th><th>Output from equal 1 W start</th><th>Reported AM0 efficiency</th></tr></thead><tbody>${variants.map((v,i)=>`<tr><td>${escapeHtml(v.name)}<small class="rank-composition">${escapeHtml(v.formula)}</small></td><td>${v.iodidePct}% / ${v.bromidePct}%</td><td>${i===0?'1.68 eV':'1.72 eV'}</td><td>${v.electronRetentionPct}% retained</td><td>${fmt(v.electronRetentionPct/100,2)} W</td><td>${Number.isFinite(v.reportedEfficiencyPct)?`${fmt(v.reportedEfficiencyPct,2)}%`:'Not reported for a matched comparison'}</td></tr>`).join('')}</tbody></table><p class="field-help">The 1 W column normalizes the paper’s retention results to make the composition effect understandable. Absolute watts are calculated only for the 1.72 eV device with reported AM0 efficiency.</p><table class="rank-table"><thead><tr><th>1.72 eV reported device</th><th>AM0 BOL power</th><th>After 1 MeV electron test</th><th>After 150 keV proton test</th></tr></thead><tbody><tr><td>${escapeHtml(x.name)}</td><td>${fmt(x.bolW,5)} W</td><td>${fmt(x.eolW,5)} W (80%)</td><td>${fmt(x.protonOutputW,5)} W (93%)</td></tr></tbody></table></div>`;
      return `<div class="rank-table-wrap"><table class="rank-table"><thead><tr><th>Published recipe</th><th>AM0 efficiency</th><th>BOL power</th><th>After electron test</th><th>After proton test</th></tr></thead><tbody><tr><td>${escapeHtml(x.name)}<small class="rank-composition">${escapeHtml(x.compositionDescription)}</small></td><td>${fmt(x.eff,2)}%</td><td>${fmt(x.bolW,5)} W</td><td>${fmt(x.eolW,5)} W (80%)</td><td>${fmt(x.protonOutputW,5)} W (93%)</td></tr></tbody></table></div>`;
    }
    const hasTemperatures=r.results.some(x=>Number.isFinite(x.trialTemperature));
    return `<div class="rank-table-wrap"><table class="rank-table"><thead><tr>${hasTemperatures?'<th>Temp.</th>':''}<th>Design</th><th>BOL W</th><th>Sunlit EOL W</th><th>Mission avg W</th><th>Ga / Ge saved</th><th>Score</th></tr></thead><tbody>${r.results.map(x=>`<tr>${hasTemperatures?`<td>${fmt(x.trialTemperature,0)}°C</td>`:''}<td>${escapeHtml(x.name)}</td><td>${fmt(x.bolW,3)}</td><td>${fmt(x.eolW,3)}</td><td>${fmt(x.averageEolW??x.eolW*(1-(r.scenario.eclipsePct||0)/100),3)}</td><td>${pct(reduction(r.baseline.ga,x.ga),0)} / ${pct(reduction(r.baseline.ge,x.ge),0)}</td><td>${r.method==='rank'?fmt(x.score,1):'—'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function renderOverview(){
    updateCounts();
    const recent=state.runs.slice(0,3);
    if(!recent.length){$('overview-eol').innerHTML='— <small>W</small>';$('overview-eol-sub').textContent='Run a scenario to calculate';$('overview-savings').innerHTML='— <small>%</small>';$('overview-savings-sub').textContent='Ga and Ge reported separately';$('overview-recent').className='empty-inline';$('overview-recent').textContent='No experiments yet. Run the first comparison to start your notebook.';return;}
    const latest=recent[0], winner=latest.results.find(x=>x.id===latest.winnerId)||latest.results[0];
    $('overview-eol').innerHTML=latest.paperStudyId==='cigs-vs-shj'?`${fmt(winner.eolW,0)} <small>W/m²</small>`:latest.paperStudyId==='all-perovskite-vs-iiiv'?`≥ ${fmt(winner.retention,0)} <small>% retained</small>`:`${fmt(winner.eolW,2)} <small>W</small>`;$('overview-eol-sub').textContent=latest.paperStudyId==='cigs-vs-shj'?'Published output density after proton test':latest.paperStudyId==='all-perovskite-vs-iiiv'?'Normalized proton-test retention':latest.paperBased?`${winner.name} · published electron test`:`${winner.name} · ${winner.meetsTarget?'target met':'below target'}`;
    const ga=reduction(latest.baseline.ga,winner.ga),ge=reduction(latest.baseline.ge,winner.ge);
    const avg=[ga,ge].filter(v=>v!==null).length?([ga,ge].filter(v=>v!==null).reduce((a,b)=>a+b,0)/[ga,ge].filter(v=>v!==null).length):null;
    $('overview-savings').innerHTML=latest.paperBased?'— <small>n/a</small>':`${avg===null?'—':fmt(avg,1)} <small>%</small>`;$('overview-savings-sub').textContent=latest.paperBased?'These paper studies do not compare Ga/Ge mass substitution':'Ga '+pct(ga,0)+' · Ge '+pct(ge,0)+' vs reference';
    $('overview-recent').className='recent-list';$('overview-recent').innerHTML=recent.map(r=>{const w=r.results.find(x=>x.id===r.winnerId)||r.results[0];const val=r.paperStudyId==='cigs-vs-shj'?`${fmt(w.eolW,0)} W/m²`:r.paperStudyId==='all-perovskite-vs-iiiv'?`≥${fmt(w.retention,0)}% retained`:r.paperBased?`${fmt(w.eolW,3)} W electron-test`: `${fmt(w.averageEolW??w.eolW,2)} W avg`;return `<div class="recent-row"><span class="recent-dot"></span><strong>${escapeHtml(r.scenario.name)}</strong><span>${new Date(r.createdAt).toLocaleDateString()}</span><b>${val}</b></div>`;}).join('');
  }
  function exportData(format){
    if(!state.runs.length){showToast('There are no experiment runs to export yet.');return;}
    let blob,name;
    if(format==='csv'){
      const cols=['run','timestamp','method','experiment','mission','sun_distance_AU','eclipse_night_pct','mission_duration_years','candidate','area_cm2','irradiance_W_m2','temperature_C','baseline_BOL_W','baseline_sunlit_EOL_W','candidate_BOL_W','candidate_sunlit_EOL_W','candidate_mission_average_EOL_W','candidate_sunlit_W_per_kg','candidate_mission_average_W_per_kg','Ga_reduction_pct','Ge_reduction_pct','candidate_retention_pct','target_W','sunlit_target_met','notes','paper_study_id','material_or_stack_change','paper_source','paper_test_condition','paper_output_unit','paper_results_json'];
      const rows=[cols];
      state.runs.forEach(r=>r.results.forEach(x=>{
        const paper=Boolean(r.paperBased);
        const baseAtTrial=!paper&&x.scenario?calcDesign(r.baseline,x.scenario):r.baseResult;
        const paperOutputUnit=r.paperStudyId==='cigs-vs-shj'?'W/m²':r.paperStudyId==='all-perovskite-vs-iiiv'?'normalized W remaining per 1 W start':paper?'W from published AM0 test':'';
        const paperRows=r.paperRows||r.paperVariants||[];
        const paperSource=r.paperSource||r.aiResearch?.sources?.[0]?.url||'';
        const paperCondition=r.paperTest?`${r.paperTest.particle}; ${r.paperTest.fluence}`:paper?'1 MeV electron and 150 keV proton tests (separate)':'';
        rows.push([r.number,r.createdAt,r.sweep?'automatic-sweep':r.method,r.scenario.name,r.scenario.mission,r.scenario.sunDistanceAU,r.scenario.eclipsePct,r.scenario.years,x.name,r.scenario.areaCm2,r.scenario.irradiance,x.trialTemperature??r.scenario.temperature,
          paper?'':baseAtTrial?.bolW,paper?'':baseAtTrial?.eolW,paper?'':x.bolW,paper?'':x.eolW,paper?'':x.averageEolW??x.eolW*(1-(r.scenario.eclipsePct||0)/100),paper?'':x.specificPower,paper?'':x.averageSpecificPower??x.specificPower*(1-(r.scenario.eclipsePct||0)/100),paper?'':reduction(r.baseline.ga,x.ga),paper?'':reduction(r.baseline.ge,x.ge),paper?'':x.retention,r.scenario.targetPower,paper?'':x.meetsTarget,r.notes,r.paperStudyId||'',r.trialChange?.label||'',paperSource,paperCondition,paperOutputUnit,JSON.stringify(paperRows)]);
      }));
      const csv=rows.map(row=>row.map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(',')).join('\n');blob=new Blob([csv],{type:'text/csv;charset=utf-8'});name='fieldnote-experiment-log.csv';
    } else {blob=new Blob([JSON.stringify({app:'Fieldnote Space PV Lab',version:'0.1',exportedAt:new Date().toISOString(),runs:state.runs,candidates:state.candidates},null,2)],{type:'application/json'});name='fieldnote-experiment-log.json';}
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);showToast('Experiment data exported.');
  }
  $('export-csv').addEventListener('click',()=>exportData('csv'));$('export-all').addEventListener('click',()=>exportData('json'));
  $('clear-runs').addEventListener('click',()=>{if(state.runs.length&&confirm('Clear all saved experiment runs from this browser? This cannot be undone.')){state.runs=[];latestRunId=null;persist();renderLog();renderOverview();$('result-content').classList.add('hidden');$('result-empty').classList.remove('hidden');showToast('Experiment log cleared.');}});
  $('reset-demo')?.addEventListener('click',()=>{if(!confirm('Reset the simulator inputs and restore the demo candidate library? Saved experiment runs will remain.'))return;localStorage.removeItem(STORAGE_KEY);state=defaultState();fillDefaults();persist();renderOverview();showToast('Demo inputs restored.');});
  function fillDefaults(){
    $('experiment-name').value='Ga / Ge substitution screen';$('mission').value='leo';$('mission-years').value=5;$('sun-distance-au').value=1;$('eclipse-pct').value=35;$('area').value=200;$('irradiance').value=1361;$('temperature').value=25;$('target-power').value=5.5;applyMissionProfile();
    $('baseline-name').value='III–V multijunction reference';$('baseline-eff').value=30;$('baseline-temp-coeff').value=-0.05;$('baseline-mass').value=2.1;$('baseline-ga').value=100;$('baseline-ge').value=100;$('baseline-retention').value=84;
    $('weight-power').value=50;$('weight-material').value=30;$('weight-mass').value=20;
    populateCandidateSelect();setMode('rank');
  }
  $('experiment-name').addEventListener('input',()=>{});
  function initial(){
    populateCandidateSelect();fillDefaults();setMode(state.mode||'manual');
    if(state.runs.length){renderLog();renderOverview();renderResult(state.runs[0]);}
    else{renderLog();renderOverview();}
    renderGlossaryDataset(getBaseline(),state.candidates);renderSimulatorHistory();renderRunPreview();renderMixtureSuggestions();checkMixtureApi();
    const status=$('ai-connection-status');
    if(status){status.textContent='Published comparison ready · this paper-based calculation does not need an API key.';status.classList.add('connected');}
  }
  $('experiment-search').addEventListener('input',renderLog);
  initial();
})();
