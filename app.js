{
"use strict";
const app = document.getElementById("app");
let LKEY = "jlpt-n1-game-v1";
const IV = [0,1,2,4,7,15,30];          // 间隔天数（盒子 0-6）
const GOAL = 60;                        // 每日目标答题数
const VOCAB_FROM = 17;                  // N1 的 17-19 单元为词汇
let LVKEY = "jlpt-vocab-v1";          // 背单词进度（本机）
let LEVELS = ["N5","N4","N3","N2","N1","网络"];
let LVNAME = {N5:"N5",N4:"N4",N3:"N3",N2:"N2",N1:"N1","网络":"网络用语"};
let VLV = ["N5","N4","N3","N2","N1"];  // 有单词的级别
const VB = 0, VD = 1, VO = 2, VM = 3, VS = 4, VT = 5, VK = 6;   // 单词进度数组下标：盒子、到期日、答对、答错、拼对、时间
const TOPICS = ["留学生活","宿舍","打工","韩语课","考试","寒假","朋友","家人","旅行","新闻","工作","健康","天气","手机","购物","吃饭","搬家","兴趣爱好"];

let G = [], BY = {}, UNITS = [], D = [];
let P = blank();
let view = {page:"home", unit:0, open:-1, q:"", ltab:"all", vq:"", vtab:"all", vmore:200};
let PV = {};           // 单词进度 {级别:{key:[b,due,ok,miss,sp,t]}}
let V = null, VBY = {}, VL = {}, vLoading = null, vPct = "";
let R = null;          // 当前关卡
let cloud = {ref:null, state:"local", timer:0, busy:false, dirty:false, vref:{}, vdirty:{}, vbusy:{}, vagain:{}};
let sample = null, tts = null;

/* ---------- 语言：日语 / 韩语（各自一套数据和存档） ---------- */
const LANGS = {
  ja: {tl:"ja", hl:"ko", tn:"日语", hn:"韩语", lkey:"jlpt-n1-game-v1", vkey:"jlpt-vocab-v1",
       levels:["N5","N4","N3","N2","N1","网络"], lvname:{N5:"N5",N4:"N4",N3:"N3",N2:"N2",N1:"N1","网络":"网络用语"},
       vlv:["N5","N4","N3","N2","N1"], vdef:"N3", items:"items.json", diff:"diff.json", vocab:"vocab.tsv",
       doc:"state", vdoc: L => "vocab" + L},
  ko: {tl:"ko", hl:"ja", tn:"韩语", hn:"日语", lkey:"topik-game-v1", vkey:"topik-vocab-v1",
       levels:["1급","2급","3급","4급","5급","6급","网络"], lvname:{"1급":"1급","2급":"2급","3급":"3급","4급":"4급","5급":"5급","6급":"6급","网络":"网络用语"},
       vlv:["1급","2급","3급","4급","5급","6급"], vdef:"3급", items:"ko_items.json", diff:"ko_diff.json", vocab:"ko_vocab.tsv",
       doc:"kstate", vdoc: L => "kvocab" + parseInt(L, 10)}
};
const LANGKEY = "jk-lang-v1";
let LANG = "ja", LC = LANGS.ja, TL = "ja", HL = "ko", TN = "日语", HN = "韩语";
const ST = {};
function mkState(l){ return {lang:l, P:blank(), PV:{}, G:[], BY:{}, UNITS:[], D:[], V:null, VBY:{}, VL:{}, vLoading:null, vPct:"", cloud:{ref:null, state:"local", timer:0, busy:false, dirty:false, vref:{}, vdirty:{}, vbusy:{}, vagain:{}}, inited:false, loaded:false, loading:false, failed:false} }
/* 把当前语言的全局变量写回它自己的存档对象 */
function CS(){ const s = ST[LANG]; Object.assign(s, {P, PV, G, BY, UNITS, D, V, VBY, VL, vLoading, vPct, cloud}); return s }
function useState(l){
  const s = ST[l]; LANG = l; LC = LANGS[l];
  ({P, PV, G, BY, UNITS, D, V, VBY, VL, vLoading, vPct, cloud} = s);
  LKEY = LC.lkey; LVKEY = LC.vkey; LEVELS = LC.levels; LVNAME = LC.lvname; VLV = LC.vlv;
  TL = LC.tl; HL = LC.hl; TN = LC.tn; HN = LC.hn;
  document.documentElement.dataset.lang = l;
}
function isKo(){ return LANG === "ko" }
function vLv(){ return VLV.includes(curLv()) ? curLv() : LC.vdef }

/* ---------- 工具 ---------- */
function blank(){ return {v:1, it:{}, xp:0, day:0, today:0, streak:0, last:0, rounds:0, best:{m:0, s:0}, diff:{}, lvl:"", lvlT:0} }
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])) }
function shuffle(a){ a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
function norm(s){ return String(s).normalize("NFKC").replace(/[\s~〜～・·.,!?。、，！？「」『』（）()"'“”‘’…ー―\-]/g, "").toLowerCase() }
function today(){ const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) }
function rec(n){ return P.it[n] || (P.it[n] = {b:0, due:0, ch:0, sp:0, use:0, miss:0, seen:0, t:0}) }
function touch(n){ rec(n).t = Date.now() }
function jt(j){ return String(j).replace(isKo() ? /\|/g : / /g, "") }
function shortCn(g){ return String(g.cn).split(/[。；;]/)[0].slice(0, 18) }
function koShort(g){ return String(g.ko).split("/")[0].trim() }
function glv(g){ return g.lv || "N1" }
function isV(g){ return (!isKo() && g.u >= VOCAB_FROM && g.u < 100) || glv(g) === "网络" }
function curLv(){ if (LEVELS.includes(P.lvl)) return P.lvl; if (isKo()) return LC.vdef; return Object.keys(P.it).some(k => +k <= 198 && P.it[k].seen > 0) ? "N1" : "N3" }
function lvItems(L){ return G.filter(g => glv(g) === L) }
function hl(text, a, cls){ const i = a ? text.indexOf(a) : -1; return i < 0 ? esc(text) : esc(text.slice(0, i)) + "<mark>" + esc(a) + "</mark>" + esc(text.slice(i + a.length)) }
function blankJ(e){ const s = jt(e.j), i = s.indexOf(e.a); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<span class="blank"></span>' + esc(s.slice(i + e.a.length)) }
function pick(a){ return a[Math.floor(Math.random() * a.length)] }

function lv(n){
  const p = P.it[n];
  if (!p) return {know:false, write:false, use:false, master:false, started:false, due:false};
  const know = p.ch >= 1, write = p.sp >= 2, use = p.use >= 1;
  return {know, write, use, master: know && write && use && p.b >= 3, started: p.seen > 0, due: p.seen > 0 && p.due <= today()};
}
function dueList(){ return G.filter(g => lv(g.n).due).sort((a, b) => rec(a.n).due - rec(b.n).due) }
function weakness(n){ const p = P.it[n]; if (!p || !p.seen) return 5; return (lv(n).master ? 0 : 3) + p.miss * 1.5 - p.b - p.sp * 0.3 }

/* ---------- 存档：本机 + 账号私有文档 ---------- */
function loadLocal(S){ try { const t = localStorage.getItem(LANGS[S.lang].lkey); if (t) { const o = JSON.parse(t); if (o && o.it) { S.P = Object.assign(blank(), o); S.P.best = Object.assign({m:0, s:0}, o.best); S.P.diff = Object.assign({}, o.diff) } } } catch (e) {} }
function saveLocal(S){ S = S || CS(); try { localStorage.setItem(LANGS[S.lang].lkey, JSON.stringify(S.P)) } catch (e) {} }
function mergeIn(r, S){
  const P = S.P;
  if (!r || typeof r !== "object") return;
  const ri = r.it || {};
  for (const k of Object.keys(ri)) {
    const a = P.it[k], b = ri[k];
    if (!a || (b && (b.t || 0) > (a.t || 0))) P.it[k] = Object.assign({b:0,due:0,ch:0,sp:0,use:0,miss:0,seen:0,t:0}, b);
  }
  P.xp = Math.max(P.xp || 0, r.xp || 0);
  P.rounds = Math.max(P.rounds || 0, r.rounds || 0);
  if (r.best) P.best = {m: Math.max(P.best.m || 0, r.best.m || 0), s: Math.max(P.best.s || 0, r.best.s || 0)};
  if (r.lvl && (r.lvlT || 0) > (P.lvlT || 0)) { P.lvl = r.lvl; P.lvlT = r.lvlT }
  if (r.diff && typeof r.diff === "object") for (const k of Object.keys(r.diff)) P.diff[k] = Math.max(P.diff[k] || 0, +r.diff[k] || 0);
  if ((r.last || 0) > (P.last || 0)) { P.last = r.last; P.streak = r.streak || 0 }
  else if (r.last === P.last) P.streak = Math.max(P.streak || 0, r.streak || 0);
  if ((r.day || 0) > (P.day || 0)) { P.day = r.day; P.today = r.today || 0 }
  else if (r.day === P.day) P.today = Math.max(P.today || 0, r.today || 0);
}
function changed(){ const S = CS(); saveLocal(S); if (S.cloud.ref) { clearTimeout(S.cloud.timer); S.cloud.timer = setTimeout(() => push(S), 1500) } }
function push(S){
  S = S || CS(); const cloud = S.cloud;
  if (!cloud.ref) return;
  if (cloud.busy) { cloud.dirty = true; return }
  cloud.busy = true; cloud.dirty = false;
  const body = JSON.parse(JSON.stringify(S.P));
  cloud.ref.set(body).then(() => { cloud.state = "ok" }).catch(() => { cloud.state = "err" }).then(() => {
    cloud.busy = false; syncNote(); if (cloud.dirty) push(S);
  });
}
let dbP = null;
function getDb(){
  if (dbP) return dbP;
  if (!window.claude || typeof window.claude.use !== "function") return dbP = Promise.resolve(null);
  dbP = Promise.all([window.claude.use("db"), window.claude.use("user")]).then(async ([db, user]) => {
    if (!db || !user) return null;
    const id = await user.id(); return id ? {db, id} : null;
  });
  dbP.catch(() => { dbP = null });
  return dbP;
}
function withTimeout(p, ms){ let tm; return Promise.race([p, new Promise((_, rej) => { tm = setTimeout(() => rej(new Error("timeout")), ms) })]).finally(() => clearTimeout(tm)) }
/* 每种语言各读各的文档；读到了（或确认不存在）才允许写回，避免覆盖云端 */
function initCloud(S){
  const lc = LANGS[S.lang], cloud = S.cloud;
  getDb().then(async x => {
    if (!x) return;
    const base = "data/users/" + x.id + "/";
    const ref = x.db.doc(base + lc.doc);
    const snap = await withTimeout(ref.get(), 10000);
    if (snap.exists) mergeIn(snap.data(), S);
    cloud.ref = ref;
    await Promise.all(lc.vlv.map(async L => {
      const vr = x.db.doc(base + lc.vdoc(L));
      try {
        const vs = await withTimeout(vr.get(), 10000);
        if (vs.exists) vMergeIn(L, vs.data(), S);
        cloud.vref[L] = vr;
      } catch (e) {}
    }));
    vSaveLocal(S);
    cloud.state = "ok"; saveLocal(S);
    if (LANG === S.lang) { if (!R) render(); else syncNote() }
    push(S); lc.vlv.forEach(L => { if (cloud.vref[L] && S.PV[L] && Object.keys(S.PV[L]).length) vPush(L, S) });
  }).catch(() => { cloud.state = "err"; if (LANG === S.lang) syncNote() });
}
const STANDALONE = !window.claude || typeof window.claude.use !== "function";
function initAI(){
  if (STANDALONE) {
    // 独立网页版：用浏览器自带的朗读
    if ("speechSynthesis" in window) tts = {speak(text, o){ try { const u = new SpeechSynthesisUtterance(text); u.lang = (o && o.language) === "ko" ? "ko-KR" : "ja-JP"; const v = speechSynthesis.getVoices().find(x => x.lang && x.lang.replace("_", "-").startsWith(u.lang.slice(0, 2))); if (v) u.voice = v; speechSynthesis.cancel(); speechSynthesis.speak(u) } catch (e) {} return Promise.resolve() }};
    return;
  }
  window.claude.use("sample").then(s => { sample = s }).catch(() => {});
  window.claude.use("tts").then(t => { tts = t; if (!R) render() }).catch(() => {});
}
function syncText(){
  if (STANDALONE) return ["", "网页版：进度存在这台设备的浏览器里（换设备或清缓存会丢）。"];
  if (cloud.state === "ok") return ["ok", "进度已存到你的账号里，换设备、清缓存都不会丢。"];
  if (cloud.state === "err") return ["", "账号存档暂时没连上，进度先存在这台设备上，稍后会再试。"];
  return ["", "正在连接账号存档…（未连上前，进度先存在这台设备上）"];
}
function syncNote(){ const el = document.getElementById("sync"); if (el) { const [c, t] = syncText(); el.className = "sync " + c; el.textContent = t } }
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "hidden") return;
  if (ST[LANG] && ST[LANG].inited) CS();
  for (const l of Object.keys(ST)) {
    const S = ST[l]; if (!S.inited) continue;
    saveLocal(S); vSaveLocal(S); clearTimeout(S.cloud.timer); push(S);
    LANGS[l].vlv.forEach(L => { if (S.cloud.vdirty[L]) { clearTimeout(S.cloud.vdirty[L]); S.cloud.vdirty[L] = 0; vPush(L, S) } });
  }
});

function answered(){
  const d = today();
  if (P.day !== d) { P.day = d; P.today = 0 }
  P.today++;
  if (P.last !== d) { P.streak = (P.last === d - 1 ? (P.streak || 0) : 0) + 1; P.last = d }
}
function streakNow(){ const d = today(); return (P.last === d || P.last === d - 1) ? (P.streak || 0) : 0 }

/* ---------- 发音 ---------- */
function sayBtn(text, lang){ return tts ? '<button class="say" data-a="say" data-l="' + lang + '" data-t="' + esc(text) + '" aria-label="朗读' + (lang === "ja" ? "日语" : "韩语") + '">' + (lang === "ja" ? "日" : "한") + '</button>' : "" }
function say(text, lang){ if (!tts) return; tts.speak(text, {language: lang}).catch(() => {}) }
/* mode: full（全显示）| blank（日语挖空，显示韩语提示）| plain（不高亮） */
function sentHtml(e, mode){
  const j = jt(e.j);
  const jh = mode === "blank" ? blankJ(e) : mode === "plain" ? esc(j) : hl(j, e.a);
  const kh = mode === "plain" ? esc(e.ko) : hl(e.ko, e.ka);
  let h = '<div class="sent"><div class="t"><div class="j" lang="' + TL + '">' + jh + '</div>';
  h += '<div class="k" lang="' + HL + '">' + kh + '</div><div class="z">' + esc(e.c) + '</div></div>';
  if (mode !== "blank" && tts) h += '<div class="says">' + sayBtn(j, TL) + sayBtn(e.ko, HL) + '</div>';
  return h + '</div>';
}
function koChip(g){ return '<div class="kochip"><i>' + HN + '</i><span class="ko" lang="' + HL + '">' + esc(g.ko) + '</span></div>' }
function cardHtml(g){
  let h = koChip(g) + '<div class="mean">' + esc(g.cn) + '</div><div class="rule"><b>' + (isV(g) ? "词性·搭配" : "接续") + '</b>　' + esc(g.rule) + '</div>';
  if (g.note) h += '<div class="warn">💡 ' + esc(g.note) + '</div>';
  return h + g.ex.map(e => sentHtml(e)).join("");
}
function formHtml(g){ return esc(g.form) + (g.read && g.read !== g.form ? '<small>' + esc(g.read) + '</small>' : "") }

/* ---------- 主页 ---------- */
function mapHtml(units){
  return '<div class="map">' + units.map(u => {
    const ms = u.ids.filter(n => lv(n).master).length, du = u.ids.some(n => lv(n).due);
    const st = u.ids.filter(n => lv(n).started).length;
    const p = Math.round(ms / u.ids.length * 100);
    return '<button class="node' + (ms === u.ids.length ? " done" : "") + (du ? " due" : "") + '" data-a="unit" data-u="' + u.u + '"><span class="disc" style="--p:' + p + '" data-n="' + u.k + '"></span><span><span class="nm">' + esc(u.t) + '</span><br><span class="mt">' + u.ids.length + ' 条 · 掌握 ' + ms + ' · 学过 ' + st + (du ? " · 有到期复习" : "") + '</span></span></button>';
  }).join("") + '</div>';
}
function homeHtml(){
  const S0 = ST[LANG];
  if (!S0.loaded) return '<header class="hero"><h1>日韩闯关<small>日语 N5–N1 · 韩语 1–6급</small></h1>' + langSwHtml() + '</header>' + (S0.failed ? '<p class="muted">' + TN + '题库载入失败，请检查网络后重试。</p><div class="row"><button class="btn go" data-a="retry">重新载入</button></div>' : '<p class="muted">正在载入' + TN + '题库…</p>');
  const L = curLv(), mine = lvItems(L);
  const m = mine.filter(g => lv(g.n).master).length, started = mine.filter(g => lv(g.n).started).length;
  const gdue = dueList().length, vdue = vDueKeys().length, due = gdue + vdue;
  const tc = P.day === today() ? P.today : 0;
  const DL = D.filter(d => (d.lv || "N1") === L);
  const dd = DL.filter(d => (P.diff[d.id] || 0) >= d.qs.length).length;
  const vm = VLV.includes(L) ? Object.keys(PV[L] || {}).filter(k => vMaster(k)).length : 0;
  let h = '<header class="hero"><h1>日韩闯关<small>日语 N5–N1 · 韩语 1–6급</small></h1>' + langSwHtml() + '<p class="sub">' + (isKo() ? "韩语语法、单词和网络用语都配上日语对应说法" : "日语语法、单词和网络用语都配上韩语对应说法") + '，日韩一起记。认得 → 会写 → 会用，答错的会隔几天回来找你。</p>';
  h += '<div class="lvtabs" role="group" aria-label="选择级别">' + LEVELS.map(x => '<button data-a="lvl" data-v="' + x + '" aria-pressed="' + (x === L) + '">' + LVNAME[x] + '</button>').join("") + '</div>';
  h += '<div class="stats"><div class="stat"><b>' + m + '</b><span>' + (L === "网络" ? "用语" : "语法") + '掌握/' + mine.length + '</span></div><div class="stat"><b>' + (VLV.includes(L) ? vm : started) + '</b><span>' + (VLV.includes(L) ? "单词掌握" : "学过") + '</span></div><div class="stat"><b>' + streakNow() + '</b><span>连续天数</span></div><div class="stat"><b>' + (P.xp || 0) + '</b><span>经验值</span></div></div>';
  h += '<div><div class="row" style="justify-content:space-between;font-size:14px;margin-bottom:6px"><span>今日目标 ' + Math.min(tc, GOAL) + '/' + GOAL + ' 题</span><span>' + (tc >= GOAL ? "完成了！" : "还差 " + (GOAL - tc) + " 题") + '</span></div><div class="goal"><i style="width:' + Math.min(100, tc / GOAL * 100) + '%"></i></div></div></header>';
  h += '<div class="sync" id="sync"></div>';
  h += '<div class="quick">';
  h += '<button class="qc hot" data-a="review"' + (due ? "" : " disabled") + '><b>今日复习 ' + due + ' 条</b><span>' + (due ? "语法 " + gdue + " · 单词 " + vdue + "（各级别合计）" : "今天没有到期的，去闯新关吧") + '</span></button>';
  if (VLV.includes(L)) h += '<button class="qc ok" data-a="vhome"><b>背单词 · ' + L + '</b><span>' + (V ? (VL[L] || []).length + " 个词，每组 20 个" : (isKo() ? "选意思、选汉字、日→韩、拼写" : "选意思、选读音、韩译日、拼读音")) + '</span></button>';
  if (DL.length) h += '<button class="qc sun" data-a="dlist"><b>近义辨析 ' + DL.length + ' 组</b><span>已全对 ' + dd + ' 组 · 意思相近的放在一起比</span></button>';
  if (mine.length >= 4) {
    h += '<button class="qc ai" data-a="rush"><b>配对竞速 60 秒</b><span>最高 ' + (P.best.m || 0) + ' 对 · ' + TN + '和' + HN + '连线</span></button>';
    h += '<button class="qc" data-a="survive"><b>生存连击</b><span>最高 ' + (P.best.s || 0) + ' 连 · 三条命，错三次结束</span></button>';
  }
  h += '</div>';
  const us = UNITS.filter(u => u.lv === L);
  const gu = us.filter(u => !(L === "N1" && u.u >= VOCAB_FROM)), vu = us.filter(u => L === "N1" && u.u >= VOCAB_FROM);
  h += '<div class="row" style="justify-content:space-between"><h2>' + (L === "网络" ? "网络用语·缩写" : L + " 语法地图") + '</h2><button class="btn ghost" data-a="list">图鉴 →</button></div>';
  h += us.length ? mapHtml(gu) : '<p class="muted">这个级别的内容还在准备中。</p>';
  if (vu.length) h += '<h2>N1 词汇地图</h2>' + mapHtml(vu);
  return h;
}
function unitHtml(){
  const u = UNITS.find(x => x.u === view.unit);
  const ms = u.ids.filter(n => lv(n).master).length;
  let h = '<div class="top"><button class="btn ghost" data-a="home">← 地图</button></div>';
  h += '<div class="sheet"><span class="tag pink">' + LVNAME[u.lv] + ' · 第 ' + u.k + ' 关' + (u.lv === "N1" && u.u >= VOCAB_FROM ? " · 词汇" : "") + '</span><h2>' + esc(u.t) + '</h2><p class="muted">' + u.ids.length + ' 条，已掌握 ' + ms + ' 条。每次闯关挑 6 条（先复习到期的，再学新的）。点下面任一条可以看讲解。</p>';
  h += '<div class="row"><button class="btn go" data-a="play" data-u="' + u.u + '">开始闯关</button><button class="btn" data-a="rush" data-u="' + u.u + '">本单元配对竞速</button></div>';
  h += '<div class="glist">' + u.ids.map(n => giHtml(BY[n])).join("") + '</div></div>';
  return h;
}
function giHtml(g){
  const l = lv(g.n);
  let h = '<button class="gi" data-a="open" data-n="' + g.n + '"><span><span class="f" lang="' + TL + '">' + esc(g.form) + '</span>' + (g.read && g.read !== g.form ? '<span class="r">' + esc(g.read) + '</span>' : "") + '<span class="c">' + esc(shortCn(g)) + '　<span class="ko" lang="' + HL + '">' + esc(koShort(g)) + '</span></span></span><span class="badges"><span class="bd' + (l.know ? " on" : "") + '">认得</span><span class="bd' + (l.write ? " on" : "") + '">会写</span><span class="bd' + (l.use ? " on" : "") + '">会用</span></span></button>';
  if (view.open === g.n) h += '<div class="detail">' + cardHtml(g) + '</div>';
  return h;
}
function listHtml(){
  let h = '<div class="top"><button class="btn ghost" data-a="home">← 地图</button></div><h2>图鉴 · ' + LVNAME[curLv()] + '</h2>';
  h += '<input class="search" id="q" type="search" placeholder="' + (isKo() ? "搜韩语、中文或日语" : "搜日语、读音、中文或韩语") + '" value="' + esc(view.q) + '" autocomplete="off">';
  h += '<div class="tabs">' + [["all","全部"],["g","语法"],["v","词汇"],["weak","错得多"],["master","已掌握"]].map(t => '<button data-a="ltab" data-v="' + t[0] + '" aria-pressed="' + (view.ltab === t[0]) + '">' + t[1] + '</button>').join("") + '</div>';
  return h + '<div class="sheet"><div class="glist" id="gl">' + glHtml() + '</div></div>';
}
function glHtml(){
  const all = lvItems(curLv());
  let l = all, G = all;
  if (view.ltab === "g") l = G.filter(g => !isV(g));
  if (view.ltab === "v") l = G.filter(isV);
  if (view.ltab === "weak") l = G.filter(g => (P.it[g.n] || {}).miss > 0 && !lv(g.n).master).sort((a, b) => rec(b.n).miss - rec(a.n).miss);
  if (view.ltab === "master") l = G.filter(g => lv(g.n).master);
  const q = view.q.trim();
  if (q) { const nq = norm(q); l = l.filter(g => norm(g.form).includes(nq) || norm(g.read || "").includes(nq) || g.cn.includes(q) || norm(g.ko).includes(nq) || (g.ut || "").includes(q)) }
  if (!l.length) return '<p class="muted" style="padding:10px 4px">这里还没有条目。</p>';
  return l.map(giHtml).join("");
}

/* ---------- 关卡 ---------- */
function chooseIds(pool, k){
  const due = pool.filter(n => lv(n).due).sort((a, b) => rec(a).due - rec(b).due);
  const fresh = pool.filter(n => !lv(n).started);
  const rest = pool.filter(n => !due.includes(n) && !fresh.includes(n) && !lv(n).master).sort((a, b) => weakness(b) - weakness(a));
  let ids = due.concat(fresh, rest).slice(0, k);
  if (ids.length < k) ids = ids.concat(shuffle(pool.filter(n => !ids.includes(n))).slice(0, k - ids.length));
  return ids;
}
function exFor(n, shift){ const g = BY[n], p = rec(n); return g.ex[(p.seen + p.miss + (shift || 0)) % g.ex.length] }
function startRound(ids, title, review){
  P.rounds = (P.rounds || 0) + 1;
  const tasks = [];
  ids.filter(n => !lv(n).started && !review).forEach(n => tasks.push({t:"learn", n}));
  if (ids.length >= 3) tasks.push({t:"match", ids:ids.slice(), side: P.rounds % 2 ? "cn" : "ko"});
  shuffle(ids).forEach(n => tasks.push({t:"choose", n, e:exFor(n, 0)}));
  shuffle(ids).forEach(n => tasks.push({t:"build", n, e:exFor(n, 1)}));
  shuffle(ids).forEach(n => tasks.push({t:"spell", n, e:exFor(n, 2)}));
  ids.slice().sort((a, b) => rec(a).sp - rec(b).sp).slice(0, 3).forEach(n => tasks.push({t:"trans", n, e:exFor(n, 0)}));
  ids.slice().sort((a, b) => rec(a).use - rec(b).use).slice(0, 2).forEach(n => tasks.push({t:"use", n, topic:pick(TOPICS)}));
  R = {kind:"round", title, ids, tasks, i:0, err:{}, good:0, bad:0, combo:0, maxc:0, xp:0, st:{}};
  changed(); view.page = "play"; render(); scrollTo(0, 0);
}
function cur(){ return R.tasks[R.i] }
function gainOk(n, field){
  answered(); const p = rec(n); p.seen++; if (field) p[field]++; touch(n);
  R.good++; R.combo++; R.maxc = Math.max(R.maxc, R.combo);
  const x = 10 + 2 * Math.min(R.combo, 10); R.xp += x; P.xp = (P.xp || 0) + x; changed();
}
function gainBad(n){
  answered(); const p = rec(n); p.seen++; p.miss++; touch(n);
  R.bad++; R.combo = 0; if (R.err) R.err[n] = (R.err[n] || 0) + 1; changed();
}
function requeue(task){ const k = (cur().re || 0) + 1; if (k > 2) return; task.re = k; const at = Math.min(R.tasks.length, R.i + 4); R.tasks.splice(at, 0, task) }
function next(){ R.i++; R.st = {}; if (R.i >= R.tasks.length) finishRound(); else render() }
function finishRound(){
  const d = today();
  R.ids.forEach(n => {
    const p = rec(n);
    if (R.err[n]) p.b = 1; else p.b = Math.min(6, (p.b || 0) + 1);
    p.due = d + IV[p.b]; touch(n);
  });
  changed(); R.done = true; render();
}

function playHtml(){
  if (R.kind === "rush") return rushHtml();
  if (R.kind === "survive") return surviveHtml();
  if (R.kind === "diff") return diffPlayHtml();
  if (R.kind === "vround") return vPlayHtml();
  if (R.done) return endHtml();
  const pct = Math.round(R.i / R.tasks.length * 100);
  let h = '<div class="top"><button class="btn ghost" data-a="quit" aria-label="退出">✕</button><div class="prog"><i style="width:' + pct + '%"></i></div><span class="combo">' + (R.combo >= 2 ? R.combo + " 连击" : "") + '</span></div>';
  const t = cur();
  h += '<div class="stage">' + ({learn:learnHtml, match:matchHtml, choose:chooseHtml, build:buildHtml, spell:spellHtml, trans:transHtml, use:useHtml})[t.t](t) + '</div>';
  return h;
}
function learnHtml(t){
  const g = BY[t.n];
  return '<span class="tag">' + (isV(g) ? "新词汇" : "新语法") + ' · ' + esc(g.ut) + '</span><div class="big" lang="' + TL + '">' + formHtml(g) + '</div>' + cardHtml(g) +
    '<div class="foot"><button class="btn go" data-a="learned">记住了，开始练</button></div>';
}
/* 配对消消乐 */
function sideText(g, side){ return side === "ko" ? koShort(g) : shortCn(g) }
function matchHtml(t){
  const s = R.st;
  if (!s.L) { s.L = shuffle(t.ids); s.Rt = shuffle(t.ids); s.gone = {}; s.goneR = {}; s.sel = null; s.side = t.side }
  let h = '<span class="tag ok">配对消消乐 · ' + TN + ' ↔ ' + (t.side === "ko" ? HN : "中文") + '</span><p class="muted small">先点左边的' + TN + '，再点右边对应的' + (t.side === "ko" ? HN + "说法" : "中文意思") + '。</p>';
  return h + boardHtml(s, t.side);
}
function boardHtml(s, side){
  let h = '<div class="board"><div class="col">';
  h += s.L.map(n => '<button class="tile ja' + (s.gone[n] ? " gone" : "") + (s.sel === n ? " sel" : "") + '" data-a="mL" data-n="' + n + '" lang="' + TL + '">' + esc(BY[n].form) + '</button>').join("");
  h += '</div><div class="col">' + s.Rt.map(n => '<button class="tile' + (side === "ko" ? " ko" : "") + (s.goneR[n] ? " gone" : "") + '" data-a="mR" data-n="' + n + '" id="mr' + n + '"' + (side === "ko" ? ' lang="' + HL + '"' : "") + '>' + esc(sideText(BY[n], side)) + '</button>').join("") + '</div></div>';
  return h;
}
/* 文法选择 */
function optsFor(e){ return shuffle([e.a].concat((e.x || []).slice(0, 3))).map(f => ({f, ok: f === e.a})) }
function chooseHtml(t){
  const s = R.st;
  if (!s.opts) { s.opts = optsFor(t.e); s.cn = false }
  let h = '<span class="tag">文法选择' + (t.re ? " · 再来一次" : "") + '</span><p class="muted small">空格里填哪个最合适？' + (isKo() ? "（TOPIK 语法题题型）" : "（JLPT「文法形式の判断」题型）") + '</p>';
  h += '<div class="sent"><div class="t"><div class="j" lang="' + TL + '">' + blankJ(t.e) + '</div><div class="k" lang="' + HL + '">' + (s.done ? hl(t.e.ko, t.e.ka) : esc(t.e.ko)) + '</div>' +
    (s.cn || s.done ? '<div class="z">' + esc(t.e.c) + '</div>' : '<button class="btn ghost small" data-a="showcn" style="padding:4px 0;min-height:32px;align-self:flex-start">看中文（连击清零）</button>') + '</div></div>';
  h += '<div class="opts">' + s.opts.map((o, i) => {
    let c = "opt"; if (s.done) { if (o.ok) c += " ok"; else if (i === s.pick) c += " no" }
    return '<button class="' + c + '" data-a="opt" data-i="' + i + '" lang="' + TL + '"' + (s.done ? " disabled" : "") + '>' + esc(o.f) + '</button>';
  }).join("") + '</div>';
  if (s.done) h += fbHtml(s.ok, BY[t.n], t.e);
  return h;
}
function fbHtml(ok, g, e, extra){
  return '<div class="fb ' + (ok ? "ok" : "no") + '"><div class="h">' + (ok ? pick(["答对了！","漂亮！","没错！","正解！"]) : "答错了，这条稍后会再出现") + '</div>' + (extra || "") +
    '<div><b class="ja" style="font-size:20px" lang="' + TL + '">' + esc(g.form) + '</b>　' + esc(shortCn(g)) + '　<span class="ko" lang="' + HL + '">' + esc(koShort(g)) + '</span></div>' + (g.note && !ok ? '<div class="small">' + esc(g.note) + '</div>' : "") + (e ? sentHtml(e) : "") + '</div><div class="foot"><button class="btn go" data-a="next">继续</button></div>';
}
/* 拼句子（並べ替え） */
function buildHtml(t){
  const s = R.st;
  if (!s.tok) { s.tok = isKo() ? t.e.j.split("|").filter(x => x.trim()) : t.e.j.trim().split(/ +/); s.order = shuffle(s.tok.map((_, i) => i)); if (s.tok.length > 1 && s.order.every((v, i) => v === i)) s.order.reverse(); s.put = [] }
  const g = BY[t.n];
  let h = '<span class="tag sun">拼句子' + (t.re ? " · 再来一次" : "") + '</span><p class="muted small">按意思把词块排成正确的' + TN + '句子' + (isKo() ? "。" : "（JLPT「文の組み立て」）。") + '</p>';
  h += '<div class="mean">' + esc(t.e.c) + '</div><div class="k ko" lang="' + HL + '" style="color:var(--ink2)">' + esc(t.e.ko) + '</div><div class="rule"><b>要用</b>　<span class="ja" lang="' + TL + '" style="font-size:18px">' + esc(g.form) + '</span>　' + esc(shortCn(g)) + '</div>';
  h += '<div class="slots">' + s.put.map((idx, j) => '<button class="chip" data-a="unput" data-j="' + j + '" lang="' + TL + '"' + (s.done ? " disabled" : "") + '>' + esc(s.tok[idx].trim()) + '</button>').join("") + '</div>';
  h += '<div class="chips">' + s.order.map(idx => '<button class="chip' + (s.put.includes(idx) ? " used" : "") + '" data-a="put" data-i="' + idx + '" lang="' + TL + '"' + (s.done ? " disabled" : "") + '>' + esc(s.tok[idx].trim()) + '</button>').join("") + '</div>';
  if (s.done) h += fbHtml(s.ok, g, t.e, s.ok ? "" : '<div class="a" lang="' + TL + '">' + esc(jt(t.e.j)) + '</div>');
  else h += '<div class="foot"><button class="btn" data-a="clear">清空</button><button class="btn go" data-a="check"' + (s.put.length === s.tok.length ? "" : " disabled") + '>检查</button></div>';
  return h;
}
/* 填空拼写 */
function spellOk(v, e){ const nv = norm(v); return nv === norm(e.a) || (e.alt || []).some(x => norm(x) === nv) }
function spellHtml(t){
  const s = R.st, g = BY[t.n];
  let h = '<span class="tag pink">填空拼写' + (t.re ? " · 再来一次" : "") + '</span><p class="muted small">把空格补全，写出句子里的实际形式（' + (isKo() ? "和句中的写法一致" : "假名、汉字和句中一致") + '）。</p>';
  h += sentHtml(t.e, "blank") + '<div class="rule"><b>提示</b>　<span class="ja" lang="' + TL + '">' + esc(g.form) + '</span>　' + esc(shortCn(g)) + '</div>';
  if (s.hint) h += '<p class="warn">提示：以「' + esc(t.e.a.slice(0, 1)) + '」开头，共 ' + t.e.a.replace(/\s/g, "").length + ' 个字</p>';
  if (s.done) return h + fbHtml(true, g, t.e);
  if (s.retype) h += '<div class="fb no"><div class="h">正确答案</div><div class="a" lang="' + TL + '">' + esc(t.e.a) + '</div><div class="small">照着打一遍，手写一遍才记得住。</div></div>';
  h += '<input class="field' + (s.retype ? " no" : "") + '" id="ans" type="text" lang="' + TL + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (s.retype ? "照着正确答案打一遍" : "用" + TN + "输入") + '">';
  h += '<div class="foot">' + (s.retype ? "" : '<button class="btn" data-a="hint">提示</button><button class="btn ghost" data-a="giveup">不会</button>') + '<button class="btn go" data-a="submit">确定</button></div>';
  return h;
}
/* 韩译日 */
function transHtml(t){
  const s = R.st, g = BY[t.n];
  let h = '<span class="tag ok">' + HN.slice(0, 1) + '译' + TN.slice(0, 1) + '</span><p class="muted small">把这句' + HN + '翻成' + TN + '，要用上这个' + (isV(g) ? "词" : "语法") + '。</p>';
  h += '<div class="mean ko" lang="' + HL + '">' + esc(t.e.ko) + '</div><div class="z muted small">' + esc(t.e.c) + '</div><div class="rule"><b>要用</b>　<span class="ja" lang="' + TL + '" style="font-size:18px">' + esc(g.form) + '</span>　' + esc(g.rule) + '</div>';
  if (!s.done) {
    h += '<textarea class="field" id="ans" lang="' + TL + '" placeholder="写出完整的' + TN + '句子"></textarea>';
    return h + '<div class="foot"><button class="btn ghost" data-a="giveup">不会，看答案</button><button class="btn go" data-a="submit">提交</button></div>';
  }
  return h + judgeHtml(t, g, jt(t.e.j));
}
/* 造句：会运用 */
function useHtml(t){
  const s = R.st, g = BY[t.n];
  let h = '<span class="tag pink">自己造句 · 会运用</span><div class="big" lang="' + TL + '">' + formHtml(g) + '</div>' + koChip(g) + '<div class="rule">' + esc(g.cn) + '<br><span class="muted">' + esc(g.rule) + '</span></div>';
  h += '<p class="mean">用它写一句关于「' + esc(t.topic) + '」的' + TN + '，最好是你自己的真实生活。</p>';
  if (!s.done) {
    h += '<textarea class="field" id="ans" lang="' + TL + '" placeholder="在这里写句子"></textarea>';
    return h + '<div class="foot"><button class="btn ghost" data-a="newtopic">换个话题</button><button class="btn go" data-a="submit">写好了</button></div>';
  }
  return h + judgeHtml(t, g, null);
}
function judgeHtml(t, g, ref){
  const s = R.st;
  let h = '<div class="sent"><div class="t"><div class="lb">你写的</div><div class="j" lang="' + TL + '">' + esc(s.text || "（没写）") + '</div></div></div>';
  if (ref) h += '<div class="sent"><div class="t"><div class="lb">参考答案</div><div class="j" lang="' + TL + '">' + hl(ref, t.e.a) + '</div></div>' + (tts ? '<div class="says">' + sayBtn(ref, TL) + '</div>' : "") + '</div>';
  if (s.exact) return h + '<div class="fb ok"><div class="h">和参考答案一模一样！</div></div><div class="foot"><button class="btn go" data-a="next">继续</button></div>';
  if (s.ai === "wait") h += '<div class="fb mid"><div class="h">老师正在批改…</div></div>';
  else if (s.ai && s.ai.v) {
    const v = s.ai.v, cls = v === "correct" ? "ok" : v === "minor" ? "mid" : "no";
    h += '<div class="fb ' + cls + '"><div class="h">' + ({correct:"用对了", minor:"基本对，有小问题", wrong:"没用对"})[v] + '</div>' +
      (s.ai.fix ? '<div class="a" lang="' + TL + '">' + esc(s.ai.fix) + '</div>' : "") + (s.ai.why ? '<div>' + esc(s.ai.why) + '</div>' : "") + '</div>';
  } else if (s.ai === "err") h += '<p class="warn">AI 批改暂时用不了，请对照后自己判断。</p>';
  if (!ref) h += '<div class="muted small">参考例句</div>' + g.ex.slice(0, 2).map(e => sentHtml(e)).join("");
  if (s.ai && s.ai.v) {
    const ok = s.ai.v !== "wrong";
    return h + '<div class="foot"><button class="btn go" data-a="selfjudge" data-v="' + (ok ? 1 : 0) + '">' + (ok ? "继续" : "记下来，继续") + '</button></div>';
  }
  h += '<div class="foot">' + (sample && s.ai !== "wait" && s.ai !== "err" && s.text ? '<button class="btn" data-a="ai">请 AI 老师批改</button>' : "") +
    '<button class="btn ok" data-a="selfjudge" data-v="1"' + (s.ai === "wait" ? " disabled" : "") + '>我写对了</button><button class="btn no" data-a="selfjudge" data-v="0"' + (s.ai === "wait" ? " disabled" : "") + '>还不对</button></div>';
  return h;
}
function aiCheck(){
  const t = cur(), s = R.st, g = BY[t.n];
  if (!sample || !s.text) return;
  s.ai = "wait"; render();
  const task = t.t === "trans" ? "把" + HN + "「" + t.e.ko + "」（中文：" + t.e.c + "）翻译成" + TN + "（参考答案：" + jt(t.e.j) + "）" : "用这个" + (isV(g) ? "词" : "语法") + "写一句关于「" + t.topic + "」的" + TN + "句子";
  const prompt = (isKo() ? "你是韩语老师，学生母语是中文，现在在韩国的语学院学习韩语，备考TOPIK，同时也在学日语。\n目标" : "你是日语老师，学生母语是中文，现在在韩国学习韩语，同时备考JLPT（N5到N1）。\n目标") + (isV(g) ? "词汇" : "语法") + "：" + g.form + (g.read ? "（" + g.read + "）" : "") + "（意思：" + g.cn + "；接续/搭配：" + g.rule + "）\n任务：" + task + "\n学生写的句子：" + s.text +
    (isKo() ? "\n请判断学生是否正确、自然地使用了目标表达（也检查词尾和助词的接续、时态、敬语等级和语体、拼写与띄어쓰기）。" : "\n请判断学生是否正确、自然地使用了目标表达（也检查接续、助词、语体和假名汉字书写）。") + "只返回JSON：{\"verdict\":\"correct\"|\"minor\"|\"wrong\",\"corrected\":\"改正后的自然" + TN + "句子（若已完全正确可与原句相同）\",\"explain\":\"用中文简要说明，60字以内\"}";
  const ctl = setTimeout(() => { if (R && R.st === s && s.ai === "wait") { s.ai = "err"; render() } }, 45000);
  sample.json(prompt, {modelTier:"quick"}).then(r => {
    clearTimeout(ctl);
    if (!R || R.st !== s) return;
    const v = r && ["correct","minor","wrong"].includes(r.verdict) ? r.verdict : null;
    s.ai = v ? {v, fix: String(r.corrected || "").slice(0, 300), why: String(r.explain || "").slice(0, 200)} : "err";
    render();
  }).catch(() => { clearTimeout(ctl); if (R && R.st === s) { s.ai = "err"; render() } });
}
function endHtml(){
  const acc = R.good / Math.max(1, R.good + R.bad);
  const stars = acc >= .9 ? 3 : acc >= .7 ? 2 : 1;
  const errs = Object.keys(R.err).map(Number);
  let h = '<div class="stage end"><span class="tag ok">' + esc(R.title) + ' · 通关</span><div class="stars">' + [0,1,2].map(i => i < stars ? "★" : '<span class="off">★</span>').join("") + '</div>';
  h += '<h2>+' + R.xp + ' 经验 · 正确率 ' + Math.round(acc * 100) + '% · 最高 ' + R.maxc + ' 连击</h2>';
  h += errs.length ? '<p>这几条答错过，明天会回来复习：</p><div class="chips" style="justify-content:center">' + errs.map(n => '<span class="chip" lang="' + TL + '">' + esc(BY[n].form) + '</span>').join("") + '</div>'
    : '<p>全部一次通过，这 ' + R.ids.length + ' 条的复习间隔都拉长了。</p>';
  h += '<div class="foot" style="width:100%"><button class="btn" data-a="home">回地图</button>' + (R.unit ? '<button class="btn go" data-a="play" data-u="' + R.unit + '">再闯一次</button>' : "") + '</div></div>';
  return h;
}

/* ---------- 近义辨析 ---------- */
function dlistHtml(){
  let h = '<div class="top"><button class="btn ghost" data-a="home">← 地图</button></div><h2>近义辨析</h2><p class="muted">意思相近的语法放在一起比：先看区别，再做 3 道题。全对的会打勾。</p>';
  const L = curLv();
  h += '<div class="sheet">' + D.map((d, i) => (d.lv || "N1") !== L ? "" : (() => {
    const b = P.diff[d.id] || 0, full = b >= d.qs.length;
    return '<button class="dset" data-a="dopen" data-i="' + i + '"><span><span class="f" lang="' + TL + '">' + esc(d.title) + '</span><span class="c muted small" style="display:block">' + (b ? "最好成绩 " + b + "/" + d.qs.length : "还没做过") + '</span></span><span class="bd' + (full ? " on" : "") + '">' + (full ? "✓ 全对" : "去做") + '</span></button>';
  })()).join("") + '</div>';
  return h;
}
function startDiff(i){ R = {kind:"diff", d:D[i], i:-1, score:0, st:{}}; view.page = "play"; render(); scrollTo(0, 0) }
function diffPlayHtml(){
  const d = R.d;
  let h = '<div class="top"><button class="btn ghost" data-a="dlist" aria-label="返回">✕</button><div class="prog"><i style="width:' + Math.round(Math.max(0, R.i) / d.qs.length * 100) + '%"></i></div><span class="combo">' + R.score + '/' + d.qs.length + '</span></div>';
  h += '<div class="stage">';
  if (R.i < 0) {
    h += '<span class="tag sun">近义辨析</span><div class="forms">' + d.forms.map(f => '<span lang="' + TL + '">' + esc(f) + '</span>').join("") + '</div><div class="mean">' + esc(d.point) + '</div>';
    const rel = d.forms.map(f => G.find(g => g.form === f)).filter(Boolean);
    if (rel.length) h += '<div class="glist">' + rel.map(g => '<div class="gi" style="cursor:default"><span><span class="f" lang="' + TL + '">' + esc(g.form) + '</span><span class="c">' + esc(shortCn(g)) + '　<span class="ko" lang="' + HL + '">' + esc(g.ko) + '</span></span></span></div>').join("") + '</div>';
    return h + '<div class="foot"><button class="btn go" data-a="dnext">开始做题</button></div></div>';
  }
  if (R.i >= d.qs.length) {
    const best = P.diff[d.id] || 0;
    h += '<div class="end" style="display:flex;flex-direction:column;gap:14px;align-items:center"><span class="tag sun">' + esc(d.title) + '</span><div class="big">' + R.score + ' / ' + d.qs.length + '</div><p>' + (R.score >= d.qs.length ? "全对！这一组分清楚了。" : "最好成绩 " + best + "/" + d.qs.length + "，再看一遍区别会更清楚。") + '</p></div>';
    return h + '<div class="foot"><button class="btn" data-a="dlist">回辨析列表</button><button class="btn go" data-a="dagain">再做一遍</button></div></div>';
  }
  const q = d.qs[R.i], s = R.st;
  const parts = jt(q.j).split("＿＿");
  h += '<span class="tag sun">第 ' + (R.i + 1) + ' 题 · 选最自然的</span><div class="sent"><div class="t"><div class="j" lang="' + TL + '">' + parts.map(esc).join('<span class="blank"></span>') + '</div>' + (s.done ? '<div class="k" lang="' + HL + '">' + esc(q.ko || "") + '</div>' : "") + '</div></div>';
  h += '<div class="opts">' + q.opts.map((o, i) => { let c = "opt"; if (s.done) { if (i === q.ans) c += " ok"; else if (i === s.pick) c += " no" } return '<button class="' + c + '" data-a="dopt" data-i="' + i + '" lang="' + TL + '"' + (s.done ? " disabled" : "") + '>' + esc(o) + '</button>' }).join("") + '</div>';
  if (s.done) h += '<div class="fb ' + (s.ok ? "ok" : "no") + '"><div class="h">' + (s.ok ? "对了！" : "正确答案是「" + esc(q.opts[q.ans]) + "」") + '</div><div>' + esc(q.why) + '</div></div><div class="foot"><button class="btn go" data-a="dnext">' + (R.i + 1 >= d.qs.length ? "看成绩" : "下一题") + '</button></div>';
  return h + '</div>';
}

/* ---------- 街机模式：配对竞速（日语 ↔ 韩语） ---------- */
function arcadePool(unit){
  if (unit) return UNITS.find(x => x.u === unit).ids.slice();
  const mine = lvItems(curLv());
  const seen = mine.filter(g => lv(g.n).started).map(g => g.n);
  return seen.length >= 10 ? seen : mine.map(g => g.n);
}
function startRush(unit){
  R = {kind:"rush", pool:arcadePool(unit), score:0, miss:0, end:Date.now() + 60000, st:{}, over:false, unit};
  rushBoard(); view.page = "play"; render(); scrollTo(0, 0);
  R.tick = setInterval(() => {
    if (!R || R.kind !== "rush") return;
    const left = Math.max(0, Math.ceil((R.end - Date.now()) / 1000));
    const el = document.getElementById("tm"); if (el) el.textContent = left + " 秒";
    if (left <= 0) { clearInterval(R.tick); R.over = true; if (R.score > (P.best.m || 0)) { P.best.m = R.score; R.rec = true } P.xp = (P.xp || 0) + R.score * 5; changed(); render() }
  }, 250);
}
function rushBoard(){
  const seen = {}, ids = [];
  for (const n of shuffle(R.pool)) { const f = BY[n].form, k = koShort(BY[n]); if (!seen[f] && !seen["k" + k]) { seen[f] = 1; seen["k" + k] = 1; ids.push(n) } if (ids.length === 5) break }
  R.st = {L:shuffle(ids), Rt:shuffle(ids), gone:{}, goneR:{}, sel:null, side:"ko"};
}
function rushHtml(){
  if (R.over) return '<div class="stage end"><span class="tag ok">配对竞速</span><div class="big">' + R.score + ' 对</div><p>' + (R.rec ? "新纪录！" : "最高纪录 " + (P.best.m || 0) + " 对") + ' · 配错 ' + R.miss + ' 次 · +' + R.score * 5 + ' 经验</p><div class="foot" style="width:100%"><button class="btn" data-a="home">回地图</button><button class="btn go" data-a="rush"' + (R.unit ? ' data-u="' + R.unit + '"' : "") + '>再来一局</button></div></div>';
  let h = '<div class="top"><button class="btn ghost" data-a="quit" aria-label="退出">✕</button><span class="timer" id="tm">' + Math.max(0, Math.ceil((R.end - Date.now()) / 1000)) + ' 秒</span><span style="flex:1"></span><span class="combo">' + R.score + ' 对</span></div>';
  return h + '<div class="stage"><span class="tag ok">配对竞速 · ' + TN + ' ↔ ' + HN + '，越快越好</span>' + boardHtml(R.st, "ko") + '</div>';
}

/* ---------- 街机模式：生存连击 ---------- */
function startSurvive(){
  R = {kind:"survive", pool:arcadePool(0), lives:3, score:0, st:{}, over:false};
  surviveNext(); view.page = "play"; render(); scrollTo(0, 0);
}
function surviveNext(){
  const ws = R.pool.slice().sort((a, b) => weakness(b) - weakness(a) + (Math.random() - .5) * 6);
  const n = ws[0], e = pick(BY[n].ex); R.st = {n, e, opts: optsFor(e)};
}
function surviveHtml(){
  if (R.over) return '<div class="stage end"><span class="tag">生存连击</span><div class="big">' + R.score + ' 连</div><p>' + (R.rec ? "新纪录！" : "最高纪录 " + (P.best.s || 0) + " 连") + '</p><div class="foot" style="width:100%"><button class="btn" data-a="home">回地图</button><button class="btn go" data-a="survive">再来一局</button></div></div>';
  const s = R.st, g = BY[s.n];
  let h = '<div class="top"><button class="btn ghost" data-a="quit" aria-label="退出">✕</button><span class="hearts">' + "♥".repeat(R.lives) + '<span style="opacity:.25">' + "♥".repeat(3 - R.lives) + '</span></span><span style="flex:1"></span><span class="combo">' + R.score + ' 连</span></div>';
  h += '<div class="stage"><span class="tag">生存连击</span><div class="sent"><div class="t"><div class="j" lang="' + TL + '">' + blankJ(s.e) + '</div><div class="k" lang="' + HL + '">' + esc(s.e.ko) + '</div>' + (s.done ? '<div class="z">' + esc(s.e.c) + '</div>' : "") + '</div></div>';
  h += '<div class="opts">' + s.opts.map((o, i) => { let c = "opt"; if (s.done) { if (o.ok) c += " ok"; else if (i === s.pick) c += " no" } return '<button class="' + c + '" data-a="sopt" data-i="' + i + '" lang="' + TL + '"' + (s.done ? " disabled" : "") + '>' + esc(o.f) + '</button>' }).join("") + '</div>';
  if (s.done) h += '<div class="fb ' + (s.ok ? "ok" : "no") + '"><div class="h">' + (s.ok ? "对！" : "错了，少一条命") + '</div><div><b class="ja" style="font-size:20px" lang="' + TL + '">' + esc(g.form) + '</b>　' + esc(shortCn(g)) + '　<span class="ko" lang="' + HL + '">' + esc(koShort(g)) + '</span></div></div><div class="foot"><button class="btn go" data-a="snext">' + (R.lives ? "下一题" : "看成绩") + '</button></div>';
  return h + '</div>';
}

/* ---------- 背单词 ---------- */
function vLoadLocal(S){ try { const t = localStorage.getItem(LANGS[S.lang].vkey); if (t) { const o = JSON.parse(t); if (o && typeof o === "object") S.PV = o } } catch (e) {} }
function vSaveLocal(S){ S = S || CS(); try { localStorage.setItem(LANGS[S.lang].vkey, JSON.stringify(S.PV)) } catch (e) {} }
function vMergeIn(L, r, S){
  if (!r || typeof r !== "object" || !r.w) return;
  const mine = S.PV[L] || (S.PV[L] = {});
  for (const k of Object.keys(r.w)) { const b = r.w[k]; if (!Array.isArray(b)) continue; const a = mine[k]; if (!a || (b[VT] || 0) > (a[VT] || 0)) mine[k] = b.slice(0, 7) }
}
function vPush(L, S){
  S = S || CS(); const cloud = S.cloud;
  const ref = cloud.vref[L]; if (!ref) return;
  if (cloud.vbusy[L]) { cloud.vagain[L] = true; return }
  cloud.vbusy[L] = true; cloud.vagain[L] = false;
  ref.set({v:1, w: JSON.parse(JSON.stringify(S.PV[L] || {}))}).then(() => { cloud.state = "ok" }).catch(() => { cloud.state = "err" }).then(() => {
    cloud.vbusy[L] = false; syncNote(); if (cloud.vagain[L]) vPush(L, S);
  });
}
function vChanged(L){ const S = CS(); vSaveLocal(S); if (S.cloud.vref[L]) { clearTimeout(S.cloud.vdirty[L]); S.cloud.vdirty[L] = setTimeout(() => { S.cloud.vdirty[L] = 0; vPush(L, S) }, 1500) } }
function kLv(k){ return k.split("|")[0] }
function vrec(k){ const L = kLv(k), m = PV[L] || (PV[L] = {}); return m[k] || (m[k] = [0, 0, 0, 0, 0, 0]) }
function vget(k){ const m = PV[kLv(k)]; return m && m[k] }
function vStarted(k){ const a = vget(k); return !!a && (a[VO] + a[VM]) > 0 }
function vKnown(k){ const a = vget(k); return !!a && a[VK] === 1 }
function vMaster(k){ const a = vget(k); return !!a && (a[VK] === 1 || (a[VB] >= 3 && a[VS] >= 1)) }
function vSetKnown(k, on){ const a = vrec(k); if (on) { a[VK] = 1; a[VB] = 6; a[VD] = today() + 3650 } else { a[VK] = 0; a[VB] = 0; a[VD] = today() } a[VT] = Date.now(); vChanged(kLv(k)) }
function vDue(k){ const a = vget(k); return !!a && a[VK] !== 1 && (a[VO] + a[VM]) > 0 && a[VD] <= today() }
function vDueKeys(){ const out = []; for (const L of VLV) for (const k of Object.keys(PV[L] || {})) if (vDue(k) && (!V || VBY[k])) out.push(k); return out.sort((a, b) => vget(a)[VD] - vget(b)[VD]) }
function vWeak(k){ const a = vget(k); if (!a || !(a[VO] + a[VM])) return 5; return (vMaster(k) ? 0 : 3) + a[VM] * 1.5 - a[VB] - a[VS] * .3 }
function hira(s){ return String(s).normalize("NFKC").replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)) }
function hasKanji(s){ return /[\u4e00-\u9fff\u3005]/.test(s) }
function vShortCn(w){ return String(w.cn).split(/[；;]/)[0].slice(0, 18) }
function vKoShort(w){ return String(w.ko).split("/")[0].trim() }

