(function(){
"use strict";
const $ = (s, r=document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const CATS = window.CATS, TRICKS = window.TRICKS, SCEN = window.SCENARIOS, FW = window.FRAMEWORKS;

/* ---------------- state ---------------- */
const KEY = "articulate.v1";
const def = () => ({ xp:0, days:{}, quiz:{}, favs:[], notes:[], speak:[], wk:null, bonus:0, prog:{ done:{}, inprog:null }, ob:null, cert:null, v:3 });
let S;
try { S = Object.assign(def(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch(e){ S = def(); }
/* migrate v1/v2 progress: keep xp, streak days, quiz stats, favourites, notes, arena rounds */
if (!S.prog || typeof S.prog !== "object") S.prog = { done:{}, inprog:null };
if (!S.prog.done) S.prog.done = {};
S.v = 3;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} };

const pad = n => String(n).padStart(2,"0");
const dkey = (d=new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => dkey();
function addDays(d, n){ const x = new Date(d); x.setDate(x.getDate()+n); return x; }

function streak(){
  let d = new Date(), n = 0;
  if (!S.days[dkey(d)]) d = addDays(d,-1);
  while (S.days[dkey(d)]) { n++; d = addDays(d,-1); }
  return n;
}
function bestStreak(){
  const keys = Object.keys(S.days).sort(); let best=0, cur=0, prev=null;
  keys.forEach(k => { const t = new Date(k+"T12:00:00"); cur = (prev && (t-prev)/864e5 < 1.5) ? cur+1 : 1; best=Math.max(best,cur); prev=t; });
  return best;
}
const LEVELS = [[0,"Warming Up"],[100,"Clear Speaker"],[300,"Confident Voice"],[650,"Sharp Thinker"],[1100,"Persuader"],[1800,"Orator"],[2800,"Master Communicator"]];
function level(){
  let i = 0; while (i+1 < LEVELS.length && S.xp >= LEVELS[i+1][0]) i++;
  const cur = LEVELS[i][0], nxt = LEVELS[i+1] ? LEVELS[i+1][0] : cur + 1000;
  return { n:i+1, name:LEVELS[i][1], pct: Math.min(100, (S.xp-cur)/(nxt-cur)*100), toNext: nxt - S.xp };
}
function addXP(n, msg){ S.xp += n; save(); renderTop(); if (msg) toast(`+${n} XP · ${msg}`); }

/* ---------------- seeded random ---------------- */
function hash(str){ let h = 1779033703 ^ str.length; for (let i=0;i<str.length;i++){ h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; } return h >>> 0; }
function rng(seed){ let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(arr, r=Math.random){ const a = arr.slice(); for (let i=a.length-1;i>0;i--){ const j = Math.floor(r()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function dailyPlan(dateKey){
  const r = rng(hash("articulate:"+dateKey));
  const cats = Object.keys(CATS);
  const focus = cats[Math.floor(r()*cats.length)];
  const focusTricks = shuffle(TRICKS.filter(t=>t.cat===focus), r);
  const others = shuffle(TRICKS.filter(t=>t.cat!==focus), r);
  const tricks = [focusTricks[0], others[0]];
  const fs = shuffle(SCEN.filter(s=>s.cat===focus), r), os = shuffle(SCEN.filter(s=>s.cat!==focus), r);
  const quiz = [fs[0], os[0], os[1]];
  return {
    focus, tricks, quiz,
    warm: shuffle(window.WARMUP, r).slice(0,3),
    topic: window.TOPICS[Math.floor(r()*window.TOPICS.length)],
    fw: FW[Math.floor(r()*FW.length)],
    mission: window.MISSIONS[Math.floor(r()*window.MISSIONS.length)]
  };
}

/* ---------------- ui helpers ---------------- */
let toastT;
function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(()=>t.classList.remove("show"), 2200); }
const starSVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
function vibrate(ms){ try { navigator.vibrate && navigator.vibrate(ms); } catch(e){} }
let timers = [];
function clearTimers(){ timers.forEach(t=>{clearInterval(t);clearTimeout(t);}); timers = []; stopRecognition(); }

function renderTop(){
  const st = streak();
  const cd = typeof curDay === "function" ? Math.min(28, curDay()) : 1;
  $("#topstats").innerHTML = `<a class="pill" href="#program" title="Program day">Day ${cd}/28</a><span class="pill" title="Day streak">🔥 ${st}</span><span class="pill hide-xs" title="Experience points">✦ ${S.xp}</span>`;
}
function setProg(p){ $("#sheet-prog").style.width = Math.max(0,Math.min(100,p)) + "%"; }

/* ---------------- router ---------------- */
let tab = "today";
function route(){
  const h = (location.hash||"#today").slice(1);
  let m;
  if ((m = h.match(/^day\/(\d+)$/))) tab = "day:" + Math.max(1, Math.min(28, +m[1]));
  else if (h === "certificate") tab = "certificate";
  else tab = ["today","program","tricks","speak","vault"].includes(h) ? h : "today";
  const nav = tab.startsWith("day:") || tab === "certificate" ? "program" : tab;
  document.querySelectorAll("[data-tab]").forEach(a => a.classList.toggle("on", a.dataset.tab === nav));
  clearTimers();
  if (tab.startsWith("day:")) renderDay(+tab.slice(4));
  else ({today:renderToday, program:renderProgram, certificate:renderCert, tricks:renderTricks, speak:renderSpeak, vault:renderVault})[tab]();
  window.scrollTo(0,0);
}

/* ---------------- TODAY ---------------- */
const STEP_NAMES = [["Vocal warm-up","3 quick exercises · 90s"],["Learn 2 upgrades","Say this, not that"],["Scenario quiz","3 real-life situations"],["60-second Arena","Impromptu speaking drill"],["Today’s mission","Use it in the real world"]];
function wk(){
  if (!S.wk || S.wk.date !== today()) S.wk = { date: today(), done:[false,false,false,false,false] };
  return S.wk;
}
/* ---------------- workout flow ---------------- */
let flow = null;
function openSheet(){ $("#sheet").classList.add("show"); document.body.style.overflow = "hidden"; }
function closeSheet(){ clearTimers(); $("#sheet").classList.remove("show"); document.body.style.overflow = ""; flow = null; route(); }
function sheetHTML(h){ const b = $("#sheet-body"); b.innerHTML = `<div class="fade">${h}</div>`; b.parentElement.scrollTop = 0; }

function startWorkout(){
  const w = wk(); const plan = dailyPlan(today());
  let step = w.done.findIndex(d=>!d); if (step < 0) step = 0;
  flow = { type:"workout", plan, step, xp:0 };
  openSheet(); workoutStep();
}
function completeStep(i, xp){
  const w = wk(); if (!w.done[i]) { w.done[i] = true; flow.xp += xp; S.xp += xp; save(); renderTop(); }
  flow.step = i+1; workoutStep();
}
function workoutStep(){
  const f = flow, p = f.plan; setProg(f.step/5*100); clearTimers();
  if (f.step === 0) return runWarmup(p.warm, () => completeStep(0, 10), "Step 1 of 5 · Vocal warm-up");
  if (f.step === 1) return runFlash(p.tricks, () => completeStep(1, 10));
  if (f.step === 2) return runQuiz(p.quiz, (sc) => completeStep(2, 0), "Step 3 of 5 · Scenario quiz", true);
  if (f.step === 3) return runArena({ topic:p.topic, fw:p.fw, secs:60, inFlow:true, onDone: () => completeStep(3, 20) });
  if (f.step === 4) {
    return sheetHTML(`<div class="eyebrow">Step 5 of 5 · Mission</div><h2 style="margin:8px 0 14px">Take it into the real world</h2>
      <div class="card mission"><p class="big">${esc(p.mission)}</p></div>
      <p class="muted" style="margin:14px 0 20px">Skills stick when you use them within 24 hours. One deliberate attempt today — calm, unhurried, no need to be perfect.</p>
      <button class="btn btn-primary btn-block" data-act="mission-accept">I’m in — finish workout</button>`);
  }
  // finished
  const firstToday = !S.days[today()];
  if (firstToday) { S.days[today()] = { xp: f.xp }; S.xp += 25; f.xp += 25; save(); renderTop(); }
  setProg(100); vibrate([30,40,30]);
  const st = streak();
  sheetHTML(`<div style="text-align:center;padding-top:30px">
    <div class="confetti">🎉</div>
    <h1 style="margin-top:8px">Workout complete</h1>
    <p class="muted" style="margin-top:8px">Five minutes, invested deliberately. That’s how high-value habits are built.</p>
    <div class="stats" style="margin:26px 0">
      <div class="stat"><b>${st}</b><span>day streak</span></div>
      <div class="stat"><b>+${f.xp}</b><span>XP earned</span></div>
      <div class="stat"><b>${level().n}</b><span>level</span></div>
    </div>
    <div class="stack">
      <button class="btn btn-dark btn-block" data-act="bonus">Bonus round · 5 more scenarios</button>
      <button class="btn btn-ghost btn-block" data-act="close-sheet">Back to Today</button>
    </div></div>`);
}

/* warm-up runner (also used in Vault) */
function runWarmup(items, onDone, title){
  let i = 0;
  const show = () => {
    clearTimers();
    const it = items[i]; let left = it.s; const C = 2*Math.PI*96;
    sheetHTML(`<div class="eyebrow">${title}</div><h2 style="margin:8px 0 2px">${esc(it.t)}</h2><p class="muted small">Exercise ${i+1} of ${items.length}</p>
      <div class="ring-wrap"><svg viewBox="0 0 220 220"><circle class="ring-bg" cx="110" cy="110" r="96"/><circle class="ring-fg" id="ring" cx="110" cy="110" r="96" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><div class="ring-label"><b id="tl">${left}</b><span>seconds</span></div></div>
      <div class="card"><p style="font-size:17px">${esc(it.d)}</p></div>
      <div class="stack" style="margin-top:18px"><button class="btn btn-primary btn-block" id="wnext">${i+1<items.length?"Next exercise →":"Done →"}</button></div>`);
    const t0 = Date.now();
    timers.push(setInterval(() => {
      const el = Math.min(it.s, (Date.now()-t0)/1000); left = Math.ceil(it.s - el);
      const tl = $("#tl"), ring = $("#ring"); if (!tl) return;
      tl.textContent = left; ring.style.strokeDashoffset = C * (el/it.s);
      if (el >= it.s) { clearTimers(); vibrate(60); tl.textContent = "✓"; }
    }, 200));
    $("#wnext").onclick = () => { i++; if (i < items.length) show(); else { clearTimers(); onDone(); } };
  };
  show();
}

/* flashcards */
function runFlash(tricks, onDone){
  let i = 0;
  const show = () => {
    const t = tricks[i]; let revealed = false;
    const render = () => sheetHTML(`<div class="eyebrow">Step 2 of 5 · Learn · ${i+1} of ${tricks.length}</div>
      <h2 style="margin:8px 0 16px">${CATS[t.cat].name}</h2>
      <div class="card flash" id="flash">
        <div class="lbl not">Instead of</div><p class="say-t" style="color:var(--muted)">${esc(t.not)}</p>
        ${revealed ? `<div class="lbl say" style="margin-top:18px">Try</div>${t.say.map(s=>`<p class="say-t">${esc(s)}</p>`).join("")}
          <div class="lesson" style="margin-top:18px"><div class="lbl">Why it works</div><p style="margin-top:4px">${esc(t.why)}</p><p class="small" style="margin-top:8px"><b>Use it:</b> ${esc(t.when)}</p></div>` : `<p class="hint">Think: what would a calm, high-value man say instead? Tap to reveal.</p>`}
      </div>
      <div class="stack" style="margin-top:16px">${revealed
        ? `<div class="grid2"><button class="btn btn-ghost" data-act="fav" data-id="${t.id}">${S.favs.includes(t.id)?"★ Saved to Vault":"☆ Save to Vault"}</button><button class="btn btn-primary" id="fnext">${i+1<tricks.length?"Next →":"Continue →"}</button></div>`
        : `<button class="btn btn-primary btn-block" id="freveal">Reveal the upgrade</button>`}</div>`);
    render();
    const bind = () => {
      const rv = () => { revealed = true; render(); bind(); };
      if ($("#freveal")) { $("#freveal").onclick = rv; $("#flash").onclick = rv; }
      if ($("#fnext")) $("#fnext").onclick = () => { i++; if (i < tricks.length) show(); else onDone(); };
      const fb = document.querySelector('#sheet-body [data-act="fav"]'); if (fb) fb.addEventListener("click", () => setTimeout(()=>{ render(); bind(); }, 0));
    };
    bind();
  };
  show();
}

/* quiz engine */
function runQuiz(items, onDone, title, inFlow){
  let i = 0, score = 0;
  const show = () => {
    const q = items[i];
    if (!inFlow) setProg(i/items.length*100);
    sheetHTML(`<div class="eyebrow">${esc(title)} · ${i+1} of ${items.length}</div>
      <div class="small muted" style="margin-top:6px">${CATS[q.cat].icon} ${CATS[q.cat].name}</div>
      <p class="q-text">${esc(q.q)}</p>
      <div class="opts">${shuffle(q.o.map((o,j)=>j)).map(j=>`<button class="opt" data-j="${j}">${esc(q.o[j])}</button>`).join("")}</div>
      <div id="qafter"></div>`);
    document.querySelectorAll("#sheet-body .opt").forEach(b => b.onclick = () => answer(+b.dataset.j));
  };
  const answer = (j) => {
    const q = items[i], ok = j === q.a;
    const rec = S.quiz[q.id] || { n:0, c:0 }; rec.n++; if (ok) rec.c++; S.quiz[q.id] = rec;
    if (ok) { score++; S.xp += 10; vibrate(25); } else vibrate([20,40,20]);
    save(); renderTop();
    document.querySelectorAll("#sheet-body .opt").forEach(b => {
      const k = +b.dataset.j; b.disabled = true;
      if (k === q.a) b.classList.add("right"); else if (k === j) b.classList.add("wrong"); else b.classList.add("dim");
      if (k === j || k === q.a) b.insertAdjacentHTML("beforeend", `<span class="fbk">${k===q.a?"✓ ":"✕ "}${esc(q.fb[k])}</span>`);
    });
    $("#qafter").innerHTML = `<div class="lesson fade"><div class="lbl">${ok ? "Nice — +10 XP" : "The takeaway"}</div><p style="margin-top:4px;font-weight:600">${esc(q.lesson)}</p></div>
      <button class="btn btn-primary btn-block" style="margin-top:16px" id="qnext">${i+1<items.length?"Next scenario →":"See results →"}</button>`;
    $("#qnext").onclick = () => { i++; if (i < items.length) show(); else results(); };
    $("#qafter").scrollIntoView({ behavior:"smooth", block:"start" });
  };
  const results = () => {
    if (!inFlow) setProg(100);
    const pct = Math.round(score/items.length*100);
    sheetHTML(`<div style="text-align:center;padding-top:24px"><div class="eyebrow">${esc(title)}</div>
      <div class="result-big">${score}/${items.length}</div>
      <p class="muted">${pct===100?"Flawless. Calm, grounded, and ready to use these today.":pct>=60?"Solid. Review the takeaways — that’s where the positioning sticks.":"Every miss is a reflex you’ve now spotted. Come back tomorrow."}</p>
      <p class="small muted" style="margin-top:6px">+${score*10} XP</p></div>
      <div class="stack" style="margin-top:24px"><button class="btn btn-primary btn-block" id="qdone">${inFlow?"Continue →":"Done"}</button></div>`);
    $("#qdone").onclick = () => onDone(score);
  };
  show();
}
function startQuiz(items, title){ flow = { type:"quiz" }; openSheet(); runQuiz(items, () => closeSheet(), title, false); }
function bonus(){ S.bonus = (S.bonus||0)+1; save(); startQuiz(shuffle(SCEN).slice(0,5), "Bonus round"); }

/* ---------------- TRICKS ---------------- */
let tFilter = "all", tSearch = "";
function trickCard(t){
  const fav = S.favs.includes(t.id);
  return `<div class="card trick" data-tid="${t.id}">
    <div class="trick-top"><div class="trick-body">
      <div class="lbl not">Not that</div><p class="not-t">${esc(t.not)}</p>
      <div class="lbl say">Say this</div>${t.say.map(s=>`<p class="say-t">${esc(s)}</p>`).join("")}
    </div></div>
    <div class="trick-why"><p><b>Why it works.</b> ${esc(t.why)}</p><p style="margin-top:8px"><b>When to use it.</b> ${esc(t.when)}</p></div>
    <div class="trick-foot"><span class="tag">${CATS[t.cat].icon} ${CATS[t.cat].short}</span>
      <div><button class="link" data-act="why" data-id="${t.id}">Why it works</button><button class="icon-btn star ${fav?"on":""}" data-act="fav" data-id="${t.id}" aria-label="Save to Vault">${starSVG}</button></div></div>
  </div>`;
}
function quizStats(cat){
  const ids = SCEN.filter(s=>cat==="all"||s.cat===cat).map(s=>s.id);
  let n=0,c=0; ids.forEach(id=>{ const r=S.quiz[id]; if(r){n+=r.n;c+=r.c;} });
  return { n, c, pct: n ? Math.round(c/n*100) : null, total: ids.length };
}
function renderTricks(){
  $("#app").innerHTML = `<div class="stack fade">
    <div class="hero"><div class="eyebrow">Say this, not that</div><h1 style="margin-top:6px">The trick library</h1><p class="muted">Everything beyond the 28-day program: ${TRICKS.length} upgrades · ${SCEN.length} scenario quizzes. Every line is built to position you as calm, grounded and high-value — never needy, never try-hard. Tap “Why it works” for the psychology.</p></div>
    <button class="card drill" data-act="workout"><span class="ic">✺</span><span><b style="display:block">Classic 5-minute mix</b><span class="small muted">The original daily workout: warm-up, 2 upgrades, quiz, 60-second arena, mission</span></span></button>
    <div class="section-h" style="margin-top:8px"><h2>Practice scenarios</h2></div>
    <div class="quiz-cats">
      <button class="qcat feature" data-act="quiz" data-cat="all"><span class="ic">✺</span><div><b>Mixed challenge</b><span>10 random scenarios${quizStats("all").pct!==null?` · ${quizStats("all").pct}% accuracy`:""}</span></div></button>
      ${Object.entries(CATS).map(([k,c])=>{ const q=quizStats(k); return `<button class="qcat" data-act="quiz" data-cat="${k}"><span class="ic">${c.icon}</span><div><b>${c.name}</b><span>${q.total} scenarios${q.pct!==null?` · ${q.pct}%`:""}</span></div></button>`; }).join("")}
    </div>
    <div class="section-h"><h2>Upgrades</h2><span class="small muted" id="tcount"></span></div>
    <div class="chips" id="chips"><button class="chip" data-f="all">All</button>${Object.entries(CATS).map(([k,c])=>`<button class="chip" data-f="${k}">${c.short}</button>`).join("")}</div>
    <input class="search" id="tsearch" type="search" placeholder="Search, e.g. “sorry”, “thank”, “schedule”, “name”…" value="${esc(tSearch)}">
    <div class="grid2" id="tlist"></div>
  </div>`;
  $("#chips").onclick = e => { const b = e.target.closest(".chip"); if (!b) return; tFilter = b.dataset.f; drawTricks(); };
  $("#tsearch").oninput = e => { tSearch = e.target.value; drawTricks(); };
  drawTricks();
}
function drawTricks(){
  document.querySelectorAll("#chips .chip").forEach(c => c.classList.toggle("on", c.dataset.f === tFilter));
  const q = tSearch.trim().toLowerCase();
  const list = TRICKS.filter(t => (tFilter==="all"||t.cat===tFilter) && (!q || (t.not+" "+t.say.join(" ")+" "+t.why).toLowerCase().includes(q)));
  $("#tcount").textContent = `${list.length} shown`;
  let html = "";
  if (tFilter !== "all") html += `<div class="card" style="grid-column:1/-1;background:var(--sage-soft);border-color:var(--sage)"><div class="eyebrow">${CATS[tFilter].icon} ${CATS[tFilter].name}</div><p style="margin-top:4px">${CATS[tFilter].blurb}</p></div>`;
  html += list.map(trickCard).join("") || `<div class="empty">No matches. Try another word.</div>`;
  $("#tlist").innerHTML = html;
}

/* ---------------- SPEAK ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recOn = false;
function stopRecognition(){ recOn = false; if (rec) { try { rec.onend = null; rec.stop(); } catch(e){} rec = null; } }
const FILLERS = ["um","umm","uh","uhh","erm","er","ah","like","you know","basically","actually","literally","kind of","sort of","i mean","so yeah","whatever"];
const FILLER_RE = new RegExp("\\b(" + FILLERS.map(f=>f.replace(/ /g,"\\s+")).join("|") + ")\\b","gi");
function countFillers(text){ const m = text.toLowerCase().match(FILLER_RE) || []; const by = {}; m.forEach(x => { const k = x.replace(/\s+/g," "); by[k]=(by[k]||0)+1; }); return { total:m.length, by }; }
function markFillers(text){ return esc(text).replace(FILLER_RE, m => `<mark>${m}</mark>`); }

let arenaCfg = { secs:60, fw:"prep", mic:false, topic:null };
function renderSpeak(){
  if (!arenaCfg.topic) arenaCfg.topic = shuffle(window.TOPICS)[0];
  const fw = FW.find(f=>f.id===arenaCfg.fw);
  const sessions = S.speak.length;
  $("#app").innerHTML = `<div class="stack fade">
    <div class="hero"><div class="eyebrow">Articulation Arena</div><h1 style="margin-top:6px">Speak like your time matters.</h1><p class="muted">Get a topic, take 10 seconds to plan, then speak out loud — unhurried, structured, no fillers, no over-explaining. ${sessions?`You’ve done ${sessions} round${sessions===1?"":"s"}.`:""}</p></div>
    <div class="grid2">
      <div class="card">
        <div class="toggle-row"><div class="eyebrow">Your topic</div><button class="btn btn-ghost btn-sm" data-act="new-topic">↻ New topic</button></div>
        <p class="topic" style="margin:12px 0 18px">${esc(arenaCfg.topic)}</p>
        <div class="eyebrow" style="margin-bottom:8px">Duration</div>
        <div class="seg" id="durseg">${[30,60,90].map(s=>`<button data-s="${s}" class="${arenaCfg.secs===s?"on":""}">${s}s</button>`).join("")}</div>
        <div class="toggle-row" style="margin-top:18px"><div><b>Live transcript & filler detector</b><div class="small muted">${SR ? "Uses your browser’s speech recognition (asks for mic access)." : "Not supported in this browser — you’ll use the self-check instead."}</div></div>
          <label class="switch"><input type="checkbox" id="micsw" ${arenaCfg.mic&&SR?"checked":""} ${SR?"":"disabled"}><span></span></label></div>
        <button class="btn btn-primary btn-block" style="margin-top:20px" data-act="arena-go">Start round →</button>
      </div>
      <div class="card">
        <div class="eyebrow" style="margin-bottom:8px">Framework</div>
        <div class="chips" id="fwchips">${FW.map(f=>`<button class="chip ${f.id===arenaCfg.fw?"on":""}" data-fw="${f.id}">${f.name}</button>`).join("")}</div>
        <ol class="fw-steps">${fw.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>
        <p class="small muted" style="margin-top:12px">${esc(fw.tip)}</p>
      </div>
    </div>
    <div class="section-h"><h2>Arena rules</h2></div>
    <div class="card"><ol class="steps" style="margin:0">
      <li><span class="dot">1</span><div><div class="t">First sentence = your point</div><div class="m">No warm-up, no permission-seeking. Answer first.</div></div></li>
      <li><span class="dot">2</span><div><div class="t">Pause instead of “um”</div><div class="m">Own the silence. Filler is nervous energy leaking out.</div></div></li>
      <li><span class="dot">3</span><div><div class="t">Land the plane</div><div class="m">“Bottom line: …” with a downward tone — then stop talking.</div></div></li>
    </ol></div>
  </div>`;
  $("#durseg").onclick = e => { const b=e.target.closest("button"); if(!b) return; arenaCfg.secs=+b.dataset.s; renderSpeak(); };
  $("#fwchips").onclick = e => { const b=e.target.closest(".chip"); if(!b) return; arenaCfg.fw=b.dataset.fw; renderSpeak(); };
  const sw = $("#micsw"); if (sw) sw.onchange = () => { arenaCfg.mic = sw.checked; };
}

function runArena(o){
  const fw = o.fw, secs = o.secs, useMic = !!(o.mic && SR);
  let finalText = "", interim = "", t0 = 0, phase = "prep";
  const C = 2*Math.PI*96;
  const head = o.head || (o.inFlow ? "Step 4 of 5 · 60-second Arena" : "Articulation Arena");
  sheetHTML(`<div class="eyebrow">${head}</div>
    <p class="topic" style="margin:10px 0 4px">${esc(o.topic)}</p>
    <p class="small muted">Framework: <b>${esc(fw.name)}</b></p>
    <div class="ring-wrap"><svg viewBox="0 0 220 220"><circle class="ring-bg" cx="110" cy="110" r="96"/><circle class="ring-fg" id="ring" cx="110" cy="110" r="96" stroke-dasharray="${C}" stroke-dashoffset="0" style="stroke:var(--gold)"/></svg><div class="ring-label"><b id="tl">10</b><span id="tphase">Plan</span></div></div>
    <ol class="fw-steps" id="fwlist">${fw.steps.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>
    ${o.inFlow && SR ? `<div class="toggle-row" style="margin-top:14px"><span class="small"><b>Live transcript</b> (optional)</span><label class="switch"><input type="checkbox" id="flowmic"><span></span></label></div>` : ""}
    ${useMic || (o.inFlow && SR) ? `<div id="trwrap" style="margin-top:14px;${useMic?"":"display:none"}"><div class="toggle-row" style="margin-bottom:6px"><span class="eyebrow">Live transcript</span><span class="small" id="fcount">0 fillers</span></div><div class="transcript" id="tr"><span class="muted">Listening starts when you speak…</span></div><p class="small muted" id="srnote" style="margin-top:6px">Tip: some browsers silently drop “um/uh”, so trust your ears too.</p></div>` : (!SR ? `<p class="note" style="margin-top:14px">Live transcript isn’t available in this browser. Speak out loud anyway — the self-check at the end is where the learning happens.</p>` : "")}
    <div class="stack" style="margin-top:18px"><button class="btn btn-primary btn-block" id="abtn">Skip planning — start speaking</button></div>`);
  let mic = useMic;
  const fm = $("#flowmic"); if (fm) fm.onchange = () => { mic = fm.checked; $("#trwrap").style.display = mic ? "" : "none"; };
  const render = () => {
    const tr = $("#tr"); if (!tr) return;
    const all = (finalText + " " + interim).trim();
    tr.innerHTML = all ? markFillers(finalText) + ` <span class="interim">${esc(interim)}</span>` : `<span class="muted">Listening…</span>`;
    tr.scrollTop = tr.scrollHeight;
    const n = countFillers(all).total; $("#fcount").textContent = `${n} filler${n===1?"":"s"}`;
  };
  const startMic = () => {
    if (!mic || !SR) return;
    try {
      rec = new SR(); rec.lang = "en-US"; rec.continuous = true; rec.interimResults = true; recOn = true;
      rec.onresult = e => { interim = ""; for (let k=e.resultIndex;k<e.results.length;k++){ const r = e.results[k]; if (r.isFinal) finalText += " " + r[0].transcript.trim(); else interim += r[0].transcript; } render(); };
      rec.onerror = e => { const n = $("#srnote"); if (n && (e.error==="not-allowed"||e.error==="service-not-allowed")) n.textContent = "Microphone access was blocked — no problem, use the self-check at the end."; };
      rec.onend = () => { if (recOn) { try { rec.start(); } catch(e){} } };
      rec.start();
    } catch(e){ const n = $("#srnote"); if (n) n.textContent = "Couldn’t start speech recognition here — use the self-check at the end."; }
  };
  const speak = () => {
    clearTimers(); phase = "speak"; t0 = Date.now(); vibrate(50);
    if (fm) fm.disabled = true;
    $("#ring").style.stroke = "var(--green)"; $("#tphase").textContent = "Speak";
    const btn = $("#abtn"); btn.textContent = "I’m done — finish early"; btn.className = "btn btn-dark btn-block"; btn.onclick = finish;
    startMic();
    const lis = document.querySelectorAll("#fwlist li");
    timers.push(setInterval(() => {
      const el = Math.min(secs, (Date.now()-t0)/1000), tl = $("#tl"); if (!tl) return;
      tl.textContent = Math.ceil(secs-el); $("#ring").style.strokeDashoffset = C*(el/secs);
      const si = Math.min(lis.length-1, Math.floor(el/secs*lis.length)); lis.forEach((l,k)=>l.classList.toggle("cur", k===si));
      if (secs - el <= 5 && secs - el > 4.8) vibrate(30);
      if (el >= secs) finish();
    }, 200));
  };
  const finish = () => {
    const spoken = Math.max(1, (Date.now()-t0)/1000);
    stopRecognition(); clearTimers(); vibrate([40,30,40]);
    const text = (finalText + " " + interim).trim();
    const words = text ? text.split(/\s+/).length : 0;
    const fil = countFillers(text), wpm = Math.round(words / spoken * 60);
    const hasTr = mic && words > 0;
    const top = Object.entries(fil.by).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,v])=>`“${k}” ×${v}`).join(", ");
    const checks = ["My first sentence stated my point clearly","I followed the framework structure","I paused instead of saying “um” or “like”","I stayed unhurried — no rushing, no over-explaining","I ended with a clear closing line (landed the plane)","My voice went down at the end of statements"];
    sheetHTML(`<div class="eyebrow">${head} · Review</div><h2 style="margin:8px 0 16px">How did that feel?</h2>
      ${hasTr ? `<div class="stats"><div class="stat"><b>${words}</b><span>words</span></div><div class="stat"><b>${wpm}</b><span>words/min</span></div><div class="stat"><b style="color:${fil.total>3?"var(--red)":"var(--green)"}">${fil.total}</b><span>fillers</span></div></div>
        <p class="small muted" style="margin:10px 0 4px">${wpm<110?"A bit slow — fine for emphasis, but keep energy up.":wpm<=155?"Good, grounded pace — clear and unhurried.":"Rushing. Slow down — an unhurried pace is the sound of someone who expects to be heard."}${top?` Most common: ${top}.`:""}</p>
        <div class="transcript" style="margin-top:8px">${markFillers(text)}</div>` : `<p class="note">${mic?"No speech was captured, so here’s the self-check only.":"Self-check: be honest — this is where improvement happens."}</p>`}
      <div class="card" style="margin-top:16px" id="checks">${checks.map((c,k)=>`<label class="check"><input type="checkbox" data-k="${k}"><span>${esc(c)}</span></label>`).join("")}</div>
      <div class="stack" style="margin-top:18px"><button class="btn btn-primary btn-block" id="adone">${o.inFlow?"Save & continue →":"Save round (+20 XP)"}</button>${o.inFlow?"":`<button class="btn btn-ghost btn-block" id="again">Try the same topic again</button>`}</div>`);
    $("#adone").onclick = () => {
      const score = document.querySelectorAll("#checks input:checked").length;
      S.speak.push({ d: today(), topic:o.topic, fw:fw.id, secs, words, wpm: hasTr?wpm:null, fillers: hasTr?fil.total:null, self:score });
      if (S.speak.length > 200) S.speak = S.speak.slice(-200);
      save();
      if (o.inFlow) o.onDone(); else { addXP(20 + score*2, "Arena round saved"); closeSheet(); }
    };
    const ag = $("#again"); if (ag) ag.onclick = () => runArena(o);
  };
  let prepLeft = 10; const p0 = Date.now();
  $("#abtn").onclick = speak;
  timers.push(setInterval(() => {
    const el = (Date.now()-p0)/1000, tl = $("#tl"); if (!tl) return;
    tl.textContent = Math.max(0, Math.ceil(10-el)); $("#ring").style.strokeDashoffset = C*Math.min(1, el/10);
    if (el >= 10) speak();
  }, 200));
}

/* ---------------- VAULT ---------------- */
let vTab = "saved";
function renderVault(){
  const tabs = [["saved","Saved"],["notes","Cheat sheet"],["drills","Warm-ups & drills"],["progress","Progress"]];
  $("#app").innerHTML = `<div class="stack fade">
    <div class="hero"><div class="eyebrow">Your vault</div><h1 style="margin-top:6px">Your lines. Your drills. Your progress.</h1><p class="muted">Everything is stored privately on this device.</p></div>
    <div class="chips" id="vtabs">${tabs.map(([k,n])=>`<button class="chip ${vTab===k?"on":""}" data-v="${k}">${n}</button>`).join("")}</div>
    <div id="vbody"></div></div>`;
  $("#vtabs").onclick = e => { const b=e.target.closest(".chip"); if(!b) return; vTab=b.dataset.v; renderVault(); };
  const vb = $("#vbody");
  if (vTab === "saved") {
    const favs = TRICKS.filter(t=>S.favs.includes(t.id));
    vb.innerHTML = favs.length ? `<div class="grid2">${favs.map(trickCard).join("")}</div>` : `<div class="card empty">Tap ☆ on any line to save it here — your personal playbook.<div style="margin-top:14px"><a class="btn btn-primary" href="#tricks">Browse tricks</a></div></div>`;
  }
  if (vTab === "notes") {
    vb.innerHTML = `<div class="card"><div class="eyebrow" style="margin-bottom:8px">Add your own line</div>
      <textarea class="inp" id="ninp" placeholder="e.g. My one-line answer: “I run large-scale projects. Lately the interesting part is AI.”"></textarea>
      <button class="btn btn-primary btn-block" style="margin-top:10px" data-act="add-note">Save to cheat sheet</button></div>
      <div class="card" style="margin-top:16px">${S.notes.length ? S.notes.slice().reverse().map(n=>`<div class="note-item"><p>${esc(n.t)}</p><button class="icon-btn" data-act="del-note" data-id="${n.id}" aria-label="Delete">✕</button></div>`).join("") : `<div class="empty">Your personal lines, openers and boundaries will live here.</div>`}</div>`;
  }
  if (vTab === "drills") {
    const D = [["warm","◎","3-minute vocal warm-up","Breath, resonance, articulation, pitch"],["twister","✷","Tongue twister sprint","Crisp consonants · slow → fast"],["pause","❙❙","Strategic pause drill","Hold 2 seconds at every marker"],["inflect","↘","Downward inflection","Statements that sound certain"],["pace","⏱","Pacing check","Read aloud, measure your words/min"]];
    vb.innerHTML = `<div class="drill-list">${D.map(d=>`<button class="card drill" data-act="drill" data-d="${d[0]}"><span class="ic">${d[1]}</span><span><b style="display:block">${d[2]}</b><span class="small muted">${d[3]}</span></span></button>`).join("")}</div>
      <div class="card" style="margin-top:16px"><div class="eyebrow">Why warm up?</div><p style="margin-top:6px">Calm vocal weight is physical. Three minutes before a call or meeting loosens your jaw, drops your breath into your chest and makes your first sentence sound as grounded as your fifth.</p></div>`;
  }
  if (vTab === "progress") {
    const total = Object.keys(S.days).length, lv = level();
    const acc = quizStats("all");
    vb.innerHTML = `<div class="stats" style="margin-bottom:10px"><div class="stat"><b>${nDone()}/28</b><span>program days</span></div><div class="stat"><b>${[7,14,28].filter(m=>nDone()>=m).length}/3</b><span>milestones</span></div><div class="stat"><b>${ob().time||9}m</b><span>daily plan</span></div></div>
      <div class="stats"><div class="stat"><b>${streak()}</b><span>current streak</span></div><div class="stat"><b>${bestStreak()}</b><span>best streak</span></div><div class="stat"><b>${total}</b><span>days practised</span></div></div>
      <div class="stats" style="margin-top:10px"><div class="stat"><b>${S.xp}</b><span>XP · L${lv.n}</span></div><div class="stat"><b>${acc.pct===null?"–":acc.pct+"%"}</b><span>quiz accuracy</span></div><div class="stat"><b>${S.speak.length}</b><span>arena rounds</span></div></div>
      <div class="card" style="margin-top:16px"><div class="eyebrow" style="margin-bottom:8px">Accuracy by skill</div>${Object.entries(CATS).map(([k,c])=>{const q=quizStats(k);return `<div class="bar-row"><span>${c.short}</span><div class="xpbar"><b style="width:${q.pct||0}%"></b></div><span class="small muted">${q.pct===null?"–":q.pct+"%"}</span></div>`;}).join("")}</div>
      <div class="card" style="margin-top:16px"><div class="eyebrow">Put it on your Home Screen</div><p style="margin-top:6px" class="small">On iPhone: open this page in Safari → tap Share → <b>Add to Home Screen</b>. It opens full-screen like an app and keeps your progress.</p></div>
      <button class="btn btn-ghost btn-block" style="margin-top:16px" data-act="redo-ob">Change goal, focus or daily time</button>
      <div class="grid2" style="margin-top:16px"><button class="btn btn-ghost" data-act="export">Export progress</button><button class="btn btn-ghost" style="color:var(--red)" data-act="reset">Reset all data</button></div>`;
  }
}
function openDrill(d){
  flow = { type:"drill" }; openSheet(); setProg(0);
  if (d === "warm") return runWarmup(window.WARMUP, () => { addXP(15, "Warm-up done"); closeSheet(); }, "3-minute vocal warm-up");
  if (d === "twister") {
    let list = shuffle(window.TWISTERS), i = 0, rep = 0; const sp = ["Slow & exaggerated","Natural speed","Fast but crisp"];
    const show = () => { setProg(i/5*100); sheetHTML(`<div class="eyebrow">Tongue twister ${i+1} of 5</div>
      <div class="card" style="margin-top:14px"><p class="inflect" style="padding:20px 0">${esc(list[i])}</p></div>
      <p style="text-align:center;margin-top:14px"><span class="pill">Rep ${rep+1} of 3 · ${sp[rep]}</span></p>
      <p class="small muted" style="text-align:center;margin-top:10px">Over-pronounce every consonant. Speed is earned, not taken.</p>
      <button class="btn btn-primary btn-block" style="margin-top:18px" id="tw">${rep<2?"Next rep →":i<4?"Next twister →":"Finish"}</button>`);
      $("#tw").onclick = () => { rep++; if (rep>2){ rep=0; i++; } if (i>=5){ addXP(10,"Diction drill done"); closeSheet(); } else show(); }; };
    return show();
  }
  if (d === "pause") {
    let i = 0; const texts = shuffle(window.PAUSE_TEXTS);
    const show = () => {
      clearTimers(); const segs = texts[i].split("/").map(s=>s.trim()).filter(Boolean);
      sheetHTML(`<div class="eyebrow">Strategic pause drill · ${i+1} of 3</div><p class="small muted" style="margin:6px 0 14px">Read aloud. At each ● stop for a full two seconds — it will feel too long. It isn’t.</p>
        <div class="card"><p class="pause-text" id="pt">${segs.map((s,k)=>`<span class="sg" data-k="${k}">${esc(s)}</span>${k<segs.length-1?`<span class="pz" data-p="${k}"></span>`:""}`).join(" ")}</p></div>
        <div class="stack" style="margin-top:18px"><button class="btn btn-dark btn-block" id="guide">▶ Guided pace</button><button class="btn btn-primary btn-block" id="pnext">${i<2?"Next passage →":"Finish"}</button></div>`);
      $("#pnext").onclick = () => { i++; if (i<3) show(); else { clearTimers(); addXP(10,"Pause drill done"); closeSheet(); } };
      $("#guide").onclick = () => {
        clearTimers(); let k = 0; const sg = document.querySelectorAll("#pt .sg"), pz = document.querySelectorAll("#pt .pz");
        sg.forEach(e=>e.className="sg"); pz.forEach(e=>e.className="pz");
        const step = () => {
          sg.forEach((e,j)=>{ e.classList.toggle("cur", j===k); e.classList.toggle("past", j<k); }); pz.forEach(e=>e.classList.remove("on"));
          const words = segs[k].split(/\s+/).length, dur = Math.max(900, words*420);
          timers.push(setTimeout(() => {
            if (k < segs.length-1) { pz[k].classList.add("on"); timers.push(setTimeout(() => { k++; step(); }, 2000)); }
            else { sg.forEach(e=>{e.classList.remove("cur");}); }
          }, dur));
        };
        step();
      };
    };
    return show();
  }
  if (d === "inflect") {
    let list = shuffle(window.INFLECTION).slice(0,6), i = 0;
    const show = () => { setProg(i/6*100); sheetHTML(`<div class="eyebrow">Downward inflection · ${i+1} of 6</div>
      <p class="small muted" style="margin-top:6px">Say it twice: first with a rising, question-like ending ↗ — notice how unsure it sounds. Then with a firm downward finish ↘.</p>
      <div class="card" style="margin-top:14px"><p class="inflect">${esc(list[i])} <span class="arrow">↘</span></p></div>
      <button class="btn btn-primary btn-block" style="margin-top:18px" id="inx">${i<5?"Next sentence →":"Finish"}</button>`);
      $("#inx").onclick = () => { i++; if (i<6) show(); else { addXP(10,"Inflection drill done"); closeSheet(); } }; };
    return show();
  }
  if (d === "pace") {
    const words = window.PACING_TEXT.split(/\s+/).length; let t0 = 0;
    sheetHTML(`<div class="eyebrow">Pacing check</div><p class="small muted" style="margin:6px 0 14px">Tap start, read the passage aloud at your natural presenting pace, tap stop. Target: 120–150 words per minute — unhurried, never rushed.</p>
      <div class="card"><p style="font-family:var(--serif);font-size:20px;line-height:1.55">${esc(window.PACING_TEXT)}</p></div>
      <div id="pres" style="margin-top:14px"></div>
      <button class="btn btn-primary btn-block" style="margin-top:14px" id="pbtn">▶ Start reading</button>`);
    const b = $("#pbtn");
    b.onclick = () => {
      if (!t0) { t0 = Date.now(); b.textContent = "■ Stop"; b.className = "btn btn-dark btn-block"; return; }
      const s = (Date.now()-t0)/1000, wpm = Math.round(words/s*60); t0 = 0;
      const verdict = wpm < 120 ? "Slow and deliberate. Good for gravitas — make sure energy stays up." : wpm <= 155 ? "Right in the sweet spot. Clear, confident, easy to follow." : "Rushing. Add a 2-second pause after each key sentence — slow signals status.";
      $("#pres").innerHTML = `<div class="stats"><div class="stat"><b>${wpm}</b><span>words/min</span></div><div class="stat"><b>${s.toFixed(1)}s</b><span>time</span></div><div class="stat"><b>${words}</b><span>words</span></div></div><p class="note" style="margin-top:10px">${verdict}</p>`;
      b.textContent = "↻ Try again"; b.className = "btn btn-ghost btn-block";
      addXP(5, "Pacing measured");
    };
  }
}

/* ---------------- PROGRAM (28 days) ---------------- */
const PROG = window.PROGRAM, MS = window.MILESTONES, WEEKS = window.PROGRAM_WEEKS;
const GOALS = [
  {k:"meetings", ic:"◧", t:"Meetings & client calls", s:"Open strong, get decisions", g:"linear-gradient(135deg,#2E5B45,#5E8A6E)"},
  {k:"interviews", ic:"◎", t:"Interviews & salary", s:"Recruiters, US roles, your rate", g:"linear-gradient(135deg,#1C1C1A,#4A4740)"},
  {k:"social", ic:"◐", t:"Dating & social", s:"Openers, small talk, presence", g:"linear-gradient(135deg,#B8925A,#E39B4B)"},
  {k:"leadership", ic:"▲", t:"Leadership", s:"Hold the room, push back, pitch", g:"linear-gradient(135deg,#3A3A36,#2E5B45)"}];
const WEAK = [
  {k:"filler", ic:"〰", t:"Filler words", s:"um, like, basically — äh, halt, quasi", cat:"voice"},
  {k:"overexplain", ic:"≡", t:"Overexplaining", s:"Five reasons where one will do", cat:"pressure"},
  {k:"apologize", ic:"✕", t:"Apologizing", s:"“Sorry to bother you…”", cat:"confidence"},
  {k:"nerves", ic:"◆", t:"Nerves under pressure", s:"Blank mind, rushing, rising tone", cat:"pressure"},
  {k:"smalltalk", ic:"☕", t:"Small talk", s:"Openers that actually start conversations", cat:"rooms"}];
const TIMES = [{k:5,ic:"5",t:"5 min a day",s:"Express: lesson, rewrite, mission"},{k:9,ic:"9",t:"9 min a day",s:"The full program day · recommended"},{k:15,ic:"15",t:"15 min a day",s:"Full day + bonus scenarios"}];
const CTXS = [{k:"de",ic:"DE",t:"Mostly German",s:"See the German version of every line"},{k:"en",ic:"EN",t:"Mostly English",s:"International clients, US interviews"},{k:"both",ic:"DE·EN",t:"Both",s:"English drills, German lines alongside"}];
const WEAK_RE = /\b(sorry|so sorry|just|maybe|possibly|i think|i guess|kind of|sort of|does that make sense|makes sense\?|if that'?s okay|no worries|no problem|um+|uh+|like|basically|actually|literally|hopefully|you know|entschuldigung|vielleicht|eigentlich|irgendwie|ich glaube|halt|quasi|äh+m?|ähm)\b/gi;

const P = () => { if (!S.prog || typeof S.prog !== "object") S.prog = { done:{}, inprog:null }; if (!S.prog.done) S.prog.done = {}; return S.prog; };
const isDone = n => !!P().done[n];
const nDone = () => Object.keys(P().done).filter(k => +k>=1 && +k<=28).length;
const unlocked = n => n === 1 || isDone(n-1);
function curDay(){ for (let n=1;n<=28;n++) if (!isDone(n)) return n; return 29; }
const dayObj = n => PROG[n-1];
const ob = () => S.ob || {};
const isFocus = d => !!ob().weak && d.weak.includes(ob().weak);
const isGoal = d => !!ob().goal && d.goal.includes(ob().goal);
function nextMilestone(){ const c = nDone(); return [7,14,28].find(m => m > c); }
function scenById(id){ return SCEN.find(s => s.id === id); }
function dayQuiz(d){ return typeof d.q === "string" ? scenById(d.q) : d.q; }
function weakCat(){ const w = WEAK.find(x => x.k === ob().weak); return w ? w.cat : "confidence"; }
const fmtDate = k => new Date(k+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"});

/* ---------- onboarding ---------- */
let obStep = 0, obDraft = {};
function needsOnboarding(){ return !S.ob || !S.ob.doneAt; }
function openOnboarding(){ obStep = 0; obDraft = Object.assign({ name:"Alex", time:9 }, S.ob||{}); $("#ob").classList.add("show"); document.body.style.overflow = "hidden"; renderOb(); }
function closeOnboarding(){ $("#ob").classList.remove("show"); document.body.style.overflow = ""; }
function obCards(list, field, cls){
  return `<div class="ob-cards ${cls||""}">${list.map(o => `<button class="ob-card ${obDraft[field]===o.k?"on":""}" data-obf="${field}" data-obv="${o.k}">
    <span class="ob-art" ${o.g?`style="background:${o.g}"`:""}><span>${o.ic}</span></span>
    <span class="ob-txt"><b>${esc(o.t)}</b><small>${esc(o.s)}</small></span><span class="ob-tick">✓</span></button>`).join("")}</div>`;
}
function renderOb(){
  const total = 6, el = $("#ob-body");
  $("#ob-prog").style.width = (obStep/total*100) + "%";
  $("#ob-back").style.visibility = obStep ? "visible" : "hidden";
  let h = "", cta = "Continue", ok = true;
  const carried = Object.keys(S.days).length;
  if (obStep === 0) {
    h = `<div class="ob-hero">
      <div class="ob-proof"><span>28 days</span><i></i><span>9 min a day</span><i></i><span>on your device</span></div>
      <h1 class="display grad">Speak like your time is valuable</h1>
      <p class="ob-sub">to fix your openers, drop the apologies and get to the point — in 28 days.</p>
      <ul class="ob-ms">
        <li><b>In 1 week</b><span>You open every meeting in three sentences.</span></li>
        <li><b>In 2 weeks</b><span>“Sorry” and “I think maybe” are gone from every ask.</span></li>
        <li><b>In 1 month</b><span>You finish the program and earn your certificate.</span></li>
      </ul>
      ${carried ? `<p class="small muted" style="margin-top:14px">Your ${S.xp} XP and practice history carry over.</p>` : ""}
    </div>`;
    cta = "Build my program";
  } else if (obStep === 1) { h = `<div class="ob-q"><div class="eyebrow">Question 1 of 4</div><h2>What do you want to sharpen first?</h2></div>${obCards(GOALS,"goal","grid")}`; ok = !!obDraft.goal; }
  else if (obStep === 2) { h = `<div class="ob-q"><div class="eyebrow">Question 2 of 4</div><h2>What costs you the most right now?</h2></div>${obCards(WEAK,"weak")}`; ok = !!obDraft.weak; }
  else if (obStep === 3) { h = `<div class="ob-q"><div class="eyebrow">Question 3 of 4</div><h2>How much time per day?</h2><p class="muted">Scarce time is the point. Pick what you’ll actually protect.</p></div>${obCards(TIMES,"time")}`; ok = !!obDraft.time; }
  else if (obStep === 4) { h = `<div class="ob-q"><div class="eyebrow">Question 4 of 4</div><h2>Which language do you work in?</h2></div>${obCards(CTXS,"ctx")}`; ok = !!obDraft.ctx; }
  else if (obStep === 5) { h = `<div class="ob-q"><div class="eyebrow">Your certificate</div><h2>Whose name goes on it?</h2><p class="muted">Shown on your day-28 certificate. Stays on this device.</p></div>
      <input class="search ob-name" id="obname" maxlength="40" value="${esc(obDraft.name||"")}" placeholder="Your name" autocomplete="name">`; ok = true; }
  else {
    const g = GOALS.find(x=>x.k===obDraft.goal), w = WEAK.find(x=>x.k===obDraft.weak);
    const focus = PROG.filter(d => d.weak.includes(obDraft.weak)).map(d=>d.d);
    h = `<div class="ob-hero">
      <div class="eyebrow">Your plan is ready</div>
      <h1 class="display" style="margin-top:8px">Articulation Certificate <span class="grad">in 28 Days</span></h1>
      <div class="ob-summary">
        <div><span>Goal</span><b>${esc(g.t)}</b></div><div><span>Focus</span><b>${esc(w.t)}</b></div>
        <div><span>Daily</span><b>${obDraft.time} min</b></div><div><span>Language</span><b>${esc(CTXS.find(x=>x.k===obDraft.ctx).t)}</b></div>
      </div>
      <p class="muted" style="margin-top:14px">All 28 days stay in order — they build on each other. Days ${focus.slice(0,6).join(", ")}${focus.length>6?"…":""} hit <b>${esc(w.t.toLowerCase())}</b> hardest and are marked as your focus.</p>
      <ul class="ob-ms" style="margin-top:16px">
        <li><b>Day 7</b><span>${MS[7].promise}</span></li><li><b>Day 14</b><span>${MS[14].promise}</span></li><li><b>Day 28</b><span>${MS[28].promise}</span></li>
      </ul></div>`;
    cta = "See the full program";
  }
  el.innerHTML = `<div class="fade">${h}</div>`;
  el.parentElement.scrollTop = 0;
  const b = $("#ob-cta"); b.disabled = !ok; b.querySelector("span").textContent = cta;
  $("#ob-alt").style.display = obStep === 6 ? "" : "none";
  const ni = $("#obname"); if (ni) ni.oninput = () => { obDraft.name = ni.value; };
}
function obNext(){
  if (obStep === 5) { const ni = $("#obname"); obDraft.name = (ni ? ni.value : obDraft.name || "").trim(); }
  if (obStep < 6) { obStep++; renderOb(); return; }
  finishOb("#program");
}
function finishOb(dest){
  S.ob = Object.assign({}, obDraft, { doneAt: S.ob && S.ob.doneAt || today() }); save(); closeOnboarding(); renderTop();
  if (dest === "start") { route(); startDay(curDay() > 28 ? 28 : curDay()); }
  else if (location.hash === dest) route(); else location.hash = dest;
}
document.addEventListener("click", e => {
  const c = e.target.closest("[data-obf]");
  if (c) { obDraft[c.dataset.obf] = c.dataset.obf === "time" ? +c.dataset.obv : c.dataset.obv; renderOb(); setTimeout(() => { if ($("#ob").classList.contains("show")) obNext(); }, 260); return; }
  if (e.target.closest("#ob-cta")) obNext();
  else if (e.target.closest("#ob-back")) { if (obStep) { obStep--; renderOb(); } }
  else if (e.target.closest("#ob-alt")) { finishOb("start"); }
});

/* ---------- shared bits ---------- */
function dayHero(d, opts){
  const n = d.d, done = isDone(n), un = unlocked(n), t = ob().time || 9;
  const steps = t === 5 ? "Lesson · rewrite · mission" : t === 15 ? "Lesson · 2 drills · bonus · mission" : "Lesson · 2 drills · 30-sec mission";
  const ms = MS[n];
  return `<div class="ad-hero">
    <div class="ad-eyebrow">Day ${n} of 28 · ${t} min${isFocus(d)?` · <span class="ad-focus">Your focus</span>`:""}</div>
    <h1 class="display">${esc(d.t)}</h1>
    <p class="ad-sub">${esc(d.p.split(/(?<=[.!?])\s/)[0])}</p>
    <div class="ad-meta"><span>${steps}</span>${ms?`<span>${ms.icon} Milestone</span>`:""}${done?`<span>✓ Done ${fmtDate(P().done[n])}</span>`:""}</div>
    ${un ? `<button class="btn btn-cta btn-block" data-act="start-day" data-d="${n}">${done ? `Redo Day ${n}` : P().inprog && P().inprog.d===n ? `Resume Day ${n}` : `Start Day ${n}`}<span class="arr">→</span></button>`
         : `<button class="btn btn-cta btn-block" disabled>🔒 Finish Day ${n-1} to unlock</button>`}
    ${opts && opts.more ? `<a class="ad-link" href="#program">See the full program →</a>` : ""}
  </div>`;
}
function fixCard(d){
  const c = ob().ctx;
  return `<div class="card"><div class="eyebrow">What you’ll fix</div>
    <div class="lbl not" style="margin-top:12px">Not that</div><p class="not-t">${esc(d.bad)}</p>
    <div class="lbl say">Say this</div><p class="say-t">${esc(d.good)}</p>
    ${c==="de"||c==="both" ? `<div class="lbl say" style="margin-top:12px;color:var(--gold)">Auf Deutsch</div><p class="say-t" style="font-size:17px">${esc(d.de)}</p>` : ""}</div>`;
}
function progressCard(){
  const c = nDone(), st = streak(), nm = nextMilestone();
  return `<div class="card streak-card">
    <div class="streak-num"><b>${st}</b><span>day${st===1?"":"s"}</span></div>
    <div><div class="toggle-row"><b>${c} of 28 days</b><span class="small muted">${S.xp} XP</span></div>
      <div class="xpbar"><b style="width:${c/28*100}%"></b></div>
      <div class="small muted" style="margin-top:6px">${nm ? `${nm-c} day${nm-c===1?"":"s"} to: ${MS[nm].promise}` : "Program complete — certificate unlocked."}</div>
      <div class="badges">${[7,14,28].map(m=>`<span class="badge ${c>=m?"on":""}" title="${esc(MS[m].name)}"><i>${MS[m].icon}</i>Day ${m}</span>`).join("")}</div>
    </div></div>`;
}

/* ---------- TODAY ---------- */
function renderToday(){
  const cd = curDay();
  const hr = new Date().getHours(), greet = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const name = (ob().name || "Alex").split(" ")[0];
  const wc = weakCat(), wk7 = WEAK.find(x=>x.k===ob().weak);
  const extras = [
    `<button class="card drill" data-act="focus-quiz"><span class="ic">${CATS[wc].icon}</span><span><b style="display:block">Focus drill${wk7?` · ${esc(wk7.t)}`:""}</b><span class="small muted">5 scenarios from your weak spot</span></span></button>`,
    `<a class="card drill" href="#speak"><span class="ic">◎</span><span><b style="display:block">Speaking Arena</b><span class="small muted">Random topic, timer, filler check</span></span></a>`,
    `<button class="card drill" data-act="workout"><span class="ic">✺</span><span><b style="display:block">Classic 5-minute mix</b><span class="small muted">Warm-up, upgrades, quiz, arena</span></span></button>`,
    `<a class="card drill" href="#tricks"><span class="ic">✦</span><span><b style="display:block">Library</b><span class="small muted">${TRICKS.length} upgrades · ${SCEN.length} scenarios</span></span></a>`];
  if (ob().goal === "social") extras.unshift(extras.splice(1,1)[0]);
  if (cd > 28) {
    $("#app").innerHTML = `<div class="stack fade">
      <div class="ad-hero"><div class="ad-eyebrow">${greet}, ${esc(name)} · Program complete</div><h1 class="display">28 days. <span class="grad">Done.</span></h1>
        <p class="ad-sub">You finished every day. Keep the edge with the library and arena — and redo any day when a big call is coming.</p>
        <a class="btn btn-cta btn-block" href="#certificate">View your certificate<span class="arr">→</span></a><a class="ad-link" href="#program">See the full program →</a></div>
      ${progressCard()}
      <div class="section-h"><h2>Keep sharp</h2></div><div class="drill-list">${extras.join("")}</div></div>`;
    return;
  }
  const d = dayObj(cd);
  $("#app").innerHTML = `<div class="stack fade">
    <div class="hello"><span class="muted">${greet}, ${esc(name)}.</span></div>
    ${dayHero(d, { more:true })}
    <div class="grid2">${fixCard(d)}${progressCard()}</div>
    <div class="section-h"><h2>Extra practice</h2><a class="link" href="#tricks">Library →</a></div>
    <div class="drill-list">${extras.join("")}</div>
  </div>`;
}

/* ---------- PROGRAM MAP ---------- */
function renderProgram(){
  const c = nDone(), cd = curDay();
  let html = `<div class="stack fade">
    <div class="ad-hero">
      <div class="ad-eyebrow">28 days · 9 min a day</div>
      <h1 class="display">Articulation Certificate <span class="grad">in 28 Days</span></h1>
      <p class="ad-sub">Speak like a man whose time is valuable — calm, clear, no apologies, no filler.</p>
      <div class="ms-row">${[7,14,28].map(m=>`<div class="ms ${c>=m?"on":""}"><b>${m===7?"In 1 week":m===14?"In 2 weeks":"In 1 month"}</b><span>${MS[m].promise}</span></div>`).join("")}</div>
      ${cd<=28 ? `<button class="btn btn-cta btn-block" data-act="start-day" data-d="${cd}">${c?`Continue · Day ${cd}`:"Start Day 1"}<span class="arr">→</span></button>` : `<a class="btn btn-cta btn-block" href="#certificate">View your certificate<span class="arr">→</span></a>`}
    </div>
    <div class="card"><div class="toggle-row"><b>${c} of 28 complete</b><span class="small muted">${streak()}-day streak</span></div><div class="xpbar"><b style="width:${c/28*100}%"></b></div>
      ${ob().weak ? `<p class="small muted" style="margin-top:8px"><span class="focus-dot"></span> marks your focus: ${esc(WEAK.find(x=>x.k===ob().weak).t.toLowerCase())}.</p>` : ""}</div>`;
  WEEKS.forEach(w => {
    html += `<div class="week-h"><span>Week ${w.n}</span><b>${esc(w.name)}</b><small>${esc(w.sub)}</small></div><ol class="path">`;
    PROG.filter(d => Math.ceil(d.d/7) === w.n).forEach(d => {
      const n = d.d, done = isDone(n), un = unlocked(n), cur = n === cd, ms = MS[n];
      html += `<li class="node ${done?"done":""} ${cur?"cur":""} ${!un?"locked":""} ${ms?"msn":""}">
        <a href="#day/${n}" class="node-a" data-locked="${un?"":n}">
          <span class="node-c">${done?"✓":!un?"<svg viewBox='0 0 24 24' width='16' height='16' fill='none' stroke='currentColor' stroke-width='2'><rect x='5' y='11' width='14' height='10' rx='2'/><path d='M8 11V7a4 4 0 0 1 8 0v4'/></svg>":n}</span>
          <span class="node-t"><small>Day ${n}${isFocus(d)?` <span class="focus-dot"></span>`:""}</small><b>${esc(d.t)}</b>${ms?`<em>${ms.icon} ${esc(ms.name)}</em>`:""}</span>
          ${cur?`<span class="node-go">Start</span>`:""}
        </a></li>`;
    });
    html += `</ol>`;
  });
  html += `<a class="card cert-tease ${isDone(28)?"on":""}" href="#certificate"><span class="ic">✦</span><span><b>Your certificate</b><small>${isDone(28)?"Unlocked — view, print or share":"Unlocks after Day 28"}</small></span></a></div>`;
  $("#app").innerHTML = html;
}

/* ---------- DAY PAGE ---------- */
function renderDay(n){
  const d = dayObj(n); if (!d) { location.hash = "#program"; return; }
  const t = ob().time || 9;
  const steps = [["Lesson","The principle, a bad vs. good example · 2 min"],["Rewrite drill","Fix a weak line in writing · 2 min"]];
  if (t !== 5) steps.push(["Speak out loud",`${d.sp.secs}-second timed drill · 2 min`],["Scenario quiz",`${t===15?4:2} real situations · 1–2 min`]);
  steps.push(["30-second mission","Say it out loud, then use it today · 1 min"]);
  const rel = d.rel.map(id => TRICKS.find(x=>x.id===id)).filter(Boolean);
  $("#app").innerHTML = `<div class="stack fade">
    <a class="link" href="#program" style="padding-left:0">← Full program</a>
    ${dayHero(d)}
    <div class="grid2">${fixCard(d)}
      <div class="card"><div class="eyebrow">Today’s ${t} minutes</div><ol class="steps" style="margin-bottom:0">${steps.map((s,i)=>`<li><span class="dot ${isDone(n)?"done":""}">${isDone(n)?"✓":i+1}</span><div><div class="t">${s[0]}</div><div class="m">${s[1]}</div></div></li>`).join("")}</ol></div>
    </div>
    ${rel.length ? `<div class="section-h"><h2>Related upgrades</h2><a class="link" href="#tricks">Library →</a></div><div class="grid2">${rel.map(trickCard).join("")}</div>` : ""}
  </div>`;
}

/* ---------- DAY FLOW ---------- */
function startDay(n){
  if (!unlocked(n)) { toast(`Finish Day ${n-1} first`); return; }
  const d = dayObj(n), t = ob().time || 9;
  const steps = ["lesson","rewrite"]; if (t !== 5) steps.push("speak","quiz"); steps.push("mission");
  const ip = P().inprog; let step = ip && ip.d === n && !isDone(n) ? Math.min(ip.step, steps.length-1) : 0;
  flow = { type:"day", d, n, steps, step, xp:0 };
  openSheet(); dayStep();
}
function dayNext(xp){ flow.xp += xp||0; flow.step++; P().inprog = { d: flow.n, step: flow.step }; save(); dayStep(); }
function dayStep(){
  const f = flow, d = f.d, n = f.n, k = f.steps[f.step], tot = f.steps.length;
  clearTimers(); setProg(f.step/tot*100);
  const lab = `Day ${n} · ${f.step+1} of ${tot}`;
  if (k === "lesson") {
    const c = ob().ctx;
    return sheetHTML(`<div class="eyebrow">${lab} · Lesson</div><h1 class="display ink" style="margin:8px 0 12px">${esc(d.t)}</h1>
      <p style="font-size:17px">${esc(d.p)}</p>
      <div class="card" style="margin-top:16px"><div class="lbl not">Not that</div><p class="not-t">${esc(d.bad)}</p><div class="lbl say">Say this</div><p class="say-t">${esc(d.good)}</p>
        ${c==="de"||c==="both"?`<div class="lbl" style="margin-top:12px;color:var(--gold)">Auf Deutsch</div><p class="say-t" style="font-size:17px">${esc(d.de)}</p>`:""}</div>
      <div class="lesson"><div class="lbl">Why it works</div><p style="margin-top:4px">${esc(d.why)}</p></div>
      <button class="btn btn-primary btn-block" style="margin-top:18px" id="dnext">Got it — to the drills →</button>`), $("#dnext").onclick = () => dayNext(10);
  }
  if (k === "rewrite") {
    sheetHTML(`<div class="eyebrow">${lab} · Rewrite drill</div><h2 style="margin:8px 0 12px">Rewrite it like your time is valuable</h2>
      <div class="card"><div class="lbl not">Weak version</div><p style="margin-top:4px;font-size:17px">${esc(d.rw.bad)}</p></div>
      <textarea class="inp" id="rwi" style="margin-top:14px;min-height:110px" placeholder="Your version — short, calm, specific. No sorry, no maybe, no filler."></textarea>
      <div id="rwo"></div>
      <button class="btn btn-primary btn-block" style="margin-top:14px" id="rwb">Check my version</button>`);
    $("#rwb").onclick = () => {
      const v = $("#rwi").value.trim();
      if ($("#rwb").dataset.checked) return dayNext(10);
      const hits = v ? (v.match(WEAK_RE) || []).map(x=>x.toLowerCase()) : [];
      const wv = v ? v.split(/\s+/).length : 0, wo = d.rw.bad.split(/\s+/).length, wm = d.rw.model.split(/\s+/).length;
      $("#rwo").innerHTML = `<div class="fade">${v ? `<div class="stats" style="margin-top:14px"><div class="stat"><b>${wo}</b><span>words before</span></div><div class="stat"><b style="color:${wv<=wm*1.4?"var(--green)":"var(--gold)"}">${wv}</b><span>your words</span></div><div class="stat"><b style="color:${hits.length?"var(--red)":"var(--green)"}">${hits.length}</b><span>weak words</span></div></div>
        <p class="small" style="margin-top:8px">${hits.length ? `Still in there: ${[...new Set(hits)].map(h=>`<mark>${esc(h)}</mark>`).join(" ")}. Cut them and read it again.` : "Clean — no apologies, hedges or filler detected."}${wv>wm*1.6?" It’s still long — could you cut it in half?":""}</p>` : `<p class="note" style="margin-top:14px">No version written — read the model answer out loud instead.</p>`}
        <div class="card" style="margin-top:12px;border-color:var(--sage)"><div class="lbl say">Model answer</div><p class="say-t">${esc(d.rw.model)}</p></div></div>`;
      $("#rwb").dataset.checked = "1"; $("#rwb").textContent = "Next →";
    };
    return;
  }
  if (k === "speak") {
    return runArena({ topic:d.sp.prompt, fw:FW.find(x=>x.id===d.sp.fw) || FW[0], secs:d.sp.secs, inFlow:true, head:`${lab} · Speak out loud`, onDone: () => dayNext(20) });
  }
  if (k === "quiz") {
    const main = dayQuiz(d), wc = weakCat(), r = rng(hash("day:"+n));
    const pool = shuffle(SCEN.filter(s => s.cat === wc && s.id !== (main && main.id)), r);
    const extra = shuffle(SCEN.filter(s => s.id !== (main && main.id) && !pool.slice(0,1).includes(s)), r);
    const items = [main, pool[0]].concat((ob().time||9) === 15 ? extra.slice(0,2) : []).filter(Boolean);
    return runQuiz(items, () => dayNext(0), `${lab} · Quiz`, true);
  }
  if (k === "mission") {
    const real = window.MISSIONS[(n-1) % window.MISSIONS.length]; const C = 2*Math.PI*96;
    sheetHTML(`<div class="eyebrow">${lab} · 30-second mission</div><h2 style="margin:8px 0 14px">Say it out loud</h2>
      <div class="card mission"><p class="big" style="margin-top:0">${esc(d.m)}</p></div>
      <div class="ring-wrap"><svg viewBox="0 0 220 220"><circle class="ring-bg" cx="110" cy="110" r="96"/><circle class="ring-fg" id="ring" cx="110" cy="110" r="96" stroke-dasharray="${C}" stroke-dashoffset="0" style="stroke:var(--gold)"/></svg><div class="ring-label"><b id="tl">30</b><span id="tphase">seconds</span></div></div>
      <div class="card"><div class="eyebrow">Use it today</div><p style="margin-top:6px">${esc(real)}</p></div>
      <div class="stack" style="margin-top:16px"><button class="btn btn-dark btn-block" id="mgo">▶ Start 30 seconds</button><button class="btn btn-primary btn-block" id="mdone">Complete Day ${n} ✓</button></div>`);
    $("#mgo").onclick = () => {
      clearTimers(); const t0 = Date.now(); vibrate(40); $("#mgo").textContent = "Speaking…"; $("#mgo").disabled = true;
      timers.push(setInterval(() => { const el = Math.min(30,(Date.now()-t0)/1000), tl = $("#tl"); if (!tl) return; tl.textContent = Math.ceil(30-el); $("#ring").style.strokeDashoffset = C*(el/30);
        if (el >= 30) { clearTimers(); vibrate([40,30,40]); tl.textContent = "✓"; $("#tphase").textContent = "done"; $("#mgo").textContent = "↻ Again"; $("#mgo").disabled = false; } }, 200));
    };
    $("#mdone").onclick = () => completeDay();
    return;
  }
}
function completeDay(){
  const f = flow, n = f.n, first = !isDone(n);
  clearTimers();
  if (first) { P().done[n] = today(); f.xp += 50; }
  S.xp += f.xp; P().inprog = null;
  if (!S.days[today()]) S.days[today()] = { xp: f.xp, day: n }; else S.days[today()].xp = (S.days[today()].xp||0) + f.xp;
  save(); renderTop(); setProg(100); vibrate([30,40,30]);
  const ms = first && MS[n], nx = n < 28 ? dayObj(n+1) : null;
  sheetHTML(`<div style="text-align:center;padding-top:22px">
    <div class="confetti">${ms ? ms.icon : "✓"}</div>
    <div class="eyebrow" style="margin-top:6px">Day ${n} of 28</div>
    <h1 class="display ink" style="margin-top:6px">Day ${n} complete</h1>
    <p class="muted" style="margin-top:8px">Nine minutes, invested deliberately. That’s how a high-value habit is built.</p>
    <div class="stats" style="margin:22px 0"><div class="stat"><b>${streak()}</b><span>day streak</span></div><div class="stat"><b>${nDone()}/28</b><span>days done</span></div><div class="stat"><b>+${f.xp}</b><span>XP</span></div></div></div>
    ${ms ? `<div class="ms-card"><div class="ms-badge">${ms.icon}</div><div><div class="ad-eyebrow">Milestone unlocked</div><b>${esc(ms.name)}</b><p>${esc(ms.promise)}</p></div></div>` : ""}
    ${nx ? `<div class="card" style="margin-top:14px"><div class="eyebrow">Day ${n+1} unlocked</div><h3 style="margin-top:4px">${esc(nx.t)}</h3><p class="small muted" style="margin-top:4px">Short on days? You can catch up — start it now or come back tomorrow.</p></div>
      <div class="stack" style="margin-top:16px"><button class="btn btn-cta btn-block" data-act="start-day" data-d="${n+1}">Start Day ${n+1} now<span class="arr">→</span></button><button class="btn btn-ghost btn-block" data-act="close-sheet">Done for today</button></div>`
      : `<div class="stack" style="margin-top:16px"><a class="btn btn-cta btn-block" href="#certificate">Claim your certificate<span class="arr">→</span></a><button class="btn btn-ghost btn-block" data-act="close-sheet">Back</button></div>`}`);
  flow = { type:"done" };
}

/* ---------- CERTIFICATE ---------- */
function drawCert(cv, name, dateStr){
  const W = 1600, H = 1130, x = cv.getContext("2d"); cv.width = W; cv.height = H;
  const serif = '"Fraunces", Georgia, serif', sans = '"Inter", Arial, sans-serif';
  x.fillStyle = "#FFFCF5"; x.fillRect(0,0,W,H);
  x.strokeStyle = "#B8925A"; x.lineWidth = 6; x.strokeRect(40,40,W-80,H-80); x.lineWidth = 2; x.strokeRect(62,62,W-124,H-124);
  x.fillStyle = "#1C1C1A"; x.fillRect(62,62,W-124,150);
  x.textAlign = "center"; x.fillStyle = "#E3B26B"; x.font = `700 26px ${sans}`;
  x.fillText("ARTICULATE  ·  28-DAY PROGRAM", W/2, 125);
  x.fillStyle = "#FFFCF5"; x.font = `600 44px ${serif}`; x.fillText("Speak like your time is valuable", W/2, 182);
  x.fillStyle = "#2E5B45"; x.font = `700 24px ${sans}`; x.fillText("CERTIFICATE OF COMPLETION", W/2, 300);
  x.fillStyle = "#77756C"; x.font = `400 30px ${sans}`; x.fillText("This certificate is presented to", W/2, 370);
  x.fillStyle = "#1C1C1A"; let fs = 96; x.font = `600 ${fs}px ${serif}`; while (x.measureText(name).width > W-320 && fs > 40) { fs -= 4; x.font = `600 ${fs}px ${serif}`; }
  x.fillText(name, W/2, 480);
  x.strokeStyle = "#B8925A"; x.lineWidth = 2; x.beginPath(); x.moveTo(W/2-360, 512); x.lineTo(W/2+360, 512); x.stroke();
  x.fillStyle = "#3A3A36"; x.font = `400 30px ${sans}`;
  x.fillText("for completing all 28 days of the Articulate program:", W/2, 575);
  x.fillText("openers, clean asks, composure, negotiation and the final pitch.", W/2, 618);
  const ms = [[7,"Three-sentence opener"],[14,"No sorry, no maybe"],[28,"Final pitch delivered"]];
  ms.forEach((m,i) => { const cx = W/2 + (i-1)*400;
    x.beginPath(); x.arc(cx, 720, 54, 0, Math.PI*2); x.fillStyle = i===2 ? "#B8925A" : "#2E5B45"; x.fill();
    x.fillStyle = "#FFFCF5"; x.font = `700 24px ${sans}`; x.fillText("Day "+m[0], cx, 728);
    x.fillStyle = "#1C1C1A"; x.font = `600 24px ${sans}`; x.fillText(m[1], cx, 810); });
  x.fillStyle = "#1C1C1A"; x.font = `600 30px ${serif}`; x.fillText(dateStr, W/2-380, 920); x.fillText("Self-issued", W/2+380, 920);
  x.strokeStyle = "#D8CFBC"; x.beginPath(); x.moveTo(W/2-560, 940); x.lineTo(W/2-200, 940); x.moveTo(W/2+200, 940); x.lineTo(W/2+560, 940); x.stroke();
  x.fillStyle = "#77756C"; x.font = `500 20px ${sans}`; x.fillText("DATE COMPLETED", W/2-380, 972); x.fillText("ISSUED BY THE ARTICULATE APP", W/2+380, 972);
  x.font = `400 19px ${sans}`; x.fillText("A personal practice record generated by the Articulate app. Not an official accreditation or qualification.", W/2, 1040);
}
function renderCert(){
  if (!isDone(28)) {
    const left = 28 - nDone();
    $("#app").innerHTML = `<div class="stack fade"><a class="link" href="#program" style="padding-left:0">← Full program</a>
      <div class="ad-hero"><div class="ad-eyebrow">Certificate · locked</div><h1 class="display">Earn it in <span class="grad">${left} more day${left===1?"":"s"}</span></h1>
        <p class="ad-sub">Finish Day 28 — the Final Pitch — and your certificate unlocks here, with your name and completion date. Printable and shareable as an image.</p>
        ${curDay()<=28?`<button class="btn btn-cta btn-block" data-act="start-day" data-d="${curDay()}">Continue · Day ${curDay()}<span class="arr">→</span></button>`:""}</div>
      ${progressCard()}</div>`;
    return;
  }
  const name = (S.cert && S.cert.name) || ob().name || "Alex", date = fmtDate(P().done[28]);
  $("#app").innerHTML = `<div class="stack fade"><a class="link no-print" href="#program" style="padding-left:0">← Full program</a>
    <div class="hero no-print"><div class="eyebrow">Day 28 complete</div><h1 style="margin-top:6px">Your certificate</h1><p class="muted">Self-issued by this app as a record of your practice — not an official accreditation.</p></div>
    <img class="cert-img" id="certimg" alt="Articulate certificate of completion for ${esc(name)}">
    <div class="card no-print"><div class="eyebrow" style="margin-bottom:8px">Name on certificate</div><input class="search" id="certname" maxlength="40" value="${esc(name)}" style="margin:0"></div>
    <div class="grid2 no-print" style="grid-template-columns:1fr 1fr 1fr"><button class="btn btn-primary" data-act="cert-dl">Save</button><button class="btn btn-dark" data-act="cert-share">Share</button><button class="btn btn-ghost" data-act="cert-print">Print</button></div>
  </div>`;
  const cv = document.createElement("canvas"); window.__certCanvas = cv;
  const paint = () => { const nm = ($("#certname") ? $("#certname").value.trim() : name) || "Alex"; drawCert(cv, nm, date); const img = $("#certimg"); if (img) img.src = cv.toDataURL("image/png"); };
  paint(); (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(paint);
  $("#certname").oninput = () => { S.cert = { name: $("#certname").value.trim(), date: P().done[28] }; save(); paint(); };
}
function certAction(a){
  const cv = window.__certCanvas; if (!cv) return;
  const fname = `articulate-certificate-${P().done[28]||today()}.png`;
  const dl = () => { const l = document.createElement("a"); l.href = cv.toDataURL("image/png"); l.download = fname; document.body.appendChild(l); l.click(); l.remove(); };
  if (a === "cert-dl") dl();
  else if (a === "cert-print") window.print();
  else if (a === "cert-share") {
    cv.toBlob(b => { try { const file = new File([b], fname, { type:"image/png" });
      if (navigator.canShare && navigator.canShare({ files:[file] })) navigator.share({ files:[file], title:"Articulate — 28-day certificate" }).catch(()=>{});
      else { dl(); toast("Sharing isn’t supported here — image saved instead"); } } catch(e){ dl(); } }, "image/png");
  }
}

/* ---------------- global events ---------------- */
document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id;
  if (a === "close-sheet") closeSheet();
  else if (a === "start-day") { const n = +el.dataset.d; if ($("#sheet").classList.contains("show")) { clearTimers(); } startDay(n); }
  else if (a === "focus-quiz") { const c = weakCat(); startQuiz(shuffle(SCEN.filter(s=>s.cat===c)).concat(shuffle(SCEN.filter(s=>s.cat!==c))).slice(0,5), "Focus drill"); }
  else if (a === "cert-dl" || a === "cert-share" || a === "cert-print") certAction(a);
  else if (a === "redo-ob") openOnboarding();
  else if (a === "workout") startWorkout();
  else if (a === "bonus") { if (flow) { flow = null; } $("#sheet").classList.contains("show") ? (clearTimers(), bonusInPlace()) : bonus(); }
  else if (a === "mission-accept") { completeStep(4, 10); }
  else if (a === "fav") {
    const i = S.favs.indexOf(id); if (i>=0) S.favs.splice(i,1); else S.favs.push(id); save();
    toast(i>=0 ? "Removed from Vault" : "Saved to Vault ★");
    document.querySelectorAll(`.star[data-id="${id}"]`).forEach(s=>s.classList.toggle("on", i<0));
    if (tab==="vault" && vTab==="saved" && !$("#sheet").classList.contains("show")) renderVault();
  }
  else if (a === "why") { const c = el.closest(".trick"); c.classList.toggle("open"); el.textContent = c.classList.contains("open") ? "Hide" : "Why it works"; }
  else if (a === "quiz") { const cat = el.dataset.cat; const items = cat==="all" ? shuffle(SCEN).slice(0,10) : shuffle(SCEN.filter(s=>s.cat===cat)); startQuiz(items, cat==="all"?"Mixed challenge":CATS[cat].name); }
  else if (a === "new-topic") { let t; do { t = shuffle(window.TOPICS)[0]; } while (t === arenaCfg.topic); arenaCfg.topic = t; renderSpeak(); }
  else if (a === "arena-go") { flow = { type:"arena" }; openSheet(); setProg(0); runArena({ topic:arenaCfg.topic, fw:FW.find(f=>f.id===arenaCfg.fw), secs:arenaCfg.secs, mic:arenaCfg.mic }); }
  else if (a === "add-note") { const v = $("#ninp").value.trim(); if (!v) return; S.notes.push({ id: Date.now().toString(36), t: v }); save(); toast("Saved to cheat sheet"); renderVault(); }
  else if (a === "del-note") { S.notes = S.notes.filter(n=>n.id!==id); save(); renderVault(); }
  else if (a === "drill") openDrill(el.dataset.d);
  else if (a === "export") { const blob = new Blob([JSON.stringify(S,null,2)],{type:"application/json"}); const u = URL.createObjectURL(blob); const l = document.createElement("a"); l.href=u; l.download=`articulate-progress-${today()}.json`; l.click(); setTimeout(()=>URL.revokeObjectURL(u),1000); }
  else if (a === "reset") { if (confirm("Reset all streaks, XP, saved phrases and notes on this device?")) { S = def(); save(); renderTop(); renderVault(); toast("All data reset"); openOnboarding(); } }
});
function bonusInPlace(){ S.bonus=(S.bonus||0)+1; save(); flow = { type:"quiz" }; runQuiz(shuffle(SCEN).slice(0,5), () => closeSheet(), "Bonus round", false); }
document.addEventListener("click", e => { const l = e.target.closest("[data-locked]"); if (l && l.dataset.locked) { e.preventDefault(); toast(`Finish Day ${l.dataset.locked-1} to unlock Day ${l.dataset.locked}`); } }, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#sheet").classList.contains("show")) closeSheet(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !$("#sheet").classList.contains("show") && tab === "today") renderToday(); });
window.addEventListener("hashchange", () => { if ($("#sheet").classList.contains("show")) { clearTimers(); $("#sheet").classList.remove("show"); document.body.style.overflow=""; flow=null; } route(); });

renderTop(); route();
if (needsOnboarding()) openOnboarding();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(()=>{});
})();