function loadVocab(){
  const S = CS(), lang = S.lang, lc = LANGS[lang];
  if (S.V) return Promise.resolve(S.V);
  if (S.vLoading) return S.vLoading;
  S.vPct = vPct = "0 KB";
  const p = fetch(lc.vocab).then(async r => {
    if (r.ok === false) throw new Error("http " + r.status);
    let text;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader(), parts = []; let got = 0;
      for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; S.vPct = Math.round(got / 1024) + " KB"; if (LANG === lang) { vPct = S.vPct; const el = document.getElementById("vpct"); if (el) el.textContent = vPct } }
      const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length }
      text = new TextDecoder("utf-8").decode(all);
    } else text = await r.text();
    const rows = [], seen = {};
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const c = line.split("\t"); if (c.length < 8 || !lc.vlv.includes(c[0])) continue;
      let w;
      if (lang === "ko") {
        // 韩语：lv, 单词, 汉字(没有写 -), 词性, 中文, 日语, 韩语例句, 中文翻译
        w = {lv:c[0], w:c[1].normalize("NFC"), r:(c[2].trim() === "-" ? "" : c[2].trim()), pos:c[3], cn:c[4], ko:c[5], ej:c[6], ec:c[7]};
        w.k = w.lv + "|" + w.w + "|" + (w.r || vShortCn(w));
      } else {
        w = {lv:c[0], w:c[1], r:c[2], pos:c[3], cn:c[4], ko:c[5], ej:c[6], ec:c[7]};
        w.k = w.lv + "|" + w.w + "|" + w.r;
      }
      if (seen[w.k]) continue; seen[w.k] = 1;
      rows.push(w);
    }
    const vl = {}, vby = {};
    rows.forEach(w => { const a = vl[w.lv] || (vl[w.lv] = []); w.i = a.length; a.push(w); vby[w.k] = w });
    S.VL = vl; S.VBY = vby; S.V = rows;
    if (LANG === lang) { VL = vl; VBY = vby; V = rows }
    return rows;
  }).catch(e => { S.vLoading = null; if (LANG === lang) vLoading = null; throw e });
  S.vLoading = p; vLoading = p;
  return p;
}
function vGroups(L){ const a = VL[L] || [], g = []; for (let i = 0; i < a.length; i += 20) g.push(a.slice(i, i + 20)); return g }
function vWaitHtml(){ return '<div class="top"><button class="btn ghost" data-a="home">← 地图</button></div><div class="sheet"><p>正在载入单词…已收到 <b id="vpct">' + esc(vPct) + '</b></p></div>' }
function vOpen(page){
  view.page = page; render(); scrollTo(0, 0);
  if (!V) loadVocab().then(() => { if (view.page === page && !R) render() }).catch(() => { if (view.page === page) app.innerHTML = '<div class="top"><button class="btn ghost" data-a="home">← 地图</button></div><p class="muted">单词数据载入失败，请回到地图再试一次。</p>' });
}
function vhomeHtml(){
  if (!V) return vWaitHtml();
  const L = vLv(), all = VL[L] || [];
  const ms = all.filter(w => vMaster(w.k)).length, st = all.filter(w => vStarted(w.k)).length, due = all.filter(w => vDue(w.k)).length;
  let h = '<div class="top"><button class="btn ghost" data-a="home">← 地图</button></div>';
  h += '<div class="sheet"><span class="tag ok">背单词 · ' + L + '</span><h2>' + L + ' 单词 ' + all.length + ' 个</h2><p class="muted">已掌握 ' + ms + ' · 学过 ' + st + ' · 今天到期 ' + due + '。每次 10 个词：先复习到期的，再学新词。选一组也可以只练这一组。已经会的词可以点「✓ 已掌握」跳过。</p>' + (view.vnote ? '<p class="warn">' + esc(view.vnote) + '</p>' : "");
  h += '<div class="row"><button class="btn go" data-a="vplay"' + (all.length ? "" : " disabled") + '>开始背单词</button><button class="btn" data-a="vlist">单词图鉴</button></div></div>';
  h += '<h2>分组</h2><div class="vg">' + vGroups(L).map((g, i) => {
    const m = g.filter(w => vMaster(w.k)).length, d = g.some(w => vDue(w.k)), p = Math.round(m / g.length * 100);
    return '<button class="vgb' + (m === g.length ? " done" : "") + (d ? " due" : "") + '" data-a="vgroup" data-i="' + i + '"><span class="disc" style="--p:' + p + '" data-n="' + (i + 1) + '"></span><span><b>第' + (i + 1) + '组 · <span lang="' + TL + '">' + esc(isKo() ? g[0].w.slice(0, 1) : hira(g[0].r).slice(0, 1)) + '…</span></b><br><span class="muted small">掌握 ' + m + '/' + g.length + (d ? " · 有到期" : "") + '</span></span></button>';
  }).join("") + '</div>';
  return h;
}
function vlistHtml(){
  if (!V) return vWaitHtml();
  let h = '<div class="top"><button class="btn ghost" data-a="vhome">← 背单词</button></div><h2>单词图鉴 · ' + esc(vLv()) + '</h2>';
  h += '<input class="search" id="vq" type="search" placeholder="' + (isKo() ? "搜韩语、中文或日语" : "搜日语、读音、中文或韩语") + '" value="' + esc(view.vq) + '" autocomplete="off">';
  h += '<div class="tabs">' + [["all","全部"],["new","没学过"],["weak","错得多"],["master","已掌握"]].map(t => '<button data-a="vtab" data-v="' + t[0] + '" aria-pressed="' + (view.vtab === t[0]) + '">' + t[1] + '</button>').join("") + '</div>';
  h += '<p class="muted small">点右边的 ✓ 把已经会的词标为已掌握，背单词时就不会再出现；再点一次可以取消。</p>';
  return h + '<div class="sheet" id="vl">' + vlHtml() + '</div>';
}
function vlHtml(){
  const L = vLv();
  let l = VL[L] || [];
  if (view.vtab === "new") l = l.filter(w => !vStarted(w.k));
  if (view.vtab === "weak") l = l.filter(w => (vget(w.k) || [])[VM] > 0 && !vMaster(w.k)).sort((a, b) => vget(b.k)[VM] - vget(a.k)[VM]);
  if (view.vtab === "master") l = l.filter(w => vMaster(w.k));
  const q = view.vq.trim();
  if (q) { const nq = norm(q), hq = hira(nq); l = l.filter(w => norm(w.w).includes(nq) || hira(w.r).includes(hq) || w.cn.includes(q) || norm(w.ko).includes(nq)) }
  if (!l.length) return '<p class="muted" style="padding:10px 4px">这里还没有单词。</p>';
  let h = l.slice(0, view.vmore).map(w => {
    const open = view.open === w.k;
    return '<div class="vrow"><button class="gi" style="border:0;padding:0" data-a="vopen" data-k="' + esc(w.k) + '"><span><span class="w" lang="' + TL + '">' + esc(w.w) + '</span>' + (w.r && w.r !== w.w ? '<span class="r" lang="' + TL + '">' + esc(w.r) + '</span>' : "") + '<span class="c">' + esc(w.cn) + '　<span class="ko" lang="' + HL + '">' + esc(w.ko) + '</span></span></span></button><span class="bd' + (vMaster(w.k) ? " on" : "") + '">' + (vMaster(w.k) ? "掌握" : vStarted(w.k) ? "学过" : "新") + '</span><button class="vchk' + (vKnown(w.k) ? " on" : "") + '" data-a="vtog" data-k="' + esc(w.k) + '" aria-pressed="' + vKnown(w.k) + '" title="' + (vKnown(w.k) ? "取消已掌握" : "标为已掌握") + '" aria-label="' + (vKnown(w.k) ? "取消已掌握" : "标为已掌握") + '">✓</button></div>' + (open ? '<div class="detail">' + vCardHtml(w) + '</div>' : "");
  }).join("");
  if (l.length > view.vmore) h += '<div class="foot"><button class="btn" data-a="vmore">再显示 200 个（共 ' + l.length + ' 个）</button></div>';
  return h;
}
function vCardHtml(w){
  let h = '<div class="kochip"><i>' + HN + '</i><span class="ko" lang="' + HL + '">' + esc(w.ko) + '</span></div><div class="mean">' + esc(w.cn) + '</div><div class="rule"><b>词性</b>　' + esc(w.pos) + '</div>';
  h += '<div class="sent"><div class="t"><div class="j" lang="' + TL + '">' + hl(w.ej, vStem(w)) + '</div><div class="z">' + esc(w.ec) + '</div></div>' + (tts ? '<div class="says">' + sayBtn(w.ej, TL) + '</div>' : "") + '</div>';
  return h;
}
function vStem(w){ if (!isKo()) return w.w; const base = w.w.endsWith("하다") ? w.w.slice(0, -2) : w.w.endsWith("다") && w.w.length > 1 ? w.w.slice(0, -1) : w.w; return w.ej.includes(base) && base ? base : (w.ej.includes(w.w) ? w.w : base) }
function langSwHtml(){ return '<div class="langsw" role="group" aria-label="选择语言">' + [["ja","日语"],["ko","韩语"]].map(x => '<button data-a="lang" data-v="' + x[0] + '" aria-pressed="' + (x[0] === LANG) + '">' + x[1] + '</button>').join("") + '</div>' }
function vWordHtml(w, withRead){ return '<div class="vbig" lang="' + TL + '">' + esc(w.w) + (withRead && w.r && w.r !== w.w ? '<small>' + esc(w.r) + '</small>' : "") + '</div>' }

function vChoose(pool, k){
  pool = pool.filter(w => !vKnown(w.k));
  const due = pool.filter(w => vDue(w.k)).sort((a, b) => vget(a.k)[VD] - vget(b.k)[VD]);
  const fresh = pool.filter(w => !vStarted(w.k));
  const rest = pool.filter(w => !vDue(w.k) && vStarted(w.k) && !vMaster(w.k)).sort((a, b) => vWeak(b.k) - vWeak(a.k));
  let ws = due.concat(fresh, rest).slice(0, k);
  if (ws.length < k) ws = ws.concat(shuffle(pool.filter(w => !ws.includes(w))).slice(0, k - ws.length));
  return ws.map(w => w.k);
}
function vDistract(w, field, n, test){
  const pool = shuffle(VL[w.lv] || []), out = [], seen = {[w[field]]: 1};
  const want = test || (() => true);
  for (const x of pool) { if (out.length >= n) break; const v = x[field]; if (!v || seen[v] || !want(x)) continue; seen[v] = 1; out.push(v) }
  for (const x of shuffle(V)) { if (out.length >= n) break; const v = x[field]; if (!v || seen[v]) continue; seen[v] = 1; out.push(v) }
  return out;
}
function vOpts(w, field, test){ return shuffle([w[field]].concat(vDistract(w, field, 3, test))).map(f => ({f, ok: f === w[field]})) }
function startVRound(keys, title, review){
  keys = keys.filter(k => VBY[k]); if (!keys.length) return;
  const tasks = [];
  keys.filter(k => !vStarted(k) && !review).forEach(k => tasks.push({t:"vlearn", k}));
  if (keys.length >= 3) tasks.push({t:"vmatch", ks: shuffle(keys).slice(0, 6)});
  shuffle(keys).forEach(k => tasks.push({t:"vmean", k}));
  shuffle(keys).filter(k => isKo() ? !!VBY[k].r : hasKanji(VBY[k].w) && VBY[k].r !== VBY[k].w).forEach(k => tasks.push({t:"vread", k}));
  shuffle(keys).forEach(k => tasks.push({t:"vk2j", k}));
  shuffle(keys).forEach(k => tasks.push({t:"vspell", k}));
  R = {kind:"vround", title, ids:keys, tasks, i:0, err:{}, good:0, bad:0, combo:0, maxc:0, xp:0, st:{}};
  view.page = "play"; render(); scrollTo(0, 0);
}
function vOk(k, sp){ answered(); const a = vrec(k); a[VO]++; if (sp) a[VS]++; a[VT] = Date.now(); R.good++; R.combo++; R.maxc = Math.max(R.maxc, R.combo); const x = 6 + Math.min(R.combo, 10); R.xp += x; P.xp = (P.xp || 0) + x; changed(); vChanged(kLv(k)) }
function vBad(k){ answered(); const a = vrec(k); a[VM]++; a[VT] = Date.now(); R.bad++; R.combo = 0; R.err[k] = (R.err[k] || 0) + 1; changed(); vChanged(kLv(k)) }
function vFinish(){
  const d = today(), Ls = {};
  R.ids.forEach(k => { const a = vrec(k); a[VB] = R.err[k] ? 1 : Math.min(6, (a[VB] || 0) + 1); a[VD] = d + IV[a[VB]]; a[VT] = Date.now(); Ls[kLv(k)] = 1 });
  Object.keys(Ls).forEach(vChanged); changed(); R.done = true; render();
}
function vNext(){ R.i++; R.st = {}; if (R.i >= R.tasks.length) vFinish(); else render() }
function vRequeue(task){ const k = (R.tasks[R.i].re || 0) + 1; if (k > 2) return; task.re = k; R.tasks.splice(Math.min(R.tasks.length, R.i + 4), 0, task) }
function vPlayHtml(){
  if (R.done) return vEndHtml();
  const pct = Math.round(R.i / R.tasks.length * 100), t = R.tasks[R.i], s = R.st, w = VBY[t.k];
  let h = '<div class="top"><button class="btn ghost" data-a="quit" aria-label="退出">✕</button><div class="prog"><i style="width:' + pct + '%"></i></div><span class="combo">' + (R.combo >= 2 ? R.combo + " 连击" : "") + '</span>' + (t.k ? '<button class="btn ghost vkn" data-a="vknown" title="这个词我已经会了，以后不再出现">✓ 已掌握</button>' : "") + '</div><div class="stage">';
  if (t.t === "vlearn") return h + '<span class="tag">新词 · ' + esc(w.lv) + '</span>' + vWordHtml(w, true) + vCardHtml(w) + '<div class="foot"><button class="btn" data-a="vknown">我已经会了，跳过</button><button class="btn go" data-a="vlearned">记住了，开始练</button></div></div>';
  if (t.t === "vmatch") {
    if (!s.L) { s.L = shuffle(t.ks); s.Rt = shuffle(t.ks); s.gone = {}; s.goneR = {}; s.sel = null }
    h += '<span class="tag ok">配对消消乐 · ' + TN + ' ↔ ' + HN + '</span><p class="muted small">先点左边的' + TN + '，再点右边对应的' + HN + '。</p><div class="board"><div class="col">';
    h += s.L.map(k => '<button class="tile ja' + (s.gone[k] ? " gone" : "") + (s.sel === k ? " sel" : "") + '" data-a="vmL" data-k="' + esc(k) + '" lang="' + TL + '">' + esc(VBY[k].w) + '</button>').join("");
    h += '</div><div class="col">' + s.Rt.map(k => '<button class="tile ko' + (s.goneR[k] ? " gone" : "") + '" data-a="vmR" data-k="' + esc(k) + '" lang="' + HL + '">' + esc(vKoShort(VBY[k])) + '</button>').join("") + '</div></div>';
    return h + '</div>';
  }
  let q = "", opts = null, lang = "";
  if (t.t === "vmean") { if (!s.opts) s.opts = vOpts(w, "cn"); q = '<span class="tag">选意思' + (t.re ? " · 再来一次" : "") + '</span>' + vWordHtml(w, false) + '<p class="muted small">这个词是什么意思？</p>'; opts = s.opts }
  if (t.t === "vread") { if (!s.opts) s.opts = vOpts(w, "r", x => !!x.r && Math.abs(x.r.length - w.r.length) <= 1); q = '<span class="tag sun">' + (isKo() ? "选汉字" : "选读音") + (t.re ? " · 再来一次" : "") + '</span>' + vWordHtml(w, false) + '<p class="muted small">' + (isKo() ? "这个词对应的汉字是哪个？" : "怎么读？") + '</p>'; opts = s.opts; lang = "ja" }
  if (t.t === "vk2j") { if (!s.opts) s.opts = vOpts(w, "w", x => x.pos === w.pos); q = '<span class="tag ok">' + HN.slice(0, 1) + '→' + TN.slice(0, 1) + (t.re ? " · 再来一次" : "") + '</span><div class="mean ko" lang="' + HL + '">' + esc(w.ko) + '</div><div class="z muted small">' + esc(w.cn) + '</div><p class="muted small">' + TN + '怎么说？</p>'; opts = s.opts; lang = "ja" }
  if (opts) {
    h += q + '<div class="opts">' + opts.map((o, i) => { let c = "opt"; if (s.done) { if (o.ok) c += " ok"; else if (i === s.pick) c += " no" } return '<button class="' + c + '" data-a="vopt" data-i="' + i + '"' + (lang ? ' lang="' + TL + '"' : "") + (s.done ? " disabled" : "") + '>' + esc(o.f) + '</button>' }).join("") + '</div>';
    if (s.done) h += vFbHtml(s.ok, w);
    return h + '</div>';
  }
  if (t.t === "vspell") {
    if (isKo()) h += '<span class="tag pink">拼写' + (t.re ? " · 再来一次" : "") + '</span><div class="mean">' + esc(w.cn) + '</div><div class="kochip"><i>' + HN + '</i><span class="ko" lang="' + HL + '">' + esc(w.ko) + '</span></div><p class="muted small">用韩语写出这个词（' + esc(w.pos) + (/动词|形容词/.test(w.pos) ? "，写原形 -다" : "") + '）。</p>';
    else h += '<span class="tag pink">拼读音' + (t.re ? " · 再来一次" : "") + '</span>' + vWordHtml(w, false) + '<div class="kochip"><i>' + HN + '</i><span class="ko" lang="' + HL + '">' + esc(w.ko) + '</span></div><p class="muted small">用假名写出读音（平假名、片假名都行）。' + esc(vShortCn(w)) + '</p>';
    if (s.done) return h + vFbHtml(true, w) + '</div>';
    if (s.retype) h += '<div class="fb no"><div class="h">' + (isKo() ? "正确写法" : "正确读音") + '</div><div class="a" lang="' + TL + '">' + esc(isKo() ? w.w : w.r) + '</div><div class="small">照着打一遍再继续。</div></div>';
    h += '<input class="field' + (s.retype ? " no" : "") + '" id="ans" type="text" lang="' + TL + '" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + (isKo() ? (s.retype ? "照着正确写法打一遍" : "输入韩语") : (s.retype ? "照着正确读音打一遍" : "输入读音")) + '">';
    h += '<div class="foot">' + (s.retype ? "" : '<button class="btn ghost" data-a="vgiveup">不会</button>') + '<button class="btn go" data-a="vsubmit">确定</button></div>';
    return h + '</div>';
  }
  return h + '</div>';
}
function vFbHtml(ok, w){
  return '<div class="fb ' + (ok ? "ok" : "no") + '"><div class="h">' + (ok ? pick(["答对了！","漂亮！","没错！","正解！"]) : "答错了，这个词稍后会再出现") + '</div><div><b class="ja" style="font-size:22px" lang="' + TL + '">' + esc(w.w) + '</b>' + (w.r && w.r !== w.w ? '　<span lang="' + TL + '">' + esc(w.r) + '</span>' : "") + '　' + esc(w.cn) + '　<span class="ko" lang="' + HL + '">' + esc(w.ko) + '</span></div><div class="small" lang="' + TL + '">' + esc(w.ej) + '</div><div class="small muted">' + esc(w.ec) + '</div>' + (tts ? '<div class="says">' + sayBtn(w.ej, TL) + '</div>' : "") + '</div><div class="foot"><button class="btn go" data-a="vnext">继续</button></div>';
}
function vEndHtml(){
  const acc = R.good / Math.max(1, R.good + R.bad), stars = acc >= .9 ? 3 : acc >= .7 ? 2 : 1, errs = Object.keys(R.err);
  let h = '<div class="stage end"><span class="tag ok">' + esc(R.title) + ' · 完成</span><div class="stars">' + [0,1,2].map(i => i < stars ? "★" : '<span class="off">★</span>').join("") + '</div>';
  h += '<h2>+' + R.xp + ' 经验 · 正确率 ' + Math.round(acc * 100) + '% · 最高 ' + R.maxc + ' 连击</h2>';
  h += errs.length ? '<p>这几个词答错过，明天会回来复习：</p><div class="chips" style="justify-content:center">' + errs.map(k => '<span class="chip" lang="' + TL + '">' + esc(VBY[k].w) + '</span>').join("") + '</div>' : R.ids.length ? '<p>全部一次通过，这 ' + R.ids.length + ' 个词的复习间隔都拉长了。</p>' : "";
  if (R.known) h += '<p class="muted">这一轮标为已掌握 ' + R.known + ' 个词，以后不会再出现，可以在单词图鉴里取消。</p>';
  return h + '<div class="foot" style="width:100%"><button class="btn" data-a="vhome">回背单词</button><button class="btn go" data-a="vplay"' + (R.group != null ? ' data-i="' + R.group + '"' : "") + '>再来一轮</button></div></div>';
}
function vMatchTap(side, k){
  const s = R.st;
  if (side === "L") { if (s.gone[k]) return; s.sel = s.sel === k ? null : k; render(); return }
  if (s.sel == null || s.goneR[k]) return;
  if (s.sel === k || vKoShort(VBY[s.sel]) === vKoShort(VBY[k])) {
    s.goneR[k] = 1; s.gone[s.sel] = 1;
    answered(); const a = vrec(s.sel); a[VO]++; a[VT] = Date.now(); R.good++; R.combo++; R.maxc = Math.max(R.maxc, R.combo); R.xp += 4; P.xp = (P.xp || 0) + 4; changed(); vChanged(kLv(s.sel));
    s.sel = null;
    if (Object.keys(s.gone).length === s.L.length) { vNext(); return }
    render();
  } else { vBad(s.sel); s.sel = null; render() }
}
function vAct(a, b){
  if (a === "vhome") { if (R && R.tick) clearInterval(R.tick); R = null; vOpen("vhome"); return true }
  if (a === "vlist") { view.open = -1; view.vmore = 200; vOpen("vlist"); return true }
  if (a === "vtab") { view.vtab = b.dataset.v; view.vmore = 200; view.open = -1; render(); return true }
  if (a === "vtog") { const k = b.dataset.k; vSetKnown(k, !vKnown(k)); const el = document.getElementById("vl"); if (el) el.innerHTML = vlHtml(); return true }
  if (a === "vmore") { view.vmore += 200; const el = document.getElementById("vl"); if (el) el.innerHTML = vlHtml(); return true }
  if (a === "vopen") { const k = b.dataset.k; view.open = view.open === k ? -1 : k; const el = document.getElementById("vl"); if (el) el.innerHTML = vlHtml(); return true }
  if (a === "vplay" || a === "vgroup") {
    const L = vLv();
    const go = () => {
      const gi = b.dataset.i != null && b.dataset.i !== "" ? +b.dataset.i : null;
      const pool = gi != null ? (vGroups(L)[gi] || []) : (VL[L] || []);
      const ks = vChoose(pool, 10);
      if (!ks.length) { view.vnote = gi != null ? "第" + (gi + 1) + "组的词都标为已掌握了，换一组吧。" : "这一级的词都标为已掌握了。"; view.page = "vhome"; R = null; render(); return }
      view.vnote = ""; startVRound(ks, L + " 单词" + (gi != null ? " · 第" + (gi + 1) + "组" : "")); if (R) R.group = gi;
    };
    if (V) go(); else loadVocab().then(go).catch(() => {});
    return true;
  }
  if (!R || R.kind !== "vround") return false;
  const t = R.tasks[R.i], s = R.st;
  if (a === "vknown" && t.k) {
    const k = t.k; vSetKnown(k, true); R.known = (R.known || 0) + 1;
    R.ids = R.ids.filter(x => x !== k); delete R.err[k];
    const before = R.tasks.slice(0, R.i), after = R.tasks.slice(R.i + 1).filter(x => x.k !== k).map(x => x.ks ? Object.assign({}, x, {ks: x.ks.filter(y => y !== k)}) : x).filter(x => !x.ks || x.ks.length >= 3);
    R.tasks = before.concat(after); R.st = {};
    if (R.i >= R.tasks.length) vFinish(); else render();
    return true;
  }
  if (a === "vlearned") { answered(); const x = vrec(t.k); x[VT] = Date.now(); vChanged(kLv(t.k)); vNext(); return true }
  if (a === "vmL" || a === "vmR") { vMatchTap(a === "vmL" ? "L" : "R", b.dataset.k); return true }
  if (a === "vopt") {
    const i = +b.dataset.i; s.pick = i; s.done = true; s.ok = s.opts[i].ok;
    if (s.ok) vOk(t.k); else { vBad(t.k); vRequeue({t:t.t, k:t.k}) }
    render(); return true;
  }
  if (a === "vnext") { vNext(); return true }
  if (a === "vgiveup") { vBad(t.k); s.retype = true; vRequeue({t:"vspell", k:t.k}); render(); return true }
  if (a === "vsubmit") { vSubmit(); return true }
  return false;
}
function vSubmit(){
  const t = R.tasks[R.i], s = R.st, w = VBY[t.k], f = document.getElementById("ans"); if (!f) return;
  const v = f.value.trim(); if (!v) { f.classList.add("no"); return }
  const ok = isKo() ? (VL[w.lv] || [w]).some(x => (x === w || (x.cn === w.cn && x.ko === w.ko)) && norm(v.normalize("NFC")) === norm(x.w)) : hira(norm(v)) === hira(norm(w.r)) || norm(v) === norm(w.w);
  if (s.retype) { if (ok) vNext(); else { f.value = ""; f.classList.add("no") } return }
  if (ok) { s.done = true; vOk(t.k, true) } else { vBad(t.k); s.retype = true; vRequeue({t:"vspell", k:t.k}) }
  render();
}

/* ---------- 渲染 & 事件 ---------- */
/* ---------- 韩语模式：日语对照加假名注音 ---------- */
let FURI = null, furiQ = false;
function rubyUnits(f){ const u = [], re = /\{([^|{}]+)\|([^{}]+)\}/g; let last = 0, m; while ((m = re.exec(f))) { for (const ch of f.slice(last, m.index)) u.push({t:ch}); u.push({t:m[1], r:m[2]}); last = re.lastIndex } for (const ch of f.slice(last)) u.push({t:ch}); return u }
function furiHtml(f, a, b){
  let h = "", pos = 0, open = false;
  for (const x of rubyUnits(f)) {
    const s0 = pos, e0 = pos + x.t.length; pos = e0; const inM = a < b && s0 < b && e0 > a;
    if (inM && !open) { h += "<mark>"; open = true } if (!inM && open) { h += "</mark>"; open = false }
    h += x.r ? "<ruby>" + esc(x.t) + "<rt>" + esc(x.r) + "</rt></ruby>" : esc(x.t);
  }
  return open ? h + "</mark>" : h;
}
function furiPass(){
  if (LANG !== "ko" || !FURI) return;
  app.querySelectorAll('[lang="ja"]:not([data-fu])').forEach(el => {
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
    el.setAttribute("data-fu", "1");
    if ([...el.children].some(k => k.tagName !== "MARK")) return;
    const f = FURI[el.textContent]; if (!f) return;
    const mk = el.querySelector("mark"); let a = 0, b = 0;
    if (mk) { for (const n of el.childNodes) { if (n === mk) break; a += n.textContent.length } b = a + mk.textContent.length }
    el.innerHTML = furiHtml(f, a, b);
  });
}
if (typeof MutationObserver !== "undefined") new MutationObserver(() => { if (!furiQ) { furiQ = true; Promise.resolve().then(() => { furiQ = false; furiPass() }) } }).observe(app, {childList:true, subtree:true});

function render(){
  if (view.page === "play" && R) {
    app.innerHTML = playHtml();
    const f = document.getElementById("ans");
    if (f && f.tagName === "INPUT") { try { f.focus({preventScroll:true}) } catch (e) {} }
    return;
  }
  app.innerHTML = view.page === "unit" ? unitHtml() : view.page === "list" ? listHtml() : view.page === "dlist" ? dlistHtml() : view.page === "vhome" ? vhomeHtml() : view.page === "vlist" ? vlistHtml() : homeHtml();
  syncNote();
}
function goHome(){ if (R && R.tick) clearInterval(R.tick); R = null; view.page = "home"; view.open = -1; render(); scrollTo(0, 0) }

function matchTap(side, n){
  const s = R.st;
  if (side === "L") { if (s.gone[n]) return; s.sel = s.sel === n ? null : n; render(); return }
  if (s.sel == null || s.goneR[n]) return;
  if (s.sel === n || sideText(BY[s.sel], s.side) === sideText(BY[n], s.side)) {
    s.goneR[n] = 1; n = s.sel; s.gone[n] = 1;
    if (R.kind === "rush") {
      R.score++; answered(); const p = rec(n); p.ch++; p.seen++; touch(n); changed();
      s.sel = null;
      if (Object.keys(s.gone).length === s.L.length) rushBoard();
      render(); return;
    }
    const p = rec(n); p.ch++; touch(n); answered(); R.good++; R.combo++; R.maxc = Math.max(R.maxc, R.combo);
    R.xp += 6; P.xp = (P.xp || 0) + 6; changed();
    s.sel = null;
    if (Object.keys(s.gone).length === s.L.length) { next(); return }
    render();
  } else {
    const wrong = s.sel;
    if (R.kind === "rush") { R.miss++; const p = rec(wrong); p.miss++; touch(wrong); changed() }
    else gainBad(wrong);
    s.sel = null; render();
    const t = document.getElementById("mr" + n); if (t) t.classList.add("bad");
  }
}

function act(ev){
  const b = ev.target.closest("[data-a]"); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === "say") { say(b.dataset.t, b.dataset.l); return }
  if (a === "lang") { if (b.dataset.v !== LANG) setLang(b.dataset.v); return }
  if (a === "retry") { loadData(LANG); render(); return }
  if (a === "quit" && R && R.kind === "vround") { R = null; vOpen("vhome"); return }
  if (a === "home" || a === "quit") { goHome(); return }
  if (a === "lvl") { if (LEVELS.includes(b.dataset.v)) { P.lvl = b.dataset.v; P.lvlT = Date.now(); view.q = ""; view.vq = ""; changed() } render(); return }
  if (vAct(a, b)) return;
  if (a === "unit") { view.page = "unit"; view.unit = +b.dataset.u; view.open = -1; render(); scrollTo(0, 0); return }
  if (a === "list") { view.page = "list"; view.open = -1; render(); scrollTo(0, 0); return }
  if (a === "dlist") { if (R && R.tick) clearInterval(R.tick); R = null; view.page = "dlist"; render(); scrollTo(0, 0); return }
  if (a === "dopen") { startDiff(+b.dataset.i); return }
  if (a === "open") { const n = +b.dataset.n; view.open = view.open === n ? -1 : n; if (view.page === "list") document.getElementById("gl").innerHTML = glHtml(); else render(); return }
  if (a === "ltab") { view.ltab = b.dataset.v; view.open = -1; render(); return }
  if (a === "play") { const u = +b.dataset.u; const un = UNITS.find(x => x.u === u); startRound(chooseIds(un.ids, 6), LVNAME[un.lv] + " 第 " + un.k + " 关 · " + un.t); R.unit = u; return }
  if (a === "review") {
    const ids = dueList().slice(0, 8).map(g => g.n);
    if (ids.length) { startRound(ids, "今日复习", true); return }
    loadVocab().then(() => { const ks = vDueKeys().slice(0, 10); if (ks.length) startVRound(ks, "今日复习 · 单词", true) }).catch(() => {});
    return;
  }
  if (a === "rush") { startRush(b.dataset.u ? +b.dataset.u : 0); return }
  if (a === "survive") { startSurvive(); return }
  if (!R) return;
  const s = R.st;
  if (R.kind === "diff") {
    if (a === "dnext") { R.i++; R.st = {}; if (R.i >= R.d.qs.length) { if (R.score > (P.diff[R.d.id] || 0)) P.diff[R.d.id] = R.score; changed() } render(); return }
    if (a === "dagain") { R.i = 0; R.score = 0; R.st = {}; render(); return }
    if (a === "dopt") { const q = R.d.qs[R.i], i = +b.dataset.i; s.pick = i; s.done = true; s.ok = i === q.ans; answered(); if (s.ok) { R.score++; P.xp = (P.xp || 0) + 8 } changed(); render(); return }
    return;
  }
  const t = R.kind === "round" ? cur() : null;
  if (a === "mL" || a === "mR") { matchTap(a === "mL" ? "L" : "R", +b.dataset.n); return }
  if (a === "learned") { const p = rec(t.n); p.seen++; touch(t.n); answered(); changed(); next(); return }
  if (a === "next") { next(); return }
  if (a === "showcn") { s.cn = true; R.combo = 0; render(); return }
  if (a === "opt") {
    const i = +b.dataset.i; s.pick = i; s.done = true; s.ok = s.opts[i].ok;
    if (s.ok) gainOk(t.n, "ch"); else { gainBad(t.n); requeue({t:"choose", n:t.n, e:exFor(t.n, 1)}) }
    render(); return;
  }
  if (a === "put") { const i = +b.dataset.i; if (!s.put.includes(i)) s.put.push(i); render(); return }
  if (a === "unput") { s.put.splice(+b.dataset.j, 1); render(); return }
  if (a === "clear") { s.put = []; render(); return }
  if (a === "check") {
    const built = s.put.map(i => s.tok[i]).join("");
    s.done = true; s.ok = norm(built) === norm(jt(t.e.j));
    if (s.ok) gainOk(t.n); else { gainBad(t.n); requeue({t:"build", n:t.n, e:t.e}) }
    render(); return;
  }
  if (a === "hint") { s.hint = true; const v = (document.getElementById("ans") || {}).value || ""; render(); const f = document.getElementById("ans"); if (f) f.value = v; return }
  if (a === "giveup") {
    if (t.t === "spell") { gainBad(t.n); s.retype = true; requeue({t:"spell", n:t.n, e:exFor(t.n, 3)}); render(); return }
    if (t.t === "trans") { s.text = ""; s.done = true; s.counted = true; gainBad(t.n); render(); return }
  }
  if (a === "newtopic") { t.topic = pick(TOPICS.filter(x => x !== t.topic)); render(); return }
  if (a === "submit") { submit(); return }
  if (a === "ai") { aiCheck(); return }
  if (a === "selfjudge") {
    const ok = b.dataset.v === "1";
    if (t.t === "use") { if (ok) gainOk(t.n, "use"); else gainBad(t.n) }
    else if (t.t === "trans") { if (ok && s.text) gainOk(t.n, "sp"); else if (!s.counted) gainBad(t.n) }
    next(); return;
  }
  if (a === "sopt") {
    const i = +b.dataset.i; s.pick = i; s.done = true; s.ok = s.opts[i].ok;
    answered(); const p = rec(s.n); p.seen++;
    if (s.ok) { R.score++; p.ch++ } else { R.lives--; p.miss++; p.b = Math.min(p.b || 0, 1); p.due = Math.min(p.due || today() + 1, today() + 1) }
    touch(s.n); changed(); render(); return;
  }
  if (a === "snext") {
    if (R.lives <= 0) { R.over = true; if (R.score > (P.best.s || 0)) { P.best.s = R.score; R.rec = true } P.xp = (P.xp || 0) + R.score * 4; changed(); render(); return }
    surviveNext(); render(); return;
  }
}
function submit(){
  const t = cur(), s = R.st, f = document.getElementById("ans"); if (!f) return;
  const v = f.value.trim(); if (!v) { f.classList.add("no"); return }
  if (t.t === "spell") {
    const ok = spellOk(v, t.e);
    if (s.retype) { if (ok) next(); else { f.value = ""; f.classList.add("no") } return }
    if (ok) { s.done = true; gainOk(t.n, "sp"); render() }
    else { gainBad(t.n); s.retype = true; requeue({t:"spell", n:t.n, e:exFor(t.n, 3)}); render() }
    return;
  }
  if ((v.match(isKo() ? /[\uac00-\ud7a3]/g : /[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length < 4) { f.classList.add("no"); f.value = v; f.placeholder = "请写一个完整的" + TN + "句子"; return }
  s.text = v; s.done = true;
  if (t.t === "trans" && norm(v) === norm(jt(t.e.j))) { s.exact = true; gainOk(t.n, "sp"); s.counted = true }
  render();
  if (sample && !s.exact) aiCheck();
}

app.addEventListener("click", act);
app.addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.id === "ans" && e.target.tagName === "INPUT" && !e.isComposing) { e.preventDefault(); if (R && R.kind === "vround") vSubmit(); else submit() }
});
app.addEventListener("input", e => {
  if (e.target.id === "vq") { view.vq = e.target.value; view.vmore = 200; view.open = -1; const el = document.getElementById("vl"); if (el) el.innerHTML = vlHtml(); return }
  if (e.target.id === "q") { view.q = e.target.value; view.open = -1; const gl = document.getElementById("gl"); if (gl) gl.innerHTML = glHtml() }
});

/* ---------- 启动 ---------- */
function normKoItem(g, i){
  const o = Object.assign({}, g, {ko: g.ja || "", read: "", n: g.n || i + 1});
  o.ex = (g.ex || []).map(e => ({j: e.k, a: e.a, x: e.x || [], ko: e.ja || "", ka: e.jaa || "", c: e.c || "", alt: e.alt}));
  return o;
}
function normKoDiff(d){ return Object.assign({}, d, {qs: (d.qs || []).map(q => Object.assign({}, q, {j: q.k || q.j || "", ko: q.ja || ""}))}) }
function loadData(l){
  const S = ST[l], lc = LANGS[l];
  if (S.loaded || S.loading) return;
  S.loading = true; S.failed = false;
  Promise.all([
    fetch(lc.items).then(r => { if (r.ok === false) throw new Error("http"); return r.json() }),
    fetch(lc.diff).then(r => r.json()).catch(() => [])
  ]).then(([items, diffs]) => {
    if (l === "ko" && !FURI) Promise.resolve().then(() => fetch("ko_furi.json")).then(r => r.json()).then(f => { if (f && typeof f === "object") { FURI = f; furiPass() } }).catch(() => {});
    if (!Array.isArray(items)) throw new Error("bad");
    if (l === "ko") { items = items.map(normKoItem); diffs = Array.isArray(diffs) ? diffs.map(normKoDiff) : [] }
    const by = {}; items.forEach(g => { by[g.n] = g });
    const d = Array.isArray(diffs) ? diffs.filter(x => x && x.qs && x.qs.length) : [];
    const m = {}; items.forEach(g => { const L = g.lv || "N1"; (m[g.u] || (m[g.u] = {u:g.u, t:g.ut || "", lv:L, ids:[]})).ids.push(g.n) });
    const units = Object.keys(m).map(Number).sort((a, b) => a - b).map(k => m[k]);
    const cnt = {}; units.forEach(u => { u.k = cnt[u.lv] = (cnt[u.lv] || 0) + 1 });
    Object.assign(S, {G:items, BY:by, D:d, UNITS:units, loaded:true, loading:false});
    if (LANG === l) { G = S.G; BY = S.BY; UNITS = S.UNITS; D = S.D; render() }
    initCloud(S);
  }).catch(() => { S.loading = false; S.failed = true; if (LANG === l) render() });
}
function setLang(l){
  if (!LANGS[l]) return;
  if (R && R.tick) clearInterval(R.tick);
  R = null;
  if (ST[LANG] && ST[LANG].inited) CS();
  const S = ST[l];
  if (!S.inited) { loadLocal(S); vLoadLocal(S); S.inited = true }
  useState(l);
  try { localStorage.setItem(LANGKEY, l) } catch (e) {}
  view = {page:"home", unit:0, open:-1, q:"", ltab:"all", vq:"", vtab:"all", vmore:200};
  if (!S.loaded) loadData(l);
  render(); scrollTo(0, 0);
}
ST.ja = mkState("ja"); ST.ko = mkState("ko");
(function(){ let l = "ja"; try { const x = localStorage.getItem(LANGKEY); if (LANGS[x]) l = x } catch (e) {} setLang(l); initAI() })();
}
