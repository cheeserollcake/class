/* 대회 관리: 리그 · 토너먼트 만들기, 경기 기록, 순위표, 대진표 (레이아웃은 체육 워크스페이스 대회 운영과 같게) */
(() => {
'use strict';
const APP = window.APP;
const { h, toast, errMsg } = APP;

const C = { index: null, cache: {}, cur: null, pend: false, cv: false, bmode: 'h', missing: new Set(), seen: null, deleted: new Set(), unsaved: null };
APP.onClear.push(() => { try { clearTimeout(saveT); clearTimeout(saveIdxT); saveIdxT = null; } catch (e) { /* 아직 없음 */ } C.index = null; C.cache = {}; C.cur = null; C.missing = new Set(); C.seen = null; C.deleted = new Set(); C.unsaved = null; });
APP.onRefresh(async () => { if (typeof flushContest === 'function') await flushContest(); C.index = null; C.cache = {}; });
try { const p = JSON.parse(localStorage.getItem('contest_view') || '{}'); C.pend = !!p.pend; C.cv = !!p.cv; C.bmode = p.bmode || 'h'; C.sort = ['asc', 'desc'].includes(p.sort) ? p.sort : 'order'; } catch (e) { /* 기본 */ }
const saveView = () => { try { localStorage.setItem('contest_view', JSON.stringify({ pend: C.pend, cv: C.cv, bmode: C.bmode, sort: C.sort })); } catch (e) { /* 저장 안 됨 */ } };

const UNIT = { individual: '개인', team: '팀', class: '반대항' };
const SCORING = [['score', '득점·실점'], ['sets', '세트 스코어'], ['wdl', '승·무·패'], ['bowling', '볼링 점수판(10프레임)']];   // 볼링 점수판은 볼링 종목일 때만 보여요
const roster = () => APP.roster();
const stu = (n) => roster().find((s) => s.num === n);
const gcls = (g) => APP.gcls(g);
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const unitWord = (c) => (c.unit === 'team' ? '팀' : c.unit === 'class' ? '반' : '명');

/* ---------- 대진 만들기 ---------- */
/* 리그: 원형 방식. 라운드마다 한 참가자는 한 경기만 (entrant 인덱스) */
function leagueMatches(n, legs) {
  const t = Array.from({ length: n }, (_, i) => i); if (t.length % 2) t.push(null);
  const L = t.length; let arr = t.slice(); const base = [];
  for (let r = 0; r < L - 1; r++) {
    const ms = [];
    for (let i = 0; i < L / 2; i++) { const a = arr[i], b = arr[L - 1 - i]; if (a != null && b != null) ms.push(r % 2 ? [b, a] : [a, b]); }
    base.push(ms); arr = [arr[0], arr[L - 1], ...arr.slice(1, L - 1)];
  }
  const all = legs === 2 ? [...base, ...base.map((ms) => ms.map(([a, b]) => [b, a]))] : base;
  const out = []; all.forEach((ms, r) => ms.forEach(([a, b]) => out.push({ a, b, r })));
  return out;
}
/* 토너먼트: 2의 거듭제곱 칸, 부전승은 위 시드에게 고르게 */
function seedsFor(len) { let size = 2; while (size < len) size *= 2; let s = [1, 2]; while (s.length < size) { const m = s.length * 2 + 1; s = s.flatMap((x) => [x, m - x]); } return s; }
const makeSlots = (ids) => seedsFor(ids.length).map((sd) => (ids[sd - 1] != null ? ids[sd - 1] : null));
const seedOrder = (slots) => { const sd = seedsFor(slots.length); return slots.map((id, k) => ({ id, s: sd[k] })).filter((x) => x.id != null).sort((a, b) => a.s - b.s).map((x) => x.id); };
const arrangeIds = (ids, big) => [...ids.filter((i) => big[i]), ...ids.filter((i) => !big[i])];
const roundName = (cnt) => (cnt === 1 ? '결승' : cnt === 2 ? '준결승' : `${cnt * 2}강`);
/* 토너먼트 대진. dv('m'/'f')를 주면 남녀 따로 토너먼트의 그 부 대진 (기록 키 앞에 m/f) */
const slotsOf = (c, dv) => (dv && c.dslots ? c.dslots[dv] || [] : c.slots || []);
const tSplit = (c) => c.format !== 'league' && c.split && c.dslots;
const brackets = (c) => (tSplit(c) ? ['m', 'f'].filter((dv) => slotsOf(c, dv).length >= 2).map((dv) => bracket(c, dv)) : [bracket(c)]);
function bracket(c, dv) {
  const SL = slotsOf(c, dv), P = dv || '', [cst, cn] = dv ? courtRange(c, dv) : [1, c.courts];
  const size = SL.length, R = Math.round(Math.log2(size)), rounds = []; let no = 0;
  for (let r = 0; r < R; r++) {
    const cnt = size >> (r + 1), ms = [];
    for (let i = 0; i < cnt; i++) {
      let a, b, bye = false;
      if (r === 0) { a = SL[2 * i]; b = SL[2 * i + 1]; bye = a == null || b == null; } else { a = rounds[r - 1][2 * i].w; b = rounds[r - 1][2 * i + 1].w; }
      const key = `${P}t${r}-${i}`, res = a != null && b != null ? c.res[key] || null : null;
      const m = { key, r, i, a: a ?? null, b: b ?? null, bye, res, name: roundName(cnt), div: dv || '', ...((c.sched || {})[key] || {}) };
      m.w = bye ? (a ?? b ?? null) : res ? (res.w === 'a' ? a : res.w === 'b' ? b : null) : null;
      m.l = !bye && res ? (res.w === 'a' ? b : res.w === 'b' ? a : null) : null;
      ms.push(m);
    }
    let k = 0, rn = 0; ms.forEach((m) => { if (!m.bye) { m.rn = ++rn; m.no = ++no; m.court = cst + (k++ % cn); } });
    rounds.push(ms);
  }
  let third = null;
  if (c.third && R >= 2) { const sf = rounds[R - 2]; const a = sf[0].l, b = sf[1].l; third = { key: P + 'third', third: true, a, b, res: a != null && b != null ? c.res[P + 'third'] || null : null, name: '3·4위전', court: cst, no: ++no, div: dv || '', ...((c.sched || {})[P + 'third'] || {}) }; }
  const pre = R >= 2 && preOn(c, rounds[0]);
  if (pre) rounds[0].forEach((m) => { m.name = '예선'; });   // 예선 모드: 대진은 그대로, 부르는 이름과 보이는 모양만 바뀜
  return { rounds, third, final: rounds[R - 1][0], dv: dv || '', prelim: pre, byes: byeCount(rounds[0]) };
}
/* ---------- 예선: 10팀이면 16강(부전승 6) 대신 '예선 2경기 → 8강'으로 보여 주기 ---------- */
const byeCount = (r0) => r0.filter((m) => m.bye).length;
/* c.prelim: true(예선 모드) · false(처음 대진 그대로) · 없음(부전승이 실제 경기보다 많으면 예선 모드) */
const preOn = (c, r0) => { const by = byeCount(r0); if (!by) return false; return c.prelim != null ? !!c.prelim : by > r0.length - by; };
const prelimText = (n) => { let size = 2; while (size < n) size *= 2; const by = size - n, real = size / 2 - by; return { size, by, real, full: `${roundName(size / 2)}부터 (부전승 ${by})`, pre: `${roundName(size / 4)}부터 (예선 ${real}경기)` }; };
/* 리그 경기 순서: 빅매치는 뒤로, 한 차례(경기장 수만큼)에 같은 참가자가 겹치지 않게 */
/* 팀 이름 옆에 팀원 이름 (팀 대회) */
function memEl(c, i, cls) {
  const e = c.entrants[i]; if (!e || c.unit !== 'team' || !(e.members || []).length) return null;
  const R = roster(), names = e.members.map((n) => (R.find((s) => s.num === n) || {}).name).filter(Boolean);
  return names.length ? h('small', { class: cls || 'cz-mem' }, names.join(' ')) : null;
}
/* 남녀 따로 리그: 참가자마다 부(m 남자부 / f 여자부) */
const divOf = (c, i) => (c.split && c.entrants[i] ? c.entrants[i].div || 'm' : '');
const DIVN = { m: '남자부', f: '여자부' };
/* 경기장 나누기: 남자부는 1~mCourts, 여자부는 그 다음 경기장 */
const courtRange = (c, dv) => (c.split && c.mCourts && c.mCourts < c.courts ? (dv === 'f' ? [c.mCourts + 1, c.courts - c.mCourts] : [1, c.mCourts]) : [1, c.courts]);
function arranged(c) {
  const big = c.big || {}, bm = (m) => big[m.a] && big[m.b];
  const list = c.matches.map((m, idx) => ({ ...m, key: 'm' + idx, res: c.res['m' + idx] || null, bigm: bm(m), div: divOf(c, m.a) }));
  const splitCourts = c.split && c.mCourts && c.mCourts < c.courts;
  if (c.manualOrder) {   // 선생님이 순서를 직접 바꾼 뒤에는 그 순서 그대로, 경기장만 차례로
    const cnt = {}; list.forEach((q, i) => { if (splitCourts) { const [st, n] = courtRange(c, q.div); cnt[q.div] = (cnt[q.div] || 0) + 1; q.court = st + ((cnt[q.div] - 1) % n); } else q.court = (i % c.courts) + 1; q.no = i + 1; });
    return list;
  }
  const pack = (items, n) => {   // 한 차례(경기장 n개)에 같은 참가자가 겹치지 않게
    const rest = [...items.filter((m) => !m.bigm), ...items.filter((m) => m.bigm)], slots = [];
    while (rest.length) {
      const used = new Set(), slot = [];
      for (let i = 0; i < rest.length && slot.length < n;) { const q = rest[i]; if (used.has(q.a) || used.has(q.b)) { i++; continue; } used.add(q.a); used.add(q.b); slot.push(q); rest.splice(i, 1); }
      slots.push(slot);
    }
    return slots;
  };
  const out = [];
  if (splitCourts) {   // 남자부·여자부가 각자 경기장에서 동시에
    const [ms, mn] = courtRange(c, 'm'), [fs, fn] = courtRange(c, 'f');
    const A = pack(list.filter((q) => q.div !== 'f'), mn), B = pack(list.filter((q) => q.div === 'f'), fn);
    for (let t = 0; t < Math.max(A.length, B.length); t++) {
      (A[t] || []).forEach((q, k) => { q.court = ms + k; out.push(q); });
      (B[t] || []).forEach((q, k) => { q.court = fs + k; out.push(q); });
    }
  } else pack(list, c.courts).forEach((slot) => slot.forEach((q, k) => { q.court = k + 1; out.push(q); }));
  out.forEach((q, i) => { q.no = i + 1; });
  return out;
}
/* 남녀 따로를 고르면 경기장도 남녀로 나눔 (경기장이 1개면 2개로) */
function splitCourtsOn(d) {
  if (!d.split) { d.mCourts = null; return; }
  if (d.courts < 2) d.courts = 2;
  if (!d.mCourts || d.mCourts >= d.courts) d.mCourts = Math.max(1, Math.floor(d.courts / 2));
}
/* 남녀 따로 토너먼트: 부마다 대진 칸 (어느 부든 2명(팀) 미만이면 null) */
function tDivSlots(c, rand) {
  const ids = (dv) => c.entrants.map((_, i) => i).filter((i) => (c.entrants[i].div || 'm') === dv);
  const m = ids('m'), f = ids('f'); if (m.length < 2 || f.length < 2) return null;
  const arr = (x) => makeSlots(arrangeIds(rand ? shuffle(x) : x, c.big || {}));
  return { m: arr(m), f: arr(f) };
}
/* 남녀 따로 리그의 대진: 부마다 따로 돌려 짜기 */
function splitMatches(c) {
  const out = [];
  ['m', 'f'].forEach((dv) => {
    const ids = c.entrants.map((_, i) => i).filter((i) => (c.entrants[i].div || 'm') === dv);
    leagueMatches(ids.length, c.legs).forEach((m) => out.push({ a: ids[m.a], b: ids[m.b], r: m.r }));
  });
  return out;
}
/* 팀(또는 학생)의 남녀: 많은 쪽 */
function setDivs(c) {
  const R = roster(), g = (n) => (R.find((s) => s.num === n) || {}).gender;
  let mixed = 0;
  c.entrants.forEach((e) => {
    const mem = e.members || [], m = mem.filter((n) => g(n) === '남').length, f = mem.filter((n) => g(n) === '여').length;
    e.div = f > m ? 'f' : 'm'; if (m && f) mixed++;
  });
  return mixed;
}
function allGames(c) {
  if (c.format === 'bw') return [];
  if (c.format === 'league') return arranged(c);
  return brackets(c).flatMap((b) => [...b.rounds.flat().filter((x) => !x.bye), ...(b.third ? [b.third] : [])]);
}
function progress(c) { if (c.format === 'bw') return bwProgress(c); const l = allGames(c); const t = l.length, d = l.filter((x) => x.res).length; return { done: d, total: t, pct: t ? Math.round(d / t * 100) : 0 }; }

/* ---------- 순위 ---------- */
function standings(c, dv) {
  const T = c.entrants.map((e, i) => ({ i, p: 0, w: 0, d: 0, l: 0, f: 0, a: 0 }));
  c.matches.forEach((m, idx) => { const r = c.res['m' + idx]; if (!r) return; const A = T[m.a], B = T[m.b]; A.p++; B.p++;
    if (r.sa != null) { A.f += r.sa; A.a += r.sb; B.f += r.sb; B.a += r.sa; }
    if (r.w === 'a') { A.w++; B.l++; } else if (r.w === 'b') { B.w++; A.l++; } else { A.d++; B.d++; } });
  const rows = T.map((x) => ({ ...x, pts: x.w * c.pts.w + x.d * c.pts.d + x.l * c.pts.l, diff: x.f - x.a })).filter((x) => !dv || divOf(c, x.i) === dv);
  const h2h = (x, y) => { let s = 0; c.matches.forEach((m, idx) => { const r = c.res['m' + idx]; if (!r) return; if (m.a === x.i && m.b === y.i) s += r.w === 'a' ? 1 : r.w === 'b' ? -1 : 0; else if (m.a === y.i && m.b === x.i) s += r.w === 'b' ? 1 : r.w === 'a' ? -1 : 0; }); return s; };
  rows.sort((x, y) => y.pts - x.pts || (c.tie === 'h2h' ? h2h(y, x) : 0) || y.diff - x.diff || y.f - x.f || y.w - x.w || (c.tie !== 'h2h' ? h2h(y, x) : 0) || x.i - y.i);
  let rank = 0; rows.forEach((r, k) => { const p = rows[k - 1]; if (!p || p.pts !== r.pts || p.diff !== r.diff || p.f !== r.f || p.w !== r.w) rank = k + 1; r.rank = rank; });
  return rows;
}
/* 토너먼트 순위: 진 라운드로 순위가 정해져요 (결승 진출·우승, 3·4위전, 4강·8강 탈락 …) */
function tourStandings(c, br) {
  const R = br.rounds.length, dv = br.dv, SL = slotsOf(c, dv).filter((x) => x != null);
  const T = new Map(SL.map((i) => [i, { i, p: 0, w: 0, l: 0, f: 0, a: 0, elim: null, rank: null, label: '진행 중' }]));
  const tally = (x, r) => {
    if (!x || x.bye || !x.res) return;
    const A = T.get(x.a), B = T.get(x.b); if (!A || !B) return;
    A.p++; B.p++;
    if (x.res.sa != null) { A.f += x.res.sa; A.a += x.res.sb; B.f += x.res.sb; B.a += x.res.sa; }
    if (x.res.w === 'a') { A.w++; B.l++; if (r != null) B.elim = r; } else if (x.res.w === 'b') { B.w++; A.l++; if (r != null) A.elim = r; }
  };
  br.rounds.forEach((ms, r) => ms.forEach((x) => tally(x, r)));
  tally(br.third, null);
  T.forEach((t) => {
    if (br.final.w === t.i) { t.rank = 1; t.label = '우승'; return; }
    if (t.elim == null) return;   // 아직 안 졌음 = 진행 중
    if (t.elim === R - 1) { t.rank = 2; t.label = '준우승'; return; }
    if (t.elim === R - 2) {
      const th = br.third && br.third.res ? br.third.res.w : null;
      if (th) { const won = (th === 'a' ? br.third.a : br.third.b) === t.i; t.rank = won ? 3 : 4; t.label = won ? '3위' : '4위'; }
      else { t.rank = 3; t.label = '4강'; }
      return;
    }
    t.rank = 2 ** (R - t.elim - 1) + 1; t.label = `${br.rounds[t.elim][0].name} 탈락`;
  });
  const rows = [...T.values()].map((t) => ({ ...t, diff: t.f - t.a }));
  rows.sort((x, y) => (x.rank == null ? 0 : 1) - (y.rank == null ? 0 : 1) || (x.rank || 0) - (y.rank || 0) || y.w - x.w || y.diff - x.diff || y.f - x.f || x.i - y.i);
  return rows;
}
const scText = (c, r) => (!r ? 'vs' : c.scoring === 'wdl' ? (r.w === 'a' ? '승 : 패' : r.w === 'b' ? '패 : 승' : '무 : 무') : `${r.sa} : ${r.sb}`);

/* ---------- 저장 (경기·기록을 짧게 줄여서) ---------- */
const keyOf = (id) => 'contest:c:' + id;
const pack = (c) => ({ v: 2, ...c, matches: c.matches ? c.matches.map((m) => (m.date || m.period || m.place ? [m.a, m.b, m.r, m.date || null, m.period || null, m.place || null] : [m.a, m.b, m.r])) : undefined, res: Object.fromEntries(Object.entries(c.res || {}).map(([k, r]) => [k, r.bowl ? [r.sa ?? null, r.sb ?? null, r.w, r.bowl] : [r.sa ?? null, r.sb ?? null, r.w]])) });   // 볼링은 4번째에 점수판
const unpack = (o) => ({ ...o, matches: o.matches ? o.matches.map((m) => ({ a: m[0], b: m[1], r: m[2], ...(m[3] || m[4] || m[5] ? { date: m[3] || undefined, period: m[4] || undefined, place: m[5] || undefined } : {}) })) : undefined, res: Object.fromEntries(Object.entries(o.res || {}).map(([k, r]) => [k, r[3] ? { sa: r[0], sb: r[1], w: r[2], bowl: r[3] } : { sa: r[0], sb: r[1], w: r[2] }])), out: o.out || {}, big: o.big || {}, live: o.live || {} });
/* 예전 형식(v1) 대회 옮기기 */
function migrate(o) {
  const ms = (o.matches || []).map((a) => ({ a: a[0] ?? null, b: a[1] ?? null, r: a[2] || 0, sa: a[5] ?? null, sb: a[6] ?? null, w: a[7] || 0, k: a[10] || null, p: a[11] || null }));
  const W = (m) => (m.w === 1 ? 'a' : m.w === 2 ? 'b' : m.w === 3 ? 'd' : null);
  const unit = o.unit === 'solo' ? 'individual' : o.unit;
  const c = { id: o.id, name: o.name, format: o.kind === 'cup' ? 'tournament' : 'league', unit, created: o.created, legs: o.cfg && o.cfg.double ? 2 : 1, draw: true, pts: (o.cfg && o.cfg.pts) || { w: 3, d: 1, l: 0 }, tie: 'diff', third: !!(o.cfg && o.cfg.third),
    scoring: 'score', target: o.cfg && o.cfg.scoring === 'target' ? o.cfg.target : null, sets: 3, courts: (o.cfg && o.cfg.courts) || 1,
    entrants: (o.teams || []).map((t, i) => ({ id: 'e' + i, name: t.name, members: t.members || [] })), res: {}, out: {}, big: {}, live: {} };
  if (c.format === 'league') { c.matches = ms.map((m) => ({ a: m.a, b: m.b, r: m.r })); ms.forEach((m, i) => { if (W(m)) c.res['m' + i] = { sa: m.sa, sb: m.sb, w: W(m) }; }); }
  else {
    const r0 = ms.filter((m) => m.r === 0 && m.k !== 'third'); c.slots = r0.flatMap((m) => [m.a === -1 ? null : m.a, m.b === -1 ? null : m.b]);
    const byR = {}; ms.forEach((m) => { if (m.k === 'third') { if (W(m)) c.res.third = { sa: m.sa, sb: m.sb, w: W(m) }; return; } (byR[m.r] = byR[m.r] || []).push(m); });
    Object.entries(byR).forEach(([r, list]) => list.forEach((m, i) => { const w = m.w ? (m.w === 1 ? 'a' : 'b') : null; if (w && m.a !== -1 && m.b !== -1) c.res[`t${r}-${i}`] = { sa: m.sa, sb: m.sb, w }; }));
  }
  return c;
}
/* ---------- 다른 사이트(체육 워크스페이스 onion-pe) 대회 가져오기 ----------
   내보낸 JSON의 tournaments.leagues[]: 참가자 이름, 경기(home/away, 점수, 상태), 승점, 경기장 수 */
function fromPe(L) {
  const R = roster(), bare = (n) => String(n || '').replace(/^\s*\([^)]*\)\s*/, '').trim();
  const names = (L.teams || []).map((t) => (typeof t === 'string' ? t : (t && t.name) || ''));
  const miss = [];
  const entrants = names.map((full, i) => {
    const nm = bare(full), unit = L.scope === 'team' ? 'team' : L.scope === 'class' ? 'class' : 'individual';
    if (unit === 'individual') {
      const s = R.find((x) => x.name === nm);
      if (!s) { miss.push(nm); return { id: 'x' + i, name: nm, members: [] }; }
      return { id: 'e' + s.num, name: s.name, sub: s.num + '번', members: [s.num] };
    }
    const mem = ((L.members && L.members[full]) || []).map((sid) => { const st = (L._students || []).find((x) => x.id === sid); const s = st && R.find((x) => x.name === st.name); return s ? s.num : null; }).filter((x) => x != null);
    return { id: 't' + i, name: nm || full, members: mem };
  });
  const idx = new Map(names.map((n, i) => [n, i]));
  const matches = [], res = {}, live = {};
  (L.matches || []).forEach((m) => {
    const a = idx.get(m.home), b = idx.get(m.away); if (a == null || b == null) return;
    const k = 'm' + matches.length; matches.push({ a, b, r: Math.max(0, (Number(m.round) || 1) - 1) });
    const sa = m.homeScore, sb = m.awayScore;
    if ((m.status === 'approved' || m.status === 'submitted') && sa != null && sb != null) res[k] = { sa: Number(sa), sb: Number(sb), w: Number(sa) > Number(sb) ? 'a' : Number(sb) > Number(sa) ? 'b' : 'd' };
  });
  const out = {}; (L.absent || []).forEach((n) => { const i = idx.get(typeof n === 'string' ? n : n && n.name); if (i != null) out[i] = true; });
  const pt = L.points || {};
  const c = { id: uid(), name: String(L.name || '가져온 대회').slice(0, 30), icon: sportIcon(L.name), format: 'league', unit: L.scope === 'team' ? 'team' : L.scope === 'class' ? 'class' : 'individual',
    created: Number(L.createdAt) || Date.now(), legs: L.roundRobinType === 'double' ? 2 : 1, pts: { w: pt.win ?? 3, d: pt.draw ?? 1, l: pt.loss ?? 0 }, draw: true, tie: 'diff', third: false,
    scoring: L.recordScores === false ? 'wdl' : 'score', target: null, sets: 3, courts: Math.max(1, Number(L.courtCount) || 1), entrants, matches, res, out, big: {}, live, manualOrder: true };
  return { c, miss };
}
async function importPe(file, onAdd) {
  let j; try { j = JSON.parse(await file.text()); } catch (e) { return uiAlert('파일을 읽지 못했어요. 체육 워크스페이스에서 내보낸 JSON 파일인지 확인해 주세요.'); }
  const T = (j && j.tournaments) || {}, studs = (j.roster && j.roster.students) || [];
  const leagues = (T.leagues || []).map((L) => ({ ...L, _students: studs }));
  const others = Object.entries(T).filter(([k, v]) => k !== 'leagues' && Array.isArray(v) && v.length).reduce((n, [, v]) => n + v.length, 0);
  if (!leagues.length) return uiAlert(others ? '이 파일의 대회는 토너먼트라서 아직 가져올 수 없어요. 파일을 보내 주시면 맞춰 드릴게요.' : '파일에 대회 기록이 없어요.');
  for (const L of leagues) {
    const { c, miss } = fromPe(L), done = Object.keys(c.res).length;
    const ok = await uiConfirm(`대회 가져오기\n"${c.name}" (리그 · 참가 ${c.entrants.length}${c.unit === 'individual' ? '명' : '팀'})\n경기 ${c.matches.length}개 중 끝난 경기 ${done}개를 그대로 가져와요. 남은 경기는 같은 순서로 이어서 할 수 있어요.`
      + (miss.length ? `\n\n명렬표에서 찾지 못한 이름 ${miss.length}명: ${miss.slice(0, 8).join(', ')}${miss.length > 8 ? ' …' : ''}\n(이름은 그대로 가져오지만 학생과 연결되지는 않아요)` : ''), { ok: '가져오기' });
    if (ok) await onAdd(c);
  }
  if (others) toast('토너먼트 대회는 아직 가져오지 않았어요', true);
}
let saveT = null, saveIdxT = null;
function save(c) {
  C.cache[c.id] = c; C.unsaved = c;
  clearTimeout(saveT);
  saveT = setTimeout(flushContest, 1500);
  const it = C.index.list.find((x) => x.id === c.id);
  if (it) { const p = progress(c); Object.assign(it, { name: c.name, icon: c.icon || '', format: c.format, unit: c.unit, done: p.done, total: p.total, archived: !!c.archived }); saveIndex(); }
}
/* 아직 저장 안 된 대회 기록을 바로 저장 (다른 화면으로 가거나 창을 닫기 전에도 불림) */
async function flushContest() {
  clearTimeout(saveT); saveT = null;
  const c = C.unsaved; if (!c) return;
  C.unsaved = null;
  try { await APP.kvSet(keyOf(c.id), pack(c)); }
  catch (e) {
    C.unsaved = C.unsaved || c; toast(e.message === 'TOOBIG' ? '대회 기록이 너무 커서 저장하지 못했어요.' : '대회 기록을 저장하지 못했어요. 잠시 뒤 다시 시도해요. (' + errMsg(e) + ')', true);
    if (e.message !== 'TOOBIG') { clearTimeout(saveT); saveT = setTimeout(flushContest, 10000); }   // 구글 요청 한도 등 일시적인 오류면 10초 뒤 자동으로 다시 저장
  }
}
window.addEventListener('pagehide', () => { flushContest(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushContest(); });
/* 목록(contest:index)을 쓰기 전에 서버의 최신 목록과 합침: 다른 창에서 지운 대회를 되살리거나, 다른 창에서 만든 대회를 지우지 않게 */
async function putIndex() {
  let srv = null;
  if (Date.now() - (C.idxAt || 0) > 20000) { try { srv = (await APP.kvGet(['contest:index']))['contest:index']; } catch (e) { /* 못 읽으면 내 목록 그대로 */ } }   // 방금 쓴 뒤 20초 안이면 서버 목록을 다시 읽지 않음
  C.idxAt = Date.now();
  if (srv && Array.isArray(srv.list)) {
    const sIds = new Set(srv.list.map((x) => x.id)), seen = C.seen || new Set();
    const keep = C.index.list.filter((x) => sIds.has(x.id) || !seen.has(x.id)), kIds = new Set(keep.map((x) => x.id));
    srv.list.forEach((x) => { if (!kIds.has(x.id) && !C.deleted.has(x.id)) keep.push(x); });
    C.index.list = keep.filter((x) => !C.deleted.has(x.id));
  }
  C.seen = new Set(C.index.list.map((x) => x.id));
  await APP.kvSet('contest:index', C.index);
}
/* 기록이 없어 목록에만 남은 대회 지우기 */
async function dropEntry(id) {
  C.deleted.add(id); C.index.list = C.index.list.filter((q) => q.id !== id); delete C.cache[id]; C.missing.delete(id); C.cur = null;
  try { await APP.kvDel(keyOf(id)).catch(() => {}); await putIndex(); toast('목록에서 지웠어요'); } catch (e) { toast(errMsg(e), true); }
}
async function saveNow(c) {
  clearTimeout(saveT); clearTimeout(saveIdxT); C.cache[c.id] = c;
  const it = C.index.list.find((x) => x.id === c.id);
  if (it) { const p = progress(c); Object.assign(it, { name: c.name, icon: c.icon || '', format: c.format, unit: c.unit, done: p.done, total: p.total, archived: !!c.archived }); }
  if (C.unsaved === c) C.unsaved = null;
  try { await APP.kvSet(keyOf(c.id), pack(c)); await putIndex(); } catch (e) { toast(errMsg(e), true); }
}
function saveIndex() { clearTimeout(saveIdxT); saveIdxT = setTimeout(flushIndex, 8000); }   // 목록의 진행률은 자주 안 써도 되니 8초에 한 번만
function flushIndex() { clearTimeout(saveIdxT); saveIdxT = null; return putIndex().catch((e) => toast(errMsg(e), true)); }
window.addEventListener('pagehide', () => { if (saveIdxT) flushIndex(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveIdxT) flushIndex(); });
async function loadIndex() {
  const kv = await APP.kvGet(['contest:index']);
  C.index = kv['contest:index'] && Array.isArray(kv['contest:index'].list) ? kv['contest:index'] : { list: [], cur: null };
  C.index.list.forEach((x) => { if (x.kind) { x.format = x.kind === 'cup' ? 'tournament' : 'league'; delete x.kind; } if (x.unit === 'solo') x.unit = 'individual'; });
  C.cur = C.index.cur; C.missing = new Set(); C.seen = new Set(C.index.list.map((x) => x.id));
  // 목록 위쪽의 진행률은 목록에 적어 둔 숫자가 아니라 실제 저장된 기록으로 계산 (둘이 어긋나던 문제)
  const ids = C.index.list.map((x) => x.id);
  if (!ids.length) return;
  let vals = null; try { vals = await APP.kvGet(ids.map(keyOf)); } catch (e) { return; }   // 못 읽으면 맞춰 보지 않고 그대로 둠
  for (const x of C.index.list) {
    const o = vals[keyOf(x.id)];
    if (!o) { C.missing.add(x.id); continue; }
    try { const c = o.v === 2 ? unpack(o) : migrate(o); if (!C.cache[x.id]) C.cache[x.id] = c; const p = progress(c); x.done = p.done; x.total = p.total; } catch (e) { /* 읽을 수 없으면 그대로 */ }
  }
  // 기록이 사라지고 목록에만 남은 '반대항농구'는 목록에서도 지움 (다른 대회는 건드리지 않음)
  const gone = C.index.list.filter((x) => C.missing.has(x.id) && String(x.name).trim() === '반대항농구');
  if (gone.length) { for (const x of gone) await dropEntry(x.id); C.cur = null; }
}
async function getContest(id) {
  if (C.cache[id]) return C.cache[id];
  const kv = await APP.kvGet([keyOf(id)]); const o = kv[keyOf(id)];
  if (!o) return null;
  const c = o.v === 2 ? unpack(o) : migrate(o);
  C.cache[id] = c; return c;
}

/* ---------- 작은 부품 ---------- */
const seg = (cur, opts, on) => h('div', { class: 'cz-seg' }, opts.map(([v, n, dis]) => h('button', { type: 'button', class: cur === v ? 'on' : '', disabled: !!dis, onclick: () => on(v) }, n)));
const setRow = (label, sub, ctl) => h('div', { class: 'cz-setrow' }, h('span', null, h('b', null, label), sub ? h('small', null, sub) : null), ctl);
const stepper = (val, min, max, on, cls) => h('div', { class: 'cz-stepper ' + (cls || '') },
  h('button', { type: 'button', onclick: () => on(Math.max(min, val - 1)) }, '−'),
  h('input', { type: 'number', inputmode: 'numeric', value: val, min, max, onchange: (e) => on(Math.max(min, Math.min(max, Number(e.target.value) | 0))) }),
  h('button', { type: 'button', onclick: () => on(Math.min(max, val + 1)) }, '+'));
/* 종목 이름 → 어울리는 아이콘 (설정에서 바꿀 수 있어요) */
const SPORTS = [[/축구|풋살|킥볼|발야구/, '⚽'], [/농구/, '🏀'], [/피구/, '@dodge'], [/배구|티볼 ?배구/, '🏐'], [/야구|티볼|소프트볼/, '⚾'], [/배드민턴|셔틀/, '🏸'], [/탁구/, '🏓'],
  [/테니스|정구/, '🎾'], [/줄넘기|줄다리기/, '🪢'], [/이어달리기|계주|달리기|육상|마라톤|릴레이/, '🏃'], [/수영/, '🏊'], [/볼링/, '🎳'], [/골프|그라운드 ?골프/, '⛳'],
  [/핸드볼/, '🤾'], [/플라잉 ?디스크|원반|프리스비/, '🥏'], [/컬링/, '🥌'], [/씨름|레슬링/, '🤼'], [/태권도|유도|검도|무술/, '🥋'], [/하키|플로어볼/, '🏑'],
  [/럭비|풋볼|플래그/, '🏉'], [/자전거|사이클/, '🚴'], [/스키|썰매/, '⛷️'], [/스케이트|빙상/, '⛸️'], [/양궁|활쏘기|과녁/, '🎯'], [/다트/, '🎯'], [/체스|바둑|장기|오목/, '♟️'],
  [/보드게임|윷|주사위|카드/, '🎲'], [/퀴즈|골든벨|도전/, '❓'], [/노래|합창|음악/, '🎵'], [/그림|미술/, '🎨'], [/줄|공기|딱지|제기/, '🪀'], [/게임|e스포츠|이스포츠/, '🎮']];
const sportIcon = (name) => { const t = String(name || ''); for (const [re, ic] of SPORTS) if (re.test(t)) return ic; return '🏆'; };
const icOf = (x) => { const ic = (x && x.icon) || sportIcon(x && x.name); return ic === '🏐' && /피구/.test((x && x.name) || '') ? '@dodge' : ic; };   // 예전에 만든 피구 대회(🏐)도 피구공으로
/* 그림 파일이 있는 아이콘은 <img>, 아니면 글자(이모지) */
const IC_IMG = { '@dodge': ['assets/img/dodgeball.png', '피구공'], '🏐': ['assets/img/volleyball.png', '배구공'] };
const icEl = (ic) => (IC_IMG[ic] ? h('img', { class: 'cz-icsvg', src: IC_IMG[ic][0], alt: IC_IMG[ic][1], draggable: 'false' }) : document.createTextNode(ic || ''));
const icName = (ic) => (IC_IMG[ic] ? IC_IMG[ic][1] : ic);
const ICON_PICKS = ['⚽', '🏀', '🏐', '@dodge', '⚾', '🏸', '🏓', '🎾', '🏃', '🪢', '🥏', '🏉', '🏑', '🎳', '⛳', '🥌', '🤼', '🥋', '♟️', '🎲', '❓', '🎯', '🏊', '🚴', '🏆'];
const RUN_KIND = (ic) => /🏃|🏊|🚴|🤾|🤼|⛷️|⛸️/.test(ic) ? 'hop' : /🏆|❓|🎵|🎨|🎮|♟️|🎯/.test(ic) ? 'sway' : 'roll';
const bar = (pct, ic) => h('span', { class: 'cz-bar' + (ic ? ' has-run' : '') }, h('i', { style: `width:${pct}%` }),
  ic ? h('span', { class: 'cz-run ' + RUN_KIND(ic), style: `left:${pct}%` }, h('em', null, icEl(ic))) : null);
/* ---------- 종목 규칙: 이름이나 고른 아이콘으로 종목을 찾아 다음 단계 설정을 그 종목에 맞춤 (모두 바꿀 수 있음) ----------
   kind: team(팀전) · racket(라켓) · bowling(볼링) · solo(개인전) / size: 한 팀(경기) 기준 인원 */
const PRESETS = [
  { key: 'kickball', name: '발야구', re: /발야구|킥볼/, ic: null, kind: 'team', size: 9, scoring: 'score' },
  { key: 'soccer', name: '축구', re: /축구|풋살/, ic: '⚽', kind: 'team', size: 11, scoring: 'score', draw: true },
  { key: 'basket', name: '농구', re: /농구/, ic: '🏀', kind: 'team', size: 5, scoring: 'score' },
  { key: 'dodge', name: '피구', re: /피구/, ic: '@dodge', kind: 'team', size: 12, scoring: 'wdl' },
  { key: 'volley', name: '배구', re: /배구/, ic: '🏐', kind: 'team', size: 6, scoring: 'sets', sets: 3 },
  { key: 'baseball', name: '야구', re: /야구|티볼|소프트볼/, ic: '⚾', kind: 'team', size: 9, scoring: 'score' },
  { key: 'handball', name: '핸드볼', re: /핸드볼/, ic: '🤾', kind: 'team', size: 7, scoring: 'score' },
  { key: 'disc', name: '플라잉디스크', re: /플라잉 ?디스크|얼티미트|프리스비|원반/, ic: '🥏', kind: 'team', size: 7, scoring: 'score' },
  { key: 'rugby', name: '럭비', re: /럭비|플래그 ?풋볼|태그 ?럭비/, ic: '🏉', kind: 'team', size: 7, scoring: 'score' },
  { key: 'hockey', name: '하키', re: /하키|플로어볼/, ic: '🏑', kind: 'team', size: 6, scoring: 'score', draw: true },
  { key: 'curling', name: '컬링', re: /컬링/, ic: '🥌', kind: 'team', size: 4, scoring: 'score' },
  { key: 'tug', name: '줄다리기', re: /줄다리기/, ic: null, kind: 'team', size: 10, scoring: 'sets', sets: 3 },
  { key: 'badminton', name: '배드민턴', re: /배드민턴|셔틀/, ic: '🏸', kind: 'racket', size: 2, scoring: 'sets', sets: 3, target: 21 },
  { key: 'pingpong', name: '탁구', re: /탁구/, ic: '🏓', kind: 'racket', size: 1, scoring: 'score', target: 11 },
  { key: 'tennis', name: '테니스', re: /테니스|정구/, ic: '🎾', kind: 'racket', size: 2, scoring: 'sets', sets: 3 },
  { key: 'bowling', name: '볼링', re: /볼링/, ic: '🎳', kind: 'bowling', size: 1, scoring: 'bowling' },
  { key: 'ssireum', name: '씨름', re: /씨름|팔씨름|레슬링/, ic: '🤼', kind: 'solo', scoring: 'wdl' },
  { key: 'martial', name: '무술', re: /태권도|유도|검도|무술|택견/, ic: '🥋', kind: 'solo', scoring: 'wdl' },
  { key: 'board', name: '보드게임', re: /보드 ?게임|체스|바둑|장기|오목|윷/, ic: '♟️', kind: 'solo', scoring: 'wdl' },
  { key: 'dice', name: '주사위', re: /주사위/, ic: '🎲', kind: 'solo', scoring: 'score' },
  { key: 'darts', name: '다트', re: /다트/, ic: '🎯', kind: 'solo', scoring: 'score' }];
const KIND_N = { team: '팀전', racket: '라켓 종목', bowling: '볼링', solo: '개인전' };
/* 이름에서 먼저 찾고, 없으면 직접 고른 아이콘으로 (이름으로 자동으로 정해진 아이콘은 쓰지 않음) */
const presetFor = (name, icon) => { const t = String(name || ''); return PRESETS.find((P) => P.re.test(t)) || (icon ? PRESETS.find((P) => P.ic && P.ic === icon) : null) || null; };
const presetByKey = (k) => PRESETS.find((P) => P.key === k) || null;
const presetIc = (P) => P.ic || sportIcon(P.name);
function presetDesc(P) {
  const sc = P.scoring === 'wdl' ? '승패만 기록' : P.scoring === 'sets' ? `${P.sets}세트` + (P.target ? `·${P.target}점` : '') : P.scoring === 'bowling' ? '볼링 점수판(10프레임)' : P.target ? `${P.target}점 선취` : '득점·실점';
  const who = P.kind === 'team' ? `한 팀 ${P.size}명 기준` : P.kind === 'racket' ? (P.size === 2 ? '복식(2명) 기준' : '단식 기준') : P.kind === 'bowling' ? '개인·팀 모두' : '한 명씩 겨뤄요';
  return [KIND_N[P.kind], who, sc, P.draw ? '무승부 있음' : ''].filter(Boolean).join(' · ');
}
/* 그 종목에 맞게 채우기: sport, scoring, sets, draw, unit, teamSize, 청백전 규칙 */
function applyPreset(d, P) {
  d.sport = P.key; d.scoring = P.scoring; if (P.sets) d.sets = P.sets;
  d.useTarget = !!P.target && P.scoring === 'score'; if (P.target) d.target = P.target;
  d.draw = !!P.draw; d.tie = P.scoring === 'wdl' ? 'h2h' : 'diff';
  d.teamSize = P.size || null;
  if (d.format === 'bw') {
    if (d.unit !== 'class' && d.unit !== 'team') d.unit = 'individual';
    if (P.kind === 'team') d.bw = { size: P.size, every: 0, target: 0 };   // 팀전: 교체 없이, 경기 끝내기로 종료
    else if (P.kind === 'racket') d.bw = { size: P.size, every: 5, target: P.target || 21 };
  } else if (d.unit !== 'class') d.unit = P.kind === 'team' || (P.kind === 'racket' && P.size > 1) ? 'team' : 'individual';
}
const showPreset = (P) => (P ? h('div', { class: 'cz-preset' }, h('span', { class: 'cz-preset-ic' }, icEl(presetIc(P))), h('span', null, h('b', null, `${P.name} 규칙으로 맞춰요`), h('small', null, presetDesc(P) + ' · 다음 단계에서 모두 바꿀 수 있어요')))
  : h('div', { class: 'cz-preset none' }, h('span', null, h('small', null, '이름에 종목(축구·피구·배드민턴·볼링 등)을 넣거나 종목 아이콘을 고르면 경기 규칙이 그 종목에 맞춰져요.'))));
const presetBanner = (d) => { const P = presetByKey(d.sport); return P ? h('div', { class: 'cz-preset' }, h('span', { class: 'cz-preset-ic' }, icEl(presetIc(P))), h('span', null, h('b', null, `${P.name} 규칙으로 맞췄어요`), h('small', null, presetDesc(P) + ' · 아래에서 바꿀 수 있어요'))) : null; };
/* 아이콘 고르기 칸 (d.icon: 비우면 이름으로 자동). onPick: 아이콘이 바뀌면 알려 줌 (종목 규칙 미리보기 등) */
function iconField(d, onPick) {
  const box = h('div', { class: 'field cz-icf' });
  const curOf = () => icOf({ icon: d.icon, name: d.name });
  const tell = () => { if (onPick) onPick(curOf()); };
  const rd = () => {
    const auto = icOf({ name: d.name }), cur = curOf();
    box.replaceChildren(h('label', null, '진행 바 아이콘'),
      h('div', { class: 'cz-icrow' },
        h('span', { class: 'cz-icnow' }, icEl(cur)),
        h('input', { value: IC_IMG[d.icon] ? '' : d.icon || '', placeholder: `자동: ${icName(auto)}`, maxlength: 4, style: 'width:110px', oninput: (e) => { d.icon = e.target.value.trim(); box.querySelector('.cz-icnow').replaceChildren(icEl(curOf())); box.querySelectorAll('.cz-icb').forEach((b) => b.classList.toggle('on', b.dataset.ic === curOf())); tell(); } }),
        h('button', { type: 'button', class: 'sm', 'data-noic': '1', onclick: () => { d.icon = ''; rd(); tell(); } }, '자동으로')),
      h('div', { class: 'cz-icpick' }, ICON_PICKS.map((ic) => h('button', { type: 'button', class: 'cz-icb' + (cur === ic ? ' on' : ''), 'data-noic': '1', 'data-ic': ic, title: icName(ic), onclick: () => { d.icon = ic; rd(); tell(); } }, icEl(ic)))),
      h('div', { class: 'muted', style: 'font-size:12px' }, '대회 이름에 맞춰 자동으로 골라요. 종목 아이콘을 고르면 다음 단계의 경기 규칙도 그 종목에 맞춰져요. 목록에 없으면 이모지를 직접 넣어 주세요.'));
  };
  rd(); box.refresh = rd;
  return box;
}
function dialog(title, body, foot, cls) {
  const ov = h('div', { class: 'overlay' });
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  ov.append(h('div', { class: 'modal cz-dlg ' + (cls || '') }, h('h3', null, title), body, foot ? h('div', { class: 'cz-foot' }, foot) : null));
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esc); document.body.append(ov);
  return { ov, close };
}

/* ---------- 경기 규칙 (만들 때·고칠 때 같이) ---------- */
function rulesBody(d, rd, isL, lock) {
  const ptIn = (k, n) => h('label', { class: 'cz-pt' }, n, h('input', { type: 'number', min: 0, max: 9, value: d.pts[k], onchange: (e) => { d.pts[k] = Math.max(0, Math.min(9, Number(e.target.value) | 0)); } }));
  return [
    isL ? h('div', { class: 'cz-sec' }, h('b', { class: 'cz-sec-t' }, '리그'),
      setRow('경기 횟수', lock.legs ? '기록이 있어서 바꿀 수 없어요' : '서로 몇 번씩 만나는지', seg(d.legs, [[1, '한 번씩', lock.legs && d.legs !== 1], [2, '두 번씩', lock.legs && d.legs !== 2]], (v) => { d.legs = v; rd(); })),
      setRow('무승부', lock.noDraw ? '무승부 기록이 있어서 끌 수 없어요' : '', seg(d.draw ? 'y' : 'n', [['n', '없음', lock.noDraw], ['y', '있음']], (v) => { d.draw = v === 'y'; rd(); })),
      setRow('승점', '승 · 무 · 패', h('span', { class: 'cz-pts' }, ptIn('w', '승'), d.draw ? ptIn('d', '무') : null, ptIn('l', '패'))),
      setRow('승점이 같을 때', '', seg(d.scoring === 'wdl' ? 'h2h' : d.tie, d.scoring === 'wdl' ? [['h2h', '승자승 먼저']] : [['diff', '득실차 먼저'], ['h2h', '승자승 먼저']], (v) => { d.tie = v; rd(); })),
      d.unit !== 'class' ? setRow('남녀', lock.split ? '기록이 있어서 바꿀 수 없어요' : d.split ? '남자부·여자부가 따로 리그를 하고 순위도 따로 매겨요' : '모두 한 리그에서 겨뤄요',
        seg(d.split ? 'y' : 'n', [['n', '함께', lock.split && d.split], ['y', '남녀 따로', lock.split && !d.split]], (v) => { d.split = v === 'y'; splitCourtsOn(d); rd(); })) : null)
      : h('div', { class: 'cz-sec' }, h('b', { class: 'cz-sec-t' }, '토너먼트'),
        setRow('3·4위전', '', seg(d.third ? 'y' : 'n', [['n', '없음'], ['y', '진행']], (v) => { d.third = v === 'y'; rd(); })),
        d.unit !== 'class' ? setRow('남녀', lock.split ? '기록이 있어서 바꿀 수 없어요' : d.split ? '남자부·여자부 토너먼트를 따로 해요' : '모두 한 토너먼트에서 겨뤄요',
          seg(d.split ? 'y' : 'n', [['n', '함께', lock.split && d.split], ['y', '남녀 따로', lock.split && !d.split]], (v) => { d.split = v === 'y'; splitCourtsOn(d); rd(); })) : null,
        lock.edit ? null : setRow('대진 배치', '', seg(d.seed, [['random', '무작위'], ['order', '고른 순서']], (v) => { d.seed = v; rd(); }))),
    h('div', { class: 'cz-sec' }, h('b', { class: 'cz-sec-t' }, '기록'),
      setRow('기록 방식', lock.scoring ? '기록이 있어서 바꿀 수 없어요' : d.scoring === 'score' ? '양쪽 점수를 모두 적어요' : d.scoring === 'bowling' ? '참가자마다 10프레임 점수판에 적으면 점수가 저절로 계산돼요' : d.scoring === 'sets' ? '이긴 세트 수만 적어요 (예 2:1)' : '누가 이겼는지만 적어요',
        seg(d.scoring, SCORING.filter(([v]) => v !== 'bowling' || d.sport === 'bowling' || d.scoring === 'bowling').map(([v, n]) => [v, n, lock.scoring && v !== d.scoring]), (v) => { d.scoring = v; if (v === 'wdl') d.tie = 'h2h'; rd(); })),
      d.scoring === 'score' ? setRow('목표 점수', '먼저 이 점수에 닿으면 끝', h('span', { class: 'cz-inline' }, seg(d.useTarget ? 'y' : 'n', [['n', '없음'], ['y', '있음']], (v) => { d.useTarget = v === 'y'; rd(); }), d.useTarget ? stepper(d.target, 1, 99, (v) => { d.target = v; rd(); }) : null)) : null,
      d.scoring === 'sets' ? setRow('세트 수', `${Math.ceil(d.sets / 2)}세트를 먼저 따면 승리`, seg(d.sets, [[1, '단판'], [3, '3세트'], [5, '5세트']].map(([v, n]) => [v, n, lock.scoring && v !== d.sets]), (v) => { d.sets = v; rd(); })) : null),
    h('div', { class: 'cz-sec' }, h('b', { class: 'cz-sec-t' }, '경기장'),
      setRow('경기장 수', '경기를 경기장에 차례로 자동 배치해요', stepper(d.courts, 1, 8, (v) => { d.courts = v; if (d.mCourts && d.mCourts >= v) d.mCourts = Math.max(1, v - 1); rd(); })),
      d.split && d.courts >= 2 ? setRow('경기장 나누기', d.mCourts ? `남자부 ${d.mCourts}개 · 여자부 ${d.courts - d.mCourts}개 경기장` : '남녀 경기를 모든 경기장에 섞어 배치해요',
        h('span', { class: 'cz-inline' }, seg(d.mCourts ? 'y' : 'n', [['n', '같이 쓰기'], ['y', '남녀 나누기']], (v) => { d.mCourts = v === 'y' ? Math.max(1, Math.floor(d.courts / 2)) : null; rd(); }),
          d.mCourts ? h('span', { class: 'cz-inline' }, h('small', null, '남자부'), stepper(d.mCourts, 1, d.courts - 1, (v) => { d.mCourts = v; rd(); })) : null)) : null)];
}

/* 지난 대회 결과로 학생 실력 점수(0~1) 만들기 — 여러 대회를 고르면 평균 */
async function ratingsFrom(ids) {
  const sum = new Map(), cnt = new Map();
  const add = (num, v) => { sum.set(num, (sum.get(num) || 0) + v); cnt.set(num, (cnt.get(num) || 0) + 1); };
  for (const id of ids) {
    const c = await getContest(id).catch(() => null);
    if (c && c.format === 'bw') { const sc = bwScores(c); sc.forEach((v, i) => { const e = c.entrants[i]; if (e) [...new Set(e.members || [])].forEach((num) => add(num, v)); }); continue; }
    if (!c || !Object.keys(c.res || {}).length) continue;
    const score = new Map();
    if (c.format === 'league') {
      const rows = standings(c), n = rows.length;
      rows.forEach((r) => score.set(r.i, n > 1 ? 1 - (r.rank - 1) / (n - 1) : 0.5));
    } else {
      const wins = new Map(), RR = new Map();
      brackets(c).forEach((br) => {
        br.rounds.forEach((ms) => ms.forEach((m) => { [m.a, m.b].forEach((x) => { if (x != null) RR.set(x, br.rounds.length); }); if (!m.bye && m.w != null) wins.set(m.w, (wins.get(m.w) || 0) + 1); }));
        if (br.third && br.third.res) { const t = br.third.res.w === 'a' ? br.third.a : br.third.b; wins.set(t, (wins.get(t) || 0) + 0.5); }
      });
      c.entrants.forEach((_, i) => { const w = wins.get(i) || 0, R = RR.get(i) || 0; score.set(i, R ? Math.min(1, w / R) : 0.5); });
    }
    c.entrants.forEach((e, i) => { if (!score.has(i)) return; [...new Set(e.members || [])].forEach((num) => add(num, score.get(i))); });
  }
  const out = new Map(); sum.forEach((v, k) => out.set(k, v / cnt.get(k)));
  return out;
}
/* 팀 짜기: 팀 수 × 팀당 인원. 자리가 학생보다 많으면 몇 명은 두 팀에서 뛰고, 적으면 남는 학생은 미배정 */
function assignTeams(T, ids) {
  const byNum = (n) => roster().find((s) => s.num === n) || {};
  const N = T.teams.length, P = perOf(T, ids.length), slots = N * P;
  const rate = (n) => (T.ratings && T.ratings.has(n) ? T.ratings.get(n) : 0.5);
  const g = (n) => byNum(n).gender;
  const mem = T.teams.map(() => []);
  let order;
  if (T.method === 'random') order = shuffle(ids);
  else order = shuffle(ids).sort((a, b) => rate(b) - rate(a));
  // 성별 조건
  const groups = T.gmode === 'none' ? [order] : [order.filter((n) => g(n) === '남'), order.filter((n) => g(n) === '여'), order.filter((n) => !['남', '여'].includes(g(n)))];
  let left = [];
  if (ids.length > slots) {   // 자리가 모자라면 무작위로 몇 명은 미배정
    const keep = new Set(shuffle(ids).slice(0, slots));
    left = ids.filter((n) => !keep.has(n));
    groups.forEach((gr, k) => { groups[k] = gr.filter((n) => keep.has(n)); });
  }
  let teamsFor = () => Array.from({ length: N }, (_, i) => i), tmB = null;   // tmB: 남학생 팀 수 (남녀 따로일 때 앞의 tmB개 팀이 남학생 팀)
  if (T.gmode === 'sep' && groups[0].length && groups[1].length && N >= 2) {
    const tm = T.sepBoys != null ? Math.min(N - 1, T.sepBoys) : Math.min(N - 1, Math.max(1, Math.round(N * groups[0].length / (groups[0].length + groups[1].length))));
    tmB = tm;
    teamsFor = (k) => (k === 0 ? Array.from({ length: tm }, (_, i) => i) : k === 1 ? Array.from({ length: N - tm }, (_, i) => tm + i) : Array.from({ length: N }, (_, i) => i));
  }
  const snake = []; let si = 0;   // 상위·하위 섞기: 1→N, N→1 순서를 계속 이어감 (남녀를 나눠도 이어서)
  for (let r = 0; r < 200; r++) for (let i = 0; i < N; i++) snake.push(r % 2 ? N - 1 - i : i);
  groups.forEach((gr, k) => {
    const tset = teamsFor(k), capK = T.gmode === 'equal' ? Math.ceil(gr.length / tset.length) : Infinity, inK = (i) => mem[i].filter((x) => gr.includes(x)).length;
    gr.forEach((n) => {
      let open = tset.filter((i) => mem[i].length < P && (T.method !== 'similar' || inK(i) < capK));
      if (!open.length) open = tset.filter((i) => mem[i].length < P);
      if (!open.length) { const t = tset.slice().sort((a, b) => mem[a].length - mem[b].length)[0]; mem[t].push(n); return; }
      let t;
      if (T.method === 'similar') t = open.slice().sort((a, b) => mem[b].length - mem[a].length || a - b)[0];   // 한 팀씩 채움
      else if (T.method === 'mixed') { while (si < snake.length && !open.includes(snake[si])) si++; t = si < snake.length ? snake[si++] : open[0]; }
      else { const mn = Math.min(...open.map((i) => mem[i].length)); t = shuffle(open.filter((i) => mem[i].length === mn))[0]; }
      mem[t].push(n);
    });
  });
  // 자리가 남으면 두 번 뛰는 학생으로 채움 (한 팀에 같은 학생은 한 번만, 가장 적게 뛴 학생부터)
  const times = new Map(); mem.flat().forEach((n) => times.set(n, (times.get(n) || 0) + 1));
  const avgAll = ids.length ? ids.reduce((a, n) => a + rate(n), 0) / ids.length : 0.5;
  for (let i = 0; i < N; i++) {
    while (mem[i].length < P && !T.noDup) {
      const pick = shuffle(ids.filter((n) => !mem[i].includes(n) && !left.includes(n))).sort((a, b) => {
        const ta = times.get(a) || 0, tb = times.get(b) || 0; if (ta !== tb) return ta - tb;
        if (T.method === 'random') return 0;
        const cur = mem[i].reduce((s, n) => s + rate(n), 0), aim = T.method === 'similar' ? cur / Math.max(1, mem[i].length) : avgAll * (mem[i].length + 1) - cur;
        return Math.abs(rate(a) - aim) - Math.abs(rate(b) - aim);
      })[0];
      if (pick == null) break;
      mem[i].push(pick); times.set(pick, (times.get(pick) || 0) + 1);
    }
  }
  // 상위·하위 섞기: 팀 평균이 가장 높은 팀과 낮은 팀 사이에서 같은 성별끼리 바꿔 차이를 줄임
  if (T.method === 'mixed') {
    const avg = (i) => mem[i].reduce((a, n) => a + rate(n), 0) / Math.max(1, mem[i].length);
    // 남녀 따로면 남학생 팀끼리 · 여학생 팀끼리 따로 균형을 맞춤
    const TG = tmB != null ? [Array.from({ length: tmB }, (_, i) => i), Array.from({ length: N - tmB }, (_, i) => tmB + i)] : [mem.map((_, i) => i)];
    TG.forEach((tg) => {
      for (let it = 0; it < 300; it++) {
        const idx = tg.slice().sort((a, b) => avg(b) - avg(a)), A = idx[0], B = idx[idx.length - 1];
        if (A === B) break;
        const gap = avg(A) - avg(B); if (gap < 0.02) break;
        let best = null;
        mem[A].forEach((x, ia) => mem[B].forEach((y, ib) => {
          if (T.gmode !== 'none' && g(x) !== g(y)) return;
          if (mem[B].includes(x) || mem[A].includes(y)) return;
          const d = rate(x) - rate(y); if (d <= 0) return;
          const nA = avg(A) - d / mem[A].length, nB = avg(B) + d / mem[B].length, ng = Math.abs(nA - nB);
          if (ng < gap - 1e-6 && (!best || ng < best.ng)) best = { ia, ib, ng };
        }));
        if (!best) break;
        const t = mem[A][best.ia]; mem[A][best.ia] = mem[B][best.ib]; mem[B][best.ib] = t;
      }
    });
  }
  T.teams.forEach((t, i) => { t.members = mem[i].sort((a, b) => a - b); });
  T.pool = left.sort((a, b) => a - b);
}
const perOf = (T, n) => Math.max(1, T.per || Math.ceil(n / Math.max(1, T.teams.length)));

/* ---------- 팀 나누기 (만들기·팀 수정에서 같이) ---------- */
function teamBoard(T, rd, lockCount) {
  const all = roster(), byNum = (n) => all.find((s) => s.num === n);
  T.method = T.method || 'random'; T.src = T.src || new Set();
  const inTeam = new Set(T.teams.flatMap((t) => t.members));
  T.pool = [...new Set(T.pool)].filter((n) => !inTeam.has(n) && byNum(n));
  const people = [...new Set([...T.teams.flatMap((t) => t.members), ...T.pool])].filter((n) => byNum(n));
  const N = T.teams.length, P = perOf(T, people.length), slots = N * P;
  // 팀 수를 줄이면 빠지는 팀의 학생은 미배정으로 돌아감 (학생이 사라지지 않게)
  const setCount = (k) => {
    if (k > T.teams.length) T.teams = [...T.teams, ...Array.from({ length: k - T.teams.length }, (_, i) => ({ id: uid(), name: `${T.teams.length + i + 1}팀`, members: [] }))];
    else { const gone = T.teams.slice(k); T.teams = T.teams.slice(0, k); const still = new Set(T.teams.flatMap((t) => t.members)); gone.forEach((t) => t.members.forEach((n) => { if (!still.has(n) && !T.pool.includes(n)) T.pool.push(n); })); }
    rd();
  };
  // from: 'pool' 또는 팀 id. 중복 넣기를 켜면 팀→팀이 복사
  const moveTo = (to, n, from) => {
    const src = from || T.pickFrom;
    const tgt = T.teams.find((x) => x.id === to);
    if (tgt && tgt.members.includes(n)) { T.pick = null; return rd(); }
    if (!(T.dup && src !== 'pool' && to !== 'pool')) {
      if (src === 'pool') T.pool = T.pool.filter((x) => x !== n);
      else { const s = T.teams.find((x) => x.id === src); if (s) { const i = s.members.indexOf(n); if (i >= 0) s.members.splice(i, 1); } }
    }
    if (to === 'pool') { if (!T.teams.some((t) => t.members.includes(n)) && !T.pool.includes(n)) T.pool.push(n); }
    else if (tgt) tgt.members.push(n);
    T.pick = null; T.pickFrom = null; rd();
  };
  const runAssign = () => {
    if (T.method !== 'random' && !T.src.size && !T.rated) return toast('실력으로 짜려면 지난 대회를 하나 이상 고르거나, 학생마다 ★를 정해 주세요', true);
    assignTeams(T, people); rd();
  };
  const gc = (ids) => { const gg = (k) => ids.filter((n) => (byNum(n) || {}).gender === k).length; return h('span', { class: 'cz-gc' }, h('b', { class: 'm' }, '남 ' + gg('남')), h('b', { class: 'f' }, '여 ' + gg('여'))); };
  const times = new Map(); T.teams.forEach((t) => t.members.forEach((n) => times.set(n, (times.get(n) || 0) + 1)));
  const chip = (n, from) => { const s = byNum(n); if (!s) return null;
    const r = T.ratings && T.ratings.has(n) ? T.ratings.get(n) : null;
    const el = h('span', { class: 'cz-chip ' + gcls(s.gender) + (T.pick === n && T.pickFrom === from ? ' pick' : '') + ((times.get(n) || 0) > 1 ? ' twice' : ''), draggable: 'true', title: (times.get(n) || 0) > 1 ? '두 팀에서 뛰어요' : '',
      onclick: (e) => { e.stopPropagation(); if (T.pick === n && T.pickFrom === from) { T.pick = null; T.pickFrom = null; } else { T.pick = n; T.pickFrom = from; } rd(); } },
      h('small', null, s.num), s.name, r != null && T.method !== 'random' ? h('i', { class: 'cz-rate' }, '★'.repeat(Math.max(1, Math.round(r * 4) + 1))) : null);
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', n + '|' + from); });
    return el; };
  const drop = (el, to) => {
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drop'); const [n, from] = e.dataTransfer.getData('text/plain').split('|'); if (Number(n)) moveTo(to, Number(n), from); });
    el.addEventListener('click', () => { if (T.pick != null) moveTo(to, T.pick); });
    return el; };
  // 지난 대회 목록 (결과가 있는 것)
  const past = (C.index ? C.index.list : []).filter((x) => x.done > 0 && x.unit !== 'class');
  const pickSrc = async (id) => { T.src.has(id) ? T.src.delete(id) : T.src.add(id); T.ratings = T.src.size ? await ratingsFrom([...T.src]) : null; if (T.manual && T.manual.size) { T.ratings = T.ratings || new Map(); T.manual.forEach((v, k) => T.ratings.set(k, v)); } if (T.ratings && T.ratings.size) T.rated = true; rd(); };
  const dupN = T.noDup ? 0 : Math.max(0, slots - people.length), leftN = Math.max(0, people.length - slots);
  return h('div', null,
    // 팀 수 ↔ 팀당 인원 연동: 한쪽을 바꾸면 다른 쪽이 학생 수에 맞춰 따라 바뀜. "수동"을 켜면 따로따로
    h('div', { class: 'cz-sizes' },
      lockCount ? h('span', { class: 'muted' }, T.fixedMsg || `팀 ${N}개 (대진이 정해져서 바꿀 수 없어요)`)
        : setRow('팀 수', '', stepper(N, 2, 32, (k) => { if (!T.manual) T.per = null; else T.per = P; setCount(k); })),
      setRow('팀당 인원', '', stepper(P, 1, 40, (v) => {
        T.per = v;
        if (!T.manual && !lockCount && people.length) { const k = Math.max(2, Math.min(32, Math.ceil(people.length / v))); if (k !== T.teams.length) return setCount(k); }
        rd();
      })),
      h('button', { class: 'sm cz-manual' + (T.manual ? ' on' : ''), type: 'button', title: T.manual ? '연동이 풀려 있어요. 누르면 다시 연동돼요' : '누르면 팀 수와 팀당 인원을 따로따로 정해요', onclick: () => { T.manual = !T.manual; if (T.manual) T.per = P; else T.per = null; rd(); } }, T.manual ? '수동 (연동 풀림)' : '수동')),
    h('div', { class: 'cz-calc' + (dupN ? ' warn' : '') }, `학생 ${people.length}명 · ${N}팀 × ${P}명 = ${slots}자리`,
      dupN ? ` → ${dupN}명은 두 팀에서 뛰어요 (팀 짜기를 누르면 자동으로 정해요)` : leftN ? ` → ${leftN}명은 자리가 없어 미배정으로 남아요` : ' → 딱 맞아요'),
    h('div', { class: 'cz-auto' },
      h('span', { class: 'muted' }, '짜는 방식'), seg(T.method, [['random', '랜덤'], ['similar', '실력 비슷한 끼리'], ['mixed', '상위·하위 섞어서']], async (v) => { T.method = v; rd(); }),
      T.noGender ? null : h('span', { class: 'muted' }, '성별'), T.noGender ? null : seg(T.gmode, [['equal', '남녀 동비율'], ['sep', '남녀 따로'], ['none', '성별 무시']], (v) => { T.gmode = v; rd(); }),
      h('button', { class: 'sm primary', type: 'button', onclick: runAssign, title: '누를 때마다 다시 짜요' }, '🎲 팀 짜기'),
      h('button', { class: 'sm', type: 'button', onclick: () => { T.pool = people.slice(); T.teams.forEach((t) => { t.members = []; }); rd(); } }, '모두 빼기')),
    T.method !== 'random' ? h('div', { class: 'cz-src' }, h('b', null, '실력 기준으로 쓸 지난 대회'),
      past.length ? h('div', { class: 'cz-chips' }, past.map((x) => h('button', { type: 'button', class: 'cz-srcchip' + (T.src.has(x.id) ? ' on' : ''), onclick: () => pickSrc(x.id) }, `${x.name} (${FMT[x.format] || '대회'} · ${x.format === 'bw' ? x.done + '점' : x.done + '경기'})`)))
        : h('span', { class: 'muted' }, '결과가 있는 지난 대회가 없어요. 먼저 대회를 치르고 기록해 주세요.'),
      h('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, T.method === 'similar' ? '순위가 비슷한 학생끼리 같은 팀이 돼요. (★가 많을수록 지난 대회 성적이 좋아요)' : '팀마다 상위·중위·하위 학생이 고르게 섞여 팀 실력이 비슷해져요. (★가 많을수록 지난 대회 성적이 좋아요)')) : null,
    h('div', { class: 'cz-auto' }, h('label', { class: 'row', style: 'gap:6px;font-size:13px;cursor:pointer' }, h('input', { type: 'checkbox', checked: !!T.dup, onchange: (e) => { T.dup = e.target.checked; } }), '중복 넣기: 팀에 있는 학생을 다른 팀으로 옮기면 복사돼요 (두 팀에서 뛰기)'),
      h('span', { class: 'muted', style: 'font-size:12px' }, '이름을 누른 뒤 팀 칸을 누르거나 끌어서 놓으면 옮겨져요. (지정 배정)')),
    drop(h('div', { class: 'cz-pool' }, h('div', { class: 'cz-pool-h' }, h('b', null, '미배정'), h('span', { class: 'muted' }, `${T.pool.length}명`), gc(T.pool)),
      T.pool.length ? h('div', { class: 'cz-chips' }, T.pool.map((n) => chip(n, 'pool'))) : h('span', { class: 'muted', style: 'font-size:13px' }, '모두 팀에 들어갔어요')), 'pool'),
    h('div', { class: 'cz-teams' }, T.teams.map((t, i) => drop(h('div', { class: 'cz-team' + (T.pick != null ? ' target' : '') + (!T.noDup && t.members.length !== P ? ' off' : '') },
      h('div', { class: 'cz-team-h' }, h('input', { value: t.name, maxlength: 12, 'aria-label': `${i + 1}번째 팀 이름`, onclick: (e) => e.stopPropagation(), oninput: (e) => { t.name = e.target.value; } }), h('span', { class: 'cz-tcnt' + (!T.noDup && t.members.length !== P ? ' bad' : '') }, T.noDup ? `${t.members.length}명` : `${t.members.length}/${P}`), gc(t.members),
        T.ratings && T.method !== 'random' && t.members.length ? h('span', { class: 'cz-tavg' }, '평균 ★' + (t.members.reduce((a, n) => a + (T.ratings.has(n) ? T.ratings.get(n) : 0.5), 0) / t.members.length * 4 + 1).toFixed(1)) : null),
      t.members.length ? h('div', { class: 'cz-chips' }, t.members.map((n) => chip(n, t.id))) : h('em', { class: 'muted' }, '여기에 학생을 넣어요')), t.id))));
}

/* =====================================================
   청백전: 두 팀(청·백)이 복식으로 겨뤄요.
   · 두 팀 점수를 합해 N점(기본 5점)이 될 때마다 코트의 '먼저 들어온' 선수가 나가고,
     코트에 있던 다음 선수가 그 자리로, 대기 선수가 새로 들어와요. (양 팀 모두)
   · 한 팀이 종료 점수에 먼저 닿으면 경기가 끝나요.
   · 팀장이 팀 안의 출전 순서를 정해요.
   ===================================================== */
const FMT = { league: '리그', tournament: '토너먼트', bw: '청백전' };
/* 학급 기초설정 → 데이터 관리 → 백업: 대회마다 시트 하나 (경기 순서 · 일정 · 결과) */
APP.contestBackup = async () => {
  await flushContest().catch(() => {}); if (saveIdxT) await flushIndex();
  const idx = (await APP.kvGet(['contest:index']))['contest:index'], list = idx && Array.isArray(idx.list) ? idx.list : [];
  if (!list.length) return [];
  const vals = await APP.kvGet(list.map((x) => keyOf(x.id))), UN = { class: '반대항', team: '팀', individual: '개인' }, out = [];
  const sum = [['대회', '형식', '참가 단위', '참가', '경기 진행', '만든 날짜']];
  for (const x of list) {
    const o = vals[keyOf(x.id)]; if (!o) continue;
    let c; try { c = o.v === 2 ? unpack(o) : migrate(o); } catch (e) { continue; }
    const nm = (i) => (i != null && c.entrants && c.entrants[i] ? c.entrants[i].name : '미정'), p = progress(c);
    sum.push([c.name || '', FMT[c.format] || '', UN[c.unit] || '', (c.entrants || []).map((e) => e.name).join(', '), c.format === 'bw' ? '' : `${p.done} / ${p.total}`, c.created ? new Date(c.created).toLocaleDateString('ko-KR') : '']);
    if (c.format === 'bw') continue;
    const rows = [['순서', '구분', '왼쪽', '결과', '오른쪽', '날짜', '교시', '장소']];
    allGames(c).forEach((g, n) => rows.push([n + 1, g.name || (g.r != null && c.format === 'league' ? `${(g.r || 0) + 1}R` : ''), nm(g.a), g.res ? scText(c, g.res) : '', nm(g.b), g.date || '', g.period ? g.period + '교시' : '', g.place || '']));
    out.push({ name: `대회_${c.name || '이름 없음'}`, rows, widths: [6, 10, 16, 10, 16, 12, 8, 14] });
  }
  return sum.length > 1 ? [{ name: '대회 목록', rows: sum, widths: [24, 10, 10, 50, 10, 12] }, ...out] : [];
};
const DVN2 = { m: '남자부', f: '여자부' };
const BWUI = { rec: {} };   // 화면 모양(기록 모드)은 저장하지 않고 이 창에서만 기억
const bwSets = (c) => (c.bw.split ? c.bw.sets : [c.bw]);   // 남녀 따로면 남자부·여자부 두 묶음(각각 청팀·백팀), 아니면 하나
const bwCur = (c) => (c.bw.split ? c.bw.sets[Math.min(c.bw.sel || 0, c.bw.sets.length - 1)] : c.bw);
const bwLineup = (ord, size, k) => { const n = ord.length; if (!n) return []; if (n <= size) return ord.slice(); return Array.from({ length: size }, (_, j) => ord[(k + j) % n]); };   // 선수가 코트 인원 이하면 교체 없음
/* 한 경기의 점수·코트 위 선수·선수별 기록을 득점 기록(log)에서 계산 (log: 0=청 득점, 1=백 득점) */
function bwCalc(c, g, X0) {
  const B = c.bw, X = X0 || B, ord = g.ord || X.teams.map((t) => t.order), every = g.every ?? B.every ?? 5, size = g.size || B.size, target = g.target ?? B.target ?? 21;   // every 0 = 교체 없음, target 0 = 직접 끝내기
  const sc = [0, 0], stats = new Map(); let total = 0;
  const bump = (i) => { if (!stats.has(i)) stats.set(i, { on: 0, f: 0, a: 0 }); return stats.get(i); };
  const kOf = (t) => (every ? Math.floor(t / every) : 0);
  (g.log || []).forEach((side) => {
    const k = kOf(total);
    [0, 1].forEach((t) => bwLineup(ord[t], size, k).forEach((i) => { const s = bump(i); s.on++; if (side === t) s.f++; else s.a++; }));
    sc[side]++; total++;
  });
  const k = kOf(total), ended = target ? (sc[0] >= target || sc[1] >= target) : !!g.end;
  const win = !ended ? null : sc[0] > sc[1] ? 0 : sc[1] > sc[0] ? 1 : null, draw = ended && win == null;
  const lineup = [0, 1].map((t) => bwLineup(ord[t], size, k));
  const queue = [0, 1].map((t) => { const n = ord[t].length; return n > size ? Array.from({ length: n - size }, (_, j) => ord[t][(k + size + j) % n]) : []; });
  const swapped = !!every && total > 0 && total % every === 0 && !ended;   // 방금 교체 점수에 닿았음
  const change = swapped ? [0, 1].map((t) => { const n = ord[t].length; return n > size ? { out: ord[t][(k - 1 + n) % n], mid: size > 1 ? ord[t][k % n] : null, inn: ord[t][(k + size - 1) % n] } : null; }) : [null, null];
  return { sc, total, k, win, draw, ended, lineup, queue, swapped, change, stats, ord, every, size, target, nextAt: every ? (k + 1) * every : Infinity };
}
function bwProgress(c) {
  let done = 0, total = 0;
  bwSets(c).forEach((X) => {
    const g = X.games[X.games.length - 1] || { log: [] }, S = bwCalc(c, g, X);
    if (S.target) { done += Math.min(Math.max(S.sc[0], S.sc[1]), S.target); total += S.target; }
    else { const gs = X.games.filter((x) => x.log.length || x.end); done += gs.filter((x) => bwCalc(c, x, X).ended).length; total += Math.max(1, gs.length); }   // 종료 점수가 없으면 끝난 경기 수로
  });
  return { done, total, pct: total ? Math.round(done / total * 100) : 0 };
}
/* 청백전에서 선수별 '코트에 있는 동안 득실 차(1점당)'를 0~1로 바꾼 실력 점수 */
function bwScores(c) {
  const pl = new Map();
  bwSets(c).forEach((X) => X.games.forEach((g) => bwCalc(c, g, X).stats.forEach((s, i) => { const o = pl.get(i) || { on: 0, d: 0 }; o.on += s.on; o.d += s.f - s.a; pl.set(i, o); })));
  const v = [...pl.entries()].filter(([, o]) => o.on).map(([i, o]) => [i, o.d / o.on]);
  if (!v.length) return new Map();
  const mx = Math.max(...v.map((x) => x[1])), mn = Math.min(...v.map((x) => x[1]));
  return new Map(v.map(([i, x]) => [i, mx > mn ? (x - mn) / (mx - mn) : 0.5]));
}
/* 청백전 참가 단위: 개인(학생) · 팀(모둠) · 반대항(반). 팀·반이면 그 팀·반 하나가 '선수 한 명'처럼 코트에 나서고 돌아가며 교체돼요 */
const bwWord = (u) => (u === 'class' ? '반' : u === 'team' ? '팀' : '명');
const bwSizeOpts = (u) => (u === 'individual' || !u ? [['2', '복식 (2명)'], ['1', '단식 (1명)']] : [['1', `한 ${bwWord(u)}씩`], ['2', `두 ${bwWord(u)}씩`]]);
const bwSizeName = (c) => (c.unit && c.unit !== 'individual' ? `${c.bw.size}${bwWord(c.unit)}씩` : c.bw.size === 1 ? '단식' : c.bw.size === 2 ? '복식' : `팀전 ${c.bw.size}명`);
const bwPlayerWord = (u) => (u === 'class' ? '반' : u === 'team' ? '팀' : '선수');
/* 팀·반을 청팀/백팀으로 나누기: S = { side: { 단위id: 0|1 }, names: ['청팀','백팀'] } */
function bwSideBoard(units, S, rd) {
  units.forEach((u, i) => { if (S.side[u.id] == null) S.side[u.id] = i % 2; });
  const col = (t) => h('div', { class: 'bw-sidecol t' + t },
    h('input', { class: 'bw-sidenm', value: S.names[t], maxlength: 10, 'aria-label': t ? '백팀 이름' : '청팀 이름', oninput: (e) => { S.names[t] = e.target.value; } }),
    h('div', { class: 'cz-chips' }, units.filter((u) => S.side[u.id] === t).map((u) => h('button', { type: 'button', class: 'cz-chip', title: `눌러서 ${t ? '청' : '백'}팀으로 옮기기`, onclick: () => { S.side[u.id] = 1 - t; rd(); } }, u.name, u.sub ? h('small', null, ' ' + u.sub) : null, ' ', h('span', { class: 'muted' }, t ? '◀' : '▶')))),
    units.some((u) => S.side[u.id] === t) ? null : h('div', { class: 'muted', style: 'font-size:13px' }, '비어 있어요'));
  return h('div', { class: 'bw-sideboard' },
    h('div', { class: 'row', style: 'gap:6px;justify-content:flex-start;margin-bottom:8px' }, h('b', null, '청팀 · 백팀 나누기'), h('span', { class: 'muted', style: 'font-size:13px' }, '이름을 누르면 반대쪽으로 옮겨져요'), h('div', { style: 'flex:1' }),
      h('button', { type: 'button', class: 'sm', onclick: () => { units.forEach((u, i) => { S.side[u.id] = i % 2; }); rd(); } }, '번갈아 나누기'),
      h('button', { type: 'button', class: 'sm', onclick: () => { shuffle(units.map((u) => u.id)).forEach((id, i) => { S.side[id] = i % 2; }); rd(); } }, '🔀 무작위로 나누기')),
    h('div', { class: 'bw-sidecols' }, col(0), col(1)));
}
const bwSidesOk = (units, S) => units.length >= 2 && [0, 1].every((t) => units.some((u) => S.side[u.id] === t));
/* 팀·반대항 청백전의 팀 수정: 아직 득점이 없을 때만 (반 이름 · 청/백 나누기) */
function bwUnitEdit(c, onDone) {
  const B = c.bw, isC = c.unit === 'class';
  const units = c.entrants.map((e, i) => ({ id: 'u' + i, i, name: e.name, sub: c.unit === 'team' ? `${(e.members || []).length}명` : '' }));
  const S = { side: {}, names: [B.teams[0].name, B.teams[1].name] };
  B.teams.forEach((T, t) => T.order.forEach((i) => { S.side['u' + i] = t; }));
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' }), dl = dialog('팀 수정', body, foot, 'wide');
  const rd = () => {
    body.replaceChildren(
      isC ? h('div', { class: 'field' }, h('label', null, '반 이름'), h('div', { class: 'cz-names' }, units.map((u) => h('input', { value: u.name, maxlength: 12, oninput: (e) => { u.name = e.target.value; }, onchange: () => rd() })))) : null,
      bwSideBoard(units, S, rd),
      bwSidesOk(units, S) ? null : h('p', { class: 'cz-note warn' }, '청팀과 백팀에 하나 이상씩 있어야 해요.'));
    foot.replaceChildren(h('div'), h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', disabled: !bwSidesOk(units, S), onclick: () => {
      if (isC) units.forEach((u) => { const nn = u.name.trim(); if (nn) c.entrants[u.i].name = nn; });
      B.teams.forEach((T, t) => { const keep = T.order.filter((i) => S.side['u' + i] === t); const add = units.filter((u) => S.side[u.id] === t && !keep.includes(u.i)).map((u) => u.i); T.order = [...keep, ...add]; T.cap = null; T.name = (S.names[t] || '').trim() || (t ? '백팀' : '청팀'); });
      dl.close(); onDone();
    } }, '저장')));
  };
  rd();
}
/* 대회 만들기: 경기 규칙 단계 */
/* 청백전 규칙 줄: 대회 만들기와 ⚙ 설정이 같이 씀. B = { size, every, target } (every 0 = 교체 없음, target 0 = 직접 끝내기) */
function bwRuleRows(B, rd, U) {
  U = U || 'individual';
  const w = bwWord(U), solo = U === 'individual', team = solo && B.size >= 3;
  const modeOpts = solo ? [['1', '단식'], ['2', '복식'], ['team', '팀전']] : bwSizeOpts(U);
  const mode = team ? 'team' : String(B.size);
  const onMode = (v) => {
    if (v === 'team') { B.size = Math.max(3, B._team || 11); if (B.every) { B._every = B.every; B.every = 0; } if (B.target) { B._target = B.target; B.target = 0; } }   // 팀전: 교체 없이 · 직접 끝내기가 기본
    else { if (B.size >= 3) B._team = B.size; B.size = Number(v); }
    rd();
  };
  return [
    setRow('경기 방식', team ? '축구·농구처럼 한 팀이 함께 뛰어요. 남는 인원은 후보예요' : solo ? '코트에 한 팀당 몇 명이 서는지' : `청팀·백팀에서 한 번에 몇 ${w}씩 나서는지`,
      h('span', { class: 'cz-inline' }, seg(mode, modeOpts, onMode), team ? h('span', { class: 'cz-inline' }, h('small', null, '한 팀'), stepper(B.size, 3, 30, (v) => { B.size = v; B._team = v; rd(); }), h('small', null, '명')) : null)),
    setRow('선수 교체', B.every ? `두 팀 점수 합이 ${B.every}점이 될 때마다 ${solo ? '선수가' : '나서는 ' + w + '이'} 교체돼요` : '처음 나선 선수가 끝까지 뛰어요',
      h('span', { class: 'cz-inline' }, seg(B.every ? 'y' : 'n', [['n', '교체 없음'], ['y', '점수마다 교체']], (v) => { if (v === 'n') { B._every = B.every || B._every; B.every = 0; } else B.every = B._every || 5; rd(); }),
        B.every ? stepper(B.every, 1, 30, (v) => { B.every = v; rd(); }) : null)),
    setRow('끝내는 방법', B.target ? `한 팀이 ${B.target}점에 먼저 닿으면 끝나요` : '"⏹ 경기 끝내기"를 누르면 끝나요. 점수가 같으면 무승부예요',
      h('span', { class: 'cz-inline' }, seg(B.target ? 'y' : 'n', [['y', '점수 선취'], ['n', '직접 끝내기']], (v) => { if (v === 'n') { B._target = B.target || B._target; B.target = 0; } else B.target = B._target || 21; rd(); }),
        B.target ? stepper(B.target, 3, 99, (v) => { B.target = v; rd(); }) : null))];
}
/* 대회 만들기: 경기 규칙 단계 */
function bwRuleBody(d, rd) {
  const B = d.bw, U = d.unit || 'individual', w = bwWord(U), solo = U === 'individual';
  return h('div', null, ...bwRuleRows(B, rd, U),
    B.every ? h('div', { class: 'bw-how' }, h('b', null, '교체는 이렇게 돌아요'),
      h('p', null, !solo ? `출전 순서대로 ${B.size === 2 ? `두 ${w}씩` : `한 ${w}씩`} 나서요. 두 팀 점수 합이 ${B.every}점이 될 때마다 나서던 ${w}이 들어가고 다음 순서 ${w}이 나와요. (청팀·백팀에 ${w}이 하나뿐이면 교체 없이 계속해요)`
        : B.size === 2
        ? `출전 순서가 1·2·3·4번…이면 처음엔 1번(1번 자리)과 2번(2번 자리)이 나와요. 두 팀 점수 합이 ${B.every}점이 되면 1번이 나가고, 2번이 1번 자리로, 3번이 새로 2번 자리에 들어와요. 다음 ${B.every}점에는 2번이 나가고 3번이 1번 자리로, 4번이 들어와요. 양 팀 모두 같고, 끝 번호 다음에는 다시 1번부터예요.`
        : B.size >= 3 ? `출전 순서 앞의 ${B.size}명이 나서고, 두 팀 점수 합이 ${B.every}점이 될 때마다 한 명씩 다음 순서 선수와 바뀌어요.`
        : `출전 순서대로 한 명씩 나와요. 두 팀 점수 합이 ${B.every}점이 될 때마다 코트의 선수가 나가고 다음 순서 선수가 들어와요. 양 팀 모두 같아요.`)) : null);
}
const bwTeamsOk = (d, TB) => TB.teams.every((t) => t.members.length >= (d.bw.size >= 3 ? 1 : d.bw.size));   // 팀전은 경기 인원보다 적어도 괜찮아요 (모두 출전)
/* 대회 만들기: 팀 나누기 단계 (지난 대회 성적이나 ★로 두 팀 실력을 고르게) */
function bwTeamBody(d, TB, rd) {
  const all = roster(), byNum = (n) => all.find((s) => s.num === n);
  if (TB.canSep) {   // 성별을 '남녀 따로'로 하면 남자부(청·백)와 여자부(청·백)로 나눠 남자끼리 · 여자끼리 겨룸
    const sep = TB.gmode === 'sep';
    if (sep && TB.teams.length !== 4) { TB.teams = ['남자 청팀', '남자 백팀', '여자 청팀', '여자 백팀'].map((n) => ({ id: uid(), name: n, members: [] })); TB.pool = all.map((x) => x.num); TB.sepBoys = 2; TB.fixedMsg = '남자부(청·백)와 여자부(청·백)로 나뉘어, 남자끼리 · 여자끼리 겨뤄요'; TB.pick = null; }
    else if (!sep && TB.teams.length !== 2) { TB.teams = ['청팀', '백팀'].map((n) => ({ id: uid(), name: n, members: [] })); TB.pool = all.map((x) => x.num); TB.sepBoys = null; TB.fixedMsg = '청팀 · 백팀 두 팀이에요'; TB.pick = null; }
  }
  const ppl = [...new Set([...TB.teams.flatMap((t) => t.members), ...TB.pool])].filter(byNum).sort((a, b) => a - b);
  TB.manual = TB.manual || new Map();
  const starOf = (n) => (TB.ratings && TB.ratings.has(n) ? Math.round(TB.ratings.get(n) * 4) + 1 : 0);
  const setStar = (n, v) => { TB.manual.set(n, (v - 1) / 4); TB.ratings = TB.ratings || new Map(); TB.ratings.set(n, (v - 1) / 4); TB.rated = true; if (TB.method === 'random') TB.method = 'mixed'; rd(); };
  const avg = (t) => (t.members.length ? t.members.reduce((a, n) => a + (TB.ratings && TB.ratings.has(n) ? TB.ratings.get(n) : 0.5), 0) / t.members.length * 4 + 1 : 0);
  const pairs = TB.teams.length === 4 ? [[0, 1, '남자부'], [2, 3, '여자부']] : [[0, 1, '']], hasR = !!(TB.ratings && TB.ratings.size) && TB.method !== 'random';
  const balLines = pairs.map(([i, j, nmx]) => { const a0 = avg(TB.teams[i]), a1 = avg(TB.teams[j]), gap = Math.abs(a0 - a1); return h('div', { class: 'bw-bal' + (gap > 0.5 ? ' warn' : '') }, `${nmx ? nmx + ' ' : ''}전력 균형 · ${TB.teams[i].name} 평균 ★${a0.toFixed(1)} / ${TB.teams[j].name} 평균 ★${a1.toFixed(1)} (차이 ${gap.toFixed(1)})`); });
  const need = bwTeamsOk(d, TB) ? null : d.bw.size >= 3 ? '청팀·백팀에 학생을 한 명 이상씩 넣어 주세요.' : `모든 팀이 ${d.bw.size}명 이상이어야 해요.`;
  return h('div', null,
    h('p', { class: 'cz-note', style: 'margin:0 0 8px' }, '"상위·하위 섞어서"로 짜면 두 팀의 전력이 고르게 나뉘어요. 실력은 지난 대회 성적이나 아래 ★로 정해요. 팀을 짠 뒤에도 이름을 눌러 옮길 수 있어요.'),
    teamBoard(TB, rd, true),
    hasR ? balLines : null,
    h('details', { class: 'cz-src', open: !!TB.showStars, ontoggle: (e) => { TB.showStars = e.target.open; } }, h('summary', null, '실력(★) 직접 정하기'),
      h('div', { class: 'bw-stars' }, ppl.map((n) => h('div', { class: 'bw-star-row' }, h('span', null, `${n} ${byNum(n).name}`),
        h('span', null, [1, 2, 3, 4, 5].map((v) => h('button', { type: 'button', class: 'bw-star' + (starOf(n) >= v ? ' on' : ''), onclick: () => setStar(n, v) }, '★'))))))),
    need ? h('p', { class: 'cz-note warn' }, need) : null);
}
/* 설정 고치기 */
function bwSettings(c, onSave) {
  const B = c.bw, SS = bwSets(c), d = { name: c.name, icon: c.icon || '', size: B.size, every: B.every, target: B.target, names: SS.map((X) => [X.teams[0].name, X.teams[1].name]) };
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' }), dl = dialog('청백전 설정', body, foot), icf = iconField(d);
  const live = SS.some((X) => X.games[X.games.length - 1].log.length > 0);
  const rd = () => {
    body.replaceChildren(
      live ? h('p', { class: 'muted', style: 'margin:0 0 10px' }, '진행 중인 경기에는 적용되지 않고, 새 경기부터 바뀐 규칙으로 해요.') : null,
      h('div', { class: 'field' }, h('label', null, '대회 이름'), h('input', { value: d.name, maxlength: 30, oninput: (e) => { d.name = e.target.value; icf.refresh(); } })), icf,
      SS.map((X, si) => h('div', { class: 'field' }, h('label', null, B.split ? `${DVN2[X.dv]} 팀 이름` : '팀 이름'), h('div', { class: 'row', style: 'gap:6px' }, h('input', { value: d.names[si][0], maxlength: 10, oninput: (e) => { d.names[si][0] = e.target.value; } }), h('input', { value: d.names[si][1], maxlength: 10, oninput: (e) => { d.names[si][1] = e.target.value; } })))),
      ...bwRuleRows(d, rd, c.unit));
    foot.replaceChildren(h('div'), h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', disabled: !d.name.trim(), onclick: () => {
      c.name = d.name.trim(); c.icon = d.icon || c.icon; B.size = d.size; B.every = d.every; B.target = d.target; c.target = d.target;
      SS.forEach((X, si) => { X.teams[0].name = d.names[si][0].trim() || '청팀'; X.teams[1].name = d.names[si][1].trim() || '백팀'; }); dl.close(); onSave();
    } }, '저장')));
  };
  rd();
}
/* 팀 수정: 아직 득점이 없을 때만 (지금 보는 부의 학생을 다시 나누고, 순서는 가능한 한 유지) */
function bwTeamEdit(c, onDone) {
  const B = c.bw, X = bwCur(c), all = roster(), numOf = (i) => (c.entrants[i].members || [])[0], dv = B.split ? X.dv : null;
  const gOf = dv === 'm' ? '남' : dv === 'f' ? '여' : null;
  const T = { teams: X.teams.map((t, ti) => ({ id: 'bw' + ti, name: t.name, members: t.order.map(numOf).filter((n) => n != null) })), pool: [], gmode: dv ? 'none' : 'equal', method: 'mixed', noDup: true, noGender: !!dv, src: new Set(), pick: null, fixedMsg: dv ? `${DVN2[dv]}의 두 팀이에요` : '청팀 · 백팀 두 팀이에요' };
  const used = new Set(bwSets(c).flatMap((S) => S.teams.flatMap((t) => t.order.map(numOf))));
  T.pool = all.filter((s) => !used.has(s.num) && (!gOf || s.gender === gOf)).map((s) => s.num);
  const d = { bw: { size: B.size } };
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' }), dl = dialog(dv ? `팀 수정 · ${DVN2[dv]}` : '팀 수정', body, foot, 'wide');
  const rd = () => {
    body.replaceChildren(bwTeamBody(d, T, rd));
    foot.replaceChildren(h('div'), h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', disabled: !bwTeamsOk(d, T), onclick: () => {
      // 모든 부의 순서·팀장을 학생 번호로 적어 두고, 고친 부만 새 구성으로 바꾼 뒤 참가자 목록을 다시 만듦
      const snap = bwSets(c).map((S) => S.teams.map((t) => ({ order: t.order.map(numOf), cap: t.cap != null ? numOf(t.cap) : null })));
      const si = B.split ? Math.min(B.sel || 0, B.sets.length - 1) : 0;
      T.teams.forEach((t, ti) => { const keep = snap[si][ti].order.filter((n) => t.members.includes(n)); snap[si][ti] = { order: [...keep, ...t.members.filter((n) => !keep.includes(n))], cap: snap[si][ti].cap != null && t.members.includes(snap[si][ti].cap) ? snap[si][ti].cap : null, name: (t.name || '').trim() }; });
      const es = [], idxOf = new Map(), ensure = (n) => { if (idxOf.has(n)) return idxOf.get(n); const s = all.find((x) => x.num === n); const i = es.length; es.push({ id: 'e' + i, name: s ? s.name : n + '번', sub: n + '번', members: [n] }); idxOf.set(n, i); return i; };
      bwSets(c).forEach((S, k) => S.teams.forEach((t, ti) => { const sp = snap[k][ti]; t.order = sp.order.map(ensure); t.cap = sp.cap != null ? idxOf.get(sp.cap) : null; if (sp.name) t.name = sp.name; }));
      c.entrants = es; dl.close(); onDone();
    } }, '저장')));
  };
  rd();
}
/* 청백전 화면 */
/* 한 부(청팀·백팀)의 점수판: 경기 탭, 점수·코트·대기, 교체 안내, 득점 흐름 */
function bwBoard(c, X, upd, o) {
  const B = c.bw, nm = (i) => (c.entrants[i] ? c.entrants[i].name : '?');
  if (X.cur == null || X.cur < 0 || X.cur >= X.games.length) X.cur = X.games.length - 1;
  const g = X.games[X.cur], S = bwCalc(c, g, X), latest = X.cur === X.games.length - 1, started = g.log.length > 0;
  const addPoint = (t) => {
    if (!latest || S.ended) return;
    if (!g.log.length) { g.ord = X.teams.map((x) => x.order.slice()); g.every = B.every; g.size = B.size; g.target = B.target; }   // 시작하면 순서·규칙을 고정
    g.log.push(t); upd();
    if (bwCalc(c, g, X).ended) { clearTimeout(saveT); saveNow(c); }   // 경기가 끝나면 바로 저장
  };
  const undo = () => { if (!latest || (!g.log.length && !g.end)) return; if (g.end) { delete g.end; upd(); return; }   // 직접 끝낸 경기는 되돌리면 다시 열림
    g.log.pop(); if (!g.log.length) { delete g.ord; delete g.every; delete g.size; delete g.target; } upd(); };
  const capMark = (t, i) => (X.teams[t].cap === i ? ' 👑' : '');
  const winsOf = (Y) => { const w = [0, 0]; Y.games.forEach((x) => { const s2 = bwCalc(c, x, Y); if (s2.win != null) w[s2.win]++; }); return w; };
  const tabs = h('div', { class: 'bw-tabs' }, X.games.map((x, i) => { const s = bwCalc(c, x, X); return h('button', { type: 'button', class: 'bw-tab' + (i === X.cur ? ' on' : ''), onclick: () => { X.cur = i; upd(); } }, `경기 ${i + 1}`, s.ended ? h('small', null, ` ${s.sc[0]}:${s.sc[1]}`) : null); }),
    h('button', { type: 'button', class: 'bw-tab add', onclick: async () => {
      const lastG = X.games[X.games.length - 1], ls = bwCalc(c, lastG, X);
      if (lastG.log.length && !ls.ended && !await uiConfirm('아직 끝나지 않은 경기가 있어요. 이 경기를 그대로 두고 새 경기를 시작할까요?')) return;
      X.games.push({ log: [] }); X.cur = X.games.length - 1; upd();
    } }, '＋ 새 경기'));

  // 점수판
  const side = (t) => {
    const T = X.teams[t];
    return h('div', { class: 'bw-side t' + t + (S.win === t ? ' win' : '') },
      h('div', { class: 'bw-tn' }, T.name, S.win === t ? ' 🏆' : ''),
      h('div', { class: 'bw-score' }, S.sc[t]),
      latest && !S.ended ? h('button', { type: 'button', class: 'bw-plus', onclick: () => addPoint(t) }, '+1 득점') : null,
      S.size >= 3 ? h('div', { class: 'bw-court many' }, h('small', null, `출전 ${S.lineup[t].length}명`), h('div', { class: 'bw-mem' }, S.lineup[t].map((i) => h('span', null, nm(i) + capMark(t, i)))))   // 팀전: 이름 묶음
        : h('div', { class: 'bw-court' }, S.lineup[t].map((i, slot) => h('div', { class: 'bw-pl' }, h('small', null, `${slot + 1}번 자리`), h('b', null, nm(i) + capMark(t, i))))),
      h('div', { class: 'bw-queue' }, h('small', null, S.every ? '대기' : '후보'), S.queue[t].length ? S.queue[t].map((i, j) => h('span', null, j ? (S.every ? ' → ' : ' · ') : '', nm(i))) : h('span', { class: 'muted' }, S.every ? ' 없음 (교체 없이 계속)' : ' 없음')));
  };
  const banner = S.ended ? h('div', { class: 'bw-banner win' }, S.draw ? `🤝 무승부 (${S.sc[0]} : ${S.sc[1]})` : `🏆 ${X.teams[S.win].name} 승리! (${S.sc[0]} : ${S.sc[1]})`, latest ? h('button', { class: 'sm primary', onclick: () => { X.games.push({ log: [] }); X.cur = X.games.length - 1; upd(); } }, '새 경기 시작') : null)
    : S.swapped ? h('div', { class: 'bw-banner swap' }, h('b', null, `🔄 교체! (합계 ${S.total}점)`),
      [0, 1].map((t) => { const ch = S.change[t]; return ch ? h('div', null, `${X.teams[t].name}: `, h('span', { class: 'out' }, `${nm(ch.out)} OUT`), ch.mid != null ? ` · ${nm(ch.mid)}는 1번 자리로` : '', ' · ', h('span', { class: 'in' }, `${nm(ch.inn)} IN`)) : h('div', { class: 'muted' }, `${X.teams[t].name}: 교체할 선수가 없어요`); }))
    : null;
  const mid = h('div', { class: 'bw-mid' },
    h('div', { class: 'bw-tot' }, h('small', null, '합계'), h('b', null, S.total)),
    h('div', { class: 'bw-next' }, S.ended ? '경기 끝' : S.every ? `다음 교체까지 ${S.nextAt - S.total}점` : '교체 없음'),
    h('div', { class: 'bw-target muted' }, S.target ? `${S.target}점 선취` : '직접 끝내기'),
    latest && !S.target && !S.ended ? h('button', { class: 'sm primary', onclick: async () => {
      if (!await uiConfirm(`${X.teams[0].name} ${S.sc[0]} : ${S.sc[1]} ${X.teams[1].name}${S.sc[0] === S.sc[1] ? ' (무승부)' : ''}\n이 점수로 경기를 끝낼까요? (↩ 되돌리기로 다시 열 수 있어요)`)) return;
      if (!g.log.length) { g.ord = X.teams.map((x) => x.order.slice()); g.every = B.every; g.size = B.size; g.target = B.target; }
      g.end = true; upd(); clearTimeout(saveT); saveNow(c);
    } }, '⏹ 경기 끝내기') : null,
    latest ? h('button', { class: 'sm', disabled: !started && !g.end, onclick: undo }, '↩ 되돌리기') : null);
  const board = h('section', { class: 'card bw-board' + (o.title ? ' rec' : '') }, o.title ? h('div', { class: 'bw-rechead ' + X.dv }, h('b', null, o.title), h('span', null, `${X.teams[0].name} ${winsOf(X)[0]}승 · ${X.teams[1].name} ${winsOf(X)[1]}승`)) : null, o.top || null, tabs, h('div', { class: 'bw-grid' }, side(0), mid, side(1)),
    h('div', { class: 'bw-bannerbox' }, banner || h('div', { class: 'bw-banner idle' }, S.ended ? '경기가 끝났어요' : S.every ? `합계 ${S.total}점 · 다음 교체(합계 ${S.nextAt}점)까지 ${S.nextAt - S.total}점` : `합계 ${S.total}점 · 교체 없이 진행${S.target ? '' : ' · 끝나면 "⏹ 경기 끝내기"를 눌러요'}`)),
    // 득점 흐름: ●(청) ○(백), 교체 지점은 | 로 구분
    started ? h('div', { class: 'bw-flow' }, (() => { const el = []; let tot = 0; g.log.forEach((t) => { tot++; el.push(h('i', { class: 'bw-dot t' + t })); if (S.every && tot % S.every === 0 && !(S.ended && tot === g.log.length)) el.push(h('em', { class: 'bw-sep', title: '교체' }, '🔄')); }); return el; })()) : null);
  return board;
}

/* 점수를 올릴 때마다 화면 전체를 다시 그리면 스크롤이 튀어서 누르는 자리가 어긋나요 → 이 화면 안쪽만 다시 그림 */
function bwView(c, redraw) {
  const root = h('div', { class: 'cz-view' });
  const render = () => root.replaceChildren(...bwBuild(c, redraw, render));
  render();
  return root;
}
/* 출전 순서 끌어서 바꾸기: 줄 끝의 ☰ 버튼을 잡고 끌 때만 움직임 (카드 다른 곳을 눌러서는 움직이지 않음). 마우스·터치 모두 됨 */
function bwDragOrder(e, ol, li, onDrop) {
  if (e.button != null && e.button !== 0) return;
  e.preventDefault();
  const grip = e.currentTarget, items = [...ol.children], from = items.indexOf(li);
  if (from < 0) return;
  const rects = items.map((x) => x.getBoundingClientRect()), startY = e.clientY, step = rects[from].height + 4;   // 4 = 줄 사이 간격
  let to = from;
  try { grip.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
  li.classList.add('dragging'); items.forEach((x) => { if (x !== li) x.style.transition = 'transform .12s'; });
  const move = (ev) => {
    const dy = ev.clientY - startY; li.style.transform = `translateY(${dy}px)`;
    const cy = rects[from].top + rects[from].height / 2 + dy;
    to = items.reduce((n, x, k) => (k !== from && rects[k].top + rects[k].height / 2 < cy ? n + 1 : n), 0);
    items.forEach((x, k) => { if (k === from) return; let sh = 0; if (from < to && k > from && k <= to) sh = -step; else if (from > to && k >= to && k < from) sh = step; x.style.transform = sh ? `translateY(${sh}px)` : ''; });
  };
  const end = (ev, cancel) => {
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cx);
    try { grip.releasePointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
    items.forEach((x) => { x.style.transform = ''; x.style.transition = ''; }); li.classList.remove('dragging');
    if (!cancel && to !== from) onDrop(from, to);
  };
  const up = (ev) => end(ev, false), cx = (ev) => end(ev, true);
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', cx);
}
/* 기록 모드: 남녀 따로 대회에서 남자부와 여자부를 탭 없이 좌우로 동시에 보면서 기록 */
function bwRecBuild(c, rerender) {
  const upd = () => { save(c); rerender(); };
  const fsBtn = h('button', { class: 'sm', onclick: (e) => { const el = e.target.closest('.cz-view'); if (document.fullscreenElement) document.exitFullscreen(); else if (el && el.requestFullscreen) el.requestFullscreen().catch(() => toast('이 브라우저에서는 전체화면을 쓸 수 없어요', true)); } }, '⛶ 전체화면');
  const bar = h('section', { class: 'card bw-recbar' }, h('div', { class: 'bw-recbar-in' },
    h('div', null, h('b', null, c.name), h('span', { class: 'muted' }, '  기록 모드 · 남자부와 여자부를 동시에 기록해요')),
    h('div', { class: 'row', style: 'gap:6px' }, fsBtn, h('button', { class: 'sm primary', onclick: () => { if (document.fullscreenElement) document.exitFullscreen(); BWUI.rec[c.id] = false; rerender(); } }, '기록 모드 끝내기'))));
  return [bar, h('div', { class: 'bw-rec' }, c.bw.sets.map((Y) => bwBoard(c, Y, upd, { title: DVN2[Y.dv] })))];
}
function bwBuild(c, redraw, rerender) {
  if (c.bw.split && BWUI.rec[c.id]) return bwRecBuild(c, rerender);
  const B = c.bw, X = bwCur(c), nm = (i) => (c.entrants[i] ? c.entrants[i].name : '?');
  if (X.cur == null || X.cur < 0 || X.cur >= X.games.length) X.cur = X.games.length - 1;
  const g = X.games[X.cur], S = bwCalc(c, g, X), latest = X.cur === X.games.length - 1, started = g.log.length > 0;
  const anyPts = bwSets(c).some((Y) => Y.games.some((x) => x.log.length));
  const upd = () => { save(c); rerender(); };
  const capMark = (t, i) => (X.teams[t].cap === i ? ' 👑' : '');
  const winsOf = (Y) => { const w = [0, 0]; Y.games.forEach((x) => { const s = bwCalc(c, x, Y); if (s.win != null) w[s.win]++; }); return w; };
  const summary = bwSets(c).map((Y) => { const w = winsOf(Y); return `${B.split ? DVN2[Y.dv] + ' ' : ''}${Y.games.length}경기 · ${Y.teams[0].name} ${w[0]}승 ${Y.teams[1].name} ${w[1]}승`; }).join('  |  ');
  const p = bwProgress(c);
  const head = h('section', { class: 'card cz-det' },
    h('div', { class: 'cz-dtop' },
      h('div', { class: 'cz-dnm' }, h('h3', null, c.name), h('span', { class: 'muted' }, summary)),
      h('div', { class: 'cz-meta' },
        h('span', { class: 'cz-badge' }, '청백전'), h('span', { class: 'cz-badge' }, { class: '반대항', team: '팀', individual: '개인' }[c.unit || 'individual']), B.split ? h('span', { class: 'cz-badge' }, '남녀 따로') : null, h('span', { class: 'cz-badge' }, bwSizeName(c)),
        h('span', { class: 'cz-badge' }, B.every ? `${B.every}점마다 교체` : '교체 없음'), h('span', { class: 'cz-badge' }, B.target ? `${B.target}점 선취` : '경기 끝내기로 종료'),
        B.split ? h('button', { class: 'sm', title: '남자부·여자부를 탭 없이 좌우로 동시에 보며 기록해요 (넓은 화면용)', onclick: () => { BWUI.rec[c.id] = true; rerender(); } }, '🖥 기록 모드') : null,
        h('button', { class: 'sm', onclick: () => bwSettings(c, upd) }, '⚙ 설정'),
        h('button', { class: 'sm', disabled: anyPts, title: anyPts ? '득점 기록이 있으면 팀을 바꿀 수 없어요 (기록을 지우거나 새 대회로 만드세요)' : '', onclick: () => (c.unit && c.unit !== 'individual' ? bwUnitEdit(c, upd) : bwTeamEdit(c, upd)) }, '✏️ 팀 수정'),
        h('button', { class: 'sm has-ic ic-only', 'data-noic': '1', title: '대회 삭제', onclick: async () => {
          if (!await uiTypeConfirm('대회 삭제', `'${c.name}' 대회를 완전히 삭제해요.\n팀·경기 기록이 모두 지워지고 되돌릴 수 없어요.`, '삭제')) return;
          C.deleted.add(c.id); C.index.list = C.index.list.filter((q) => q.id !== c.id); delete C.cache[c.id]; C.cur = null;
          try { await APP.kvDel(keyOf(c.id)); await putIndex(); toast('대회를 삭제했어요'); } catch (e) { toast(errMsg(e), true); }
          redraw();
        } }, APP.icon('trash'), '대회 삭제'),
        h('button', { class: 'sm', title: '보관함에 넣기', onclick: async () => { if (!await uiConfirm(`'${c.name}' 대회를 보관함으로 보낼까요? 기록은 그대로 남고, 보관함에서 다시 꺼내거나 삭제할 수 있어요.`)) return; c.archived = true; C.cur = null; saveNow(c).then(redraw); } }, '보관함에 넣기'))),
    h('div', { class: 'cz-prog' }, bar(p.pct, icOf(c)), h('b', { class: 'cz-pct' }, p.pct + '%')));

  // 경기 탭
  const setTabs = B.split ? h('div', { class: 'bw-sets' }, B.sets.map((Y, i) => { const w = winsOf(Y); return h('button', { type: 'button', class: 'bw-set ' + Y.dv + (i === Math.min(B.sel || 0, B.sets.length - 1) ? ' on' : ''), onclick: () => { B.sel = i; upd(); } }, DVN2[Y.dv] || `${i + 1}부`, h('small', null, ` ${w[0]}:${w[1]}`)); })) : null;
  const board = bwBoard(c, X, upd, { top: setTabs });

  // 출전 순서·팀장
  const canEdit = latest && !started;
  const move = (t, i, dir) => { const o = X.teams[t].order, k = o.indexOf(i), j = k + dir; if (j < 0 || j >= o.length) return; [o[k], o[j]] = [o[j], o[k]]; upd(); };
  const solo = !c.unit || c.unit === 'individual', PW = bwPlayerWord(c.unit);   // 팀·반대항 청백전은 팀장 없이 출전 순서만
  const orderCard = h('section', { class: 'card' }, h('div', { class: 'cz-ch' }, h('b', null, solo ? '출전 순서 · 팀장' : '출전 순서'), h('span', { class: 'muted' }, canEdit ? (solo ? '팀장이 순서를 정해요. 👑로 팀장을 정하고, 줄 끝의 ☰을 끌거나 ▲▼로 순서를 바꿔요.' : '줄 끝의 ☰을 끌거나 ▲▼로 나서는 순서를 바꿔요.') : '경기가 시작되면 순서를 바꿀 수 없어요. 새 경기에서 바꿔요.')),
    h('div', { class: 'bw-orders' }, X.teams.map((T, t) => h('div', { class: 'bw-ord t' + t },
      h('div', { class: 'bw-ordh' }, h('b', null, T.name), canEdit ? h('button', { class: 'sm', onclick: () => { T.order = shuffle(T.order); upd(); } }, '🔀 순서 섞기') : null),
      (() => {
        const ol = h('ol', null, T.order.map((i, k) => { const on = S.lineup[t].includes(i); const li = h('li', { class: on && started ? 'on' : '' }, h('span', { class: 'bw-no' }, k + 1), h('b', null, nm(i)),
          canEdit ? h('span', { class: 'bw-ctl' }, solo ? h('button', { type: 'button', class: 'bw-cap' + (T.cap === i ? ' on' : ''), title: '팀장', onclick: () => { T.cap = T.cap === i ? null : i; upd(); } }, '👑') : null,
            h('button', { type: 'button', title: '위로', disabled: k === 0, onclick: () => move(t, i, -1) }, '▲'), h('button', { type: 'button', title: '아래로', disabled: k === T.order.length - 1, onclick: () => move(t, i, 1) }, '▼'),
            h('button', { type: 'button', class: 'bw-grip', title: '끌어서 순서 바꾸기', 'aria-label': `${nm(i)} 순서 끌어서 바꾸기`, onpointerdown: (e) => bwDragOrder(e, ol, li, (from, to) => { const o = T.order, [m] = o.splice(from, 1); o.splice(to, 0, m); upd(); }) }, '☰'))
            : (T.cap === i ? h('span', { class: 'bw-ctl' }, '👑 팀장') : null)); return li; }));
        return ol;
      })()))));

  // 선수별 기록
  const gs = B.statAll ? X.games : [g], agg = new Map();
  gs.forEach((x) => bwCalc(c, x, X).stats.forEach((s, i) => { const o = agg.get(i) || { on: 0, f: 0, a: 0 }; o.on += s.on; o.f += s.f; o.a += s.a; agg.set(i, o); }));
  const statsCard = h('section', { class: 'card' }, h('div', { class: 'cz-ch' }, h('b', null, `${PW}별 기록`), seg(B.statAll ? 'all' : 'cur', [['cur', '이 경기'], ['all', '모든 경기']], (v) => { B.statAll = v === 'all'; upd(); }), h('span', { class: 'muted' }, '코트에 있던 동안의 득점·실점이에요')),
    h('div', { class: 'bw-orders' }, X.teams.map((T, t) => h('table', { class: 'cz-rank bw-st t' + t }, h('thead', null, h('tr', null, [PW, '출전', '득점', '실점', '득실'].map((x, k) => h('th', { class: k === 0 ? 'l' : '' }, x)))),
      h('tbody', null, T.order.map((i) => { const o = agg.get(i) || { on: 0, f: 0, a: 0 }, df = o.f - o.a; return h('tr', null, h('td', { class: 'l' }, nm(i) + capMark(t, i)), h('td', null, o.on), h('td', null, o.f), h('td', null, o.a), h('td', { class: df > 0 ? 'bw-pos' : df < 0 ? 'bw-neg' : '' }, (df > 0 ? '+' : '') + df)); }))))));

  // 경기 기록 목록
  const hist = X.games.length > 1 || g.log.length ? h('section', { class: 'card' }, h('div', { class: 'cz-ch' }, h('b', null, '경기 기록')),
    h('div', { class: 'bw-hist' }, X.games.map((x, i) => { const s = bwCalc(c, x, X); return h('button', { type: 'button', class: 'bw-hrow' + (i === X.cur ? ' on' : ''), onclick: () => { X.cur = i; upd(); } },
      h('b', null, `경기 ${i + 1}`), h('span', null, `${X.teams[0].name} ${s.sc[0]} : ${s.sc[1]} ${X.teams[1].name}`), h('span', { class: 'muted' }, s.win != null ? `${X.teams[s.win].name} 승` : s.draw ? '무승부' : x.log.length ? '진행 중' : '시작 전')); }))) : null;
  return [head, board, orderCard, statsCard, hist].filter(Boolean);
}

/* ---------- 대회 만들기 ---------- */
function wizard(onCreate) {
  const d = { sport: '', _applied: '', teamSize: null, prelim: null, bw: { size: 2, every: 5, target: 21 }, name: '', icon: '', format: 'league', legs: 1, pts: { w: 3, d: 1, l: 0 }, draw: true, tie: 'diff', third: false, seed: 'random', scoring: 'score', useTarget: false, target: 11, sets: 3, courts: 1, unit: 'individual', classes: 4, classNames: [], split: false, mCourts: null };
  const people = new Set(roster().map((s) => s.num));
  const T = { teams: [1, 2, 3, 4].map((n) => ({ id: uid(), name: `${n}팀`, members: [] })), pool: roster().map((s) => s.num), gmode: 'equal', pick: null };
  // 청백전용: 청팀·백팀 두 팀, 실력이 고르게 나뉘도록(상위·하위 섞어서) 기본 설정, 한 학생이 두 팀에 들어가지 않음
  const TB = { teams: [{ id: uid(), name: '청팀', members: [] }, { id: uid(), name: '백팀', members: [] }], pool: roster().map((s) => s.num), gmode: 'equal', method: 'mixed', noDup: true, canSep: true, fixedMsg: '청팀 · 백팀 두 팀이에요', pick: null, src: new Set() };
  let step = 0;
  const prevBox = h('div', { class: 'cz-prevbox' }), updPrev = () => prevBox.replaceChildren(showPreset(presetFor(d.name, d.icon)));
  const wicf = iconField(d, updPrev);
  /* 종목 기준 인원으로 팀 수 정하기: 학생 수 ÷ 기준 인원 (최소 2팀). 이미 학생을 넣은 팀이 있으면 그대로 둠 */
  const fitTeams = () => {
    if (!d.teamSize || d.unit !== 'team' || T.teams.some((t) => t.members.length)) return;
    const n = roster().length, cnt = Math.max(2, Math.floor(n / d.teamSize));
    T.teams = Array.from({ length: cnt }, (_, i) => ({ id: uid(), name: `${i + 1}팀`, members: [] })); T.pool = roster().map((s) => s.num); T.per = null;
  };
  const STEPS = ['대회 방식', '참가 단위', '경기 규칙', '참가자'], STEPS_BW = ['대회 방식', '참가 단위', '경기 규칙', '팀 나누기'];
  const SB = { side: {}, names: ['청팀', '백팀'] };   // 팀·반대항 청백전: 팀·반을 청/백으로
  const bwUnits = () => (d.unit === 'class' ? Array.from({ length: d.classes }, (_, i) => ({ id: 'c' + i, name: (d.classNames[i] || '').trim() || `${i + 1}반` }))
    : T.teams.map((t) => ({ id: t.id, name: (t.name || '').trim() || '이름 없는 팀', sub: `${t.members.length}명`, members: t.members.slice() })));
  const bwOk = () => (d.unit === 'individual' ? bwTeamsOk(d, TB) : bwSidesOk(bwUnits(), SB) && !(d.unit === 'team' && T.teams.some((t) => !t.members.length)));
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' });
  const dl = dialog('대회 만들기', body, foot, 'wide');
  const entrants = () => {
    if (d.unit === 'individual') return roster().filter((s) => people.has(s.num)).map((s) => ({ id: 'e' + s.num, name: s.name, sub: s.num + '번', members: [s.num] }));
    if (d.unit === 'class') return Array.from({ length: d.classes }, (_, i) => ({ id: 'c' + i, name: (d.classNames[i] || '').trim() || `${i + 1}반`, members: [] }));
    return T.teams.map((t) => ({ id: t.id, name: (t.name || '').trim() || '이름 없는 팀', members: t.members.slice() }));
  };
  const rd = () => {
    const isL = d.format === 'league', isBW = d.format === 'bw', NAMES = isBW ? STEPS_BW : STEPS, last = NAMES.length - 1;
    if (step > last) step = last;
    const big = (key, val, title, desc) => h('button', { type: 'button', class: 'cz-opt' + (d[key] === val ? ' on' : ''), onclick: () => { d[key] = val; rd(); } }, h('b', null, title), h('span', null, desc));
    const steps = h('div', { class: 'cz-steps' }, NAMES.map((n, i) => h('span', { class: 'cz-stp' + (i === step ? ' on' : i < step ? ' done' : '') }, h('i', null, i + 1), n)));
    let content;
    if (step === 0) {
      const nm = h('input', { value: d.name, placeholder: '예: 5학년 피구 리그', maxlength: 30, oninput: (e) => { d.name = e.target.value; nextBtn.disabled = !d.name.trim(); wicf.refresh(); updPrev(); } });
      setTimeout(() => nm.focus(), 0); updPrev();
      content = h('div', null, h('div', { class: 'field' }, h('label', null, '대회 이름 (종목)'), nm), wicf, prevBox,
        h('div', { class: 'cz-opts three' }, big('format', 'league', '리그', '모든 참가자가 서로 겨루고 승점으로 순위를 정해요'), big('format', 'tournament', '토너먼트', '지면 탈락, 이기면 다음 경기로 올라가요'),
          big('format', 'bw', '청백전', '청·백 두 팀으로 나눠 겨루고, 점수가 쌓이면 선수(또는 팀·반)가 돌아가며 교체돼요')));
    } else if (isBW && step === 2) { content = h('div', null, presetBanner(d), bwRuleBody(d, rd));
    } else if (isBW && step === 3) {
      if (d.unit === 'individual') content = bwTeamBody(d, TB, rd);
      else {
        if (d.unit === 'class') for (let i = 0; i < d.classes; i++) if (!d.classNames[i]) d.classNames[i] = `${i + 1}반`;
        const us = bwUnits();
        content = h('div', null,
          d.unit === 'team' ? h('div', null, h('p', { class: 'cz-note', style: 'margin:0 0 8px' }, '먼저 팀(모둠)을 만들고, 아래에서 팀들을 청팀과 백팀으로 나눠요. 팀 하나가 선수 한 명처럼 돌아가며 나서요.'), teamBoard(T, rd, false))
            : h('div', null, h('div', { class: 'muted', style: 'margin-bottom:6px' }, '필요하면 반 이름을 바꿔요. (예: 4-1)'), h('div', { class: 'cz-names' }, d.classNames.slice(0, d.classes).map((n, i) => h('input', { value: n, maxlength: 12, oninput: (e) => { d.classNames[i] = e.target.value; }, onchange: () => rd() })))),
          h('div', { style: 'margin-top:12px' }, bwSideBoard(us, SB, rd)),
          d.unit === 'team' && T.teams.some((t) => !t.members.length) ? h('p', { class: 'cz-note warn' }, '빈 팀이 있어요. 학생을 넣거나 팀 수를 줄여 주세요.')
            : !bwSidesOk(us, SB) ? h('p', { class: 'cz-note warn' }, '청팀과 백팀에 하나 이상씩 있어야 해요.') : null);
      }
    } else if (step === 1) {
      const P = presetByKey(d.sport);
      const ub = (val, title, desc) => { const b = big('unit', val, title, desc); if (isBW) b.addEventListener('click', () => { if (!(P && P.kind === 'team')) { d.bw.size = val === 'individual' ? (P && P.kind === 'racket' ? P.size : 2) : 1; } rd(); }); return b; };
      // 종목에 따라: 라켓은 단식/복식, 팀 종목은 팀 설명에 기준 인원
      const ib = (val, title, desc, size) => { const b = big('unit', val, title, desc); b.addEventListener('click', () => { if (size !== undefined) d.teamSize = size; fitTeams(); rd(); }); return b; };
      const opts = isBW
        ? [ub('individual', '개인', '학생들을 청팀·백팀으로 나눠 한두 명씩 돌아가며 나서요'), ub('team', '팀', '팀(모둠)을 만들어 청팀·백팀으로 나누고, 팀이 돌아가며 나서요'), ub('class', '반대항', '반들을 청팀·백팀으로 나누고, 반이 돌아가며 나서요')]
        : P && P.kind === 'racket'
          ? [ib('individual', '단식', '한 명씩 겨뤄요', 1), Object.assign(ib('team', '복식', '두 명이 한 팀이 돼요', 2), { className: 'cz-opt' + (d.unit === 'team' && d.teamSize === 2 ? ' on' : '') }), ib('class', '반대항', '반끼리 겨뤄요')]
          : [ib('individual', '개인', '학생 한 명 한 명이 참가해요'), ib('team', '팀', P && P.kind === 'team' ? `학생들을 모아 팀을 만들어요 · ${P.name} 한 팀 ${P.size}명 기준` : '학생들을 모아 팀을 만들어요', P && P.size ? P.size : undefined), ib('class', '반대항', '반끼리 겨뤄요')];
      content = h('div', null, h('div', { class: 'cz-opts three' }, opts),
        d.unit === 'class' ? setRow('반 숫자', '', stepper(d.classes, 2, 30, (v) => { d.classes = v; rd(); })) : null,
        d.unit === 'class' && !isBW ? h('p', { class: 'cz-note' }, '대회를 만들면 대진표만 먼저 생겨요. 경기 날짜·교시·장소는 만든 뒤 "경기 일정"에서 경기마다 하나씩 등록해요.') : null,
        d.unit !== 'class' && roster().length < 2 ? h('div', { class: 'banner warn' }, '명렬표가 비어 있어요. 학급 기초설정에서 먼저 입력해 주세요.') : null);
    } else if (step === 2) content = h('div', null, presetBanner(d), rulesBody(d, rd, isL, {}));
    else {
      if (d.unit === 'individual') content = h('div', null, h('div', { class: 'cz-pool-h' }, h('b', null, '참가 학생'), h('span', { class: 'muted' }, `${people.size}명 · 누르면 빠지거나 들어가요`),
        h('button', { class: 'sm', type: 'button', onclick: () => { roster().forEach((s) => people.add(s.num)); rd(); } }, '모두'), h('button', { class: 'sm', type: 'button', onclick: () => { people.clear(); rd(); } }, '없음')),
        h('div', { class: 'cz-chips grid' }, roster().map((s) => h('button', { type: 'button', class: 'cz-chip ' + gcls(s.gender) + (people.has(s.num) ? '' : ' off'), onclick: () => { people.has(s.num) ? people.delete(s.num) : people.add(s.num); rd(); } }, h('small', null, s.num), s.name))));
      else if (d.unit === 'team') content = teamBoard(T, rd, false);
      else { for (let i = 0; i < d.classes; i++) if (!d.classNames[i]) d.classNames[i] = `${i + 1}반`;
        content = h('div', null, h('div', { class: 'muted', style: 'margin-bottom:6px' }, '필요하면 반 이름을 바꿔요. (예: 4-1)'), h('div', { class: 'cz-names' }, d.classNames.slice(0, d.classes).map((n, i) => h('input', { value: n, maxlength: 12, oninput: (e) => { d.classNames[i] = e.target.value; } })))); }
      const es = entrants(), n = es.length, P = n >= 2 ? seedsFor(n).length : 0;
      const games = isL ? (n * (n - 1) / 2) * d.legs : Math.max(0, n - 1) + (d.third && n >= 4 ? 1 : 0);
      const emptyT = d.unit === 'team' && T.teams.some((t) => !t.members.length);
      content.append(h('p', { class: 'cz-note' }, n < 2 ? '참가자를 둘 이상 골라 주세요.' : emptyT ? '빈 팀이 있어요. 학생을 넣거나 팀 수를 줄여 주세요.' : `참가 ${n}${d.unit === 'class' ? '반' : d.unit === 'team' ? '팀' : '명'} · 모두 ${games}경기${!isL && P > n ? ` · 부전승 ${P - n}` : ''}`));
      if (!isL && !d.split && n >= 3) { const PT = prelimText(n);   // 대진 크기: 부전승이 있으면 '예선 → 다음 라운드'로 볼 수도 있어요
        if (PT.by) { const cur = d.prelim != null ? (d.prelim ? 'pre' : 'full') : PT.by > PT.real ? 'pre' : 'full';
          content.append(setRow('대진 크기', cur === 'pre' ? `부전승 없이, 예선 ${PT.real}경기를 이긴 쪽이 ${roundName(PT.size / 4)}에 올라가요` : `부전승 ${PT.by}${d.unit === 'class' ? '반' : d.unit === 'team' ? '팀' : '명'}은 다음 라운드로 바로 올라가요`,
            seg(cur, [['full', PT.full], ['pre', PT.pre]], (v) => { d.prelim = v === 'pre'; rd(); }))); } }
    }
    const scr = body.closest('.cz-dlg'), keepTop = scr ? scr.scrollTop : 0, keepStep = rd._step === step;
    body.replaceChildren(steps, h('div', { class: 'cz-wbody' }, content));
    if (scr && keepStep) scr.scrollTop = keepTop;   // 칸이 늘어나도 화면이 튀지 않게
    rd._step = step;
    const ok = isBW ? [!!d.name.trim(), true, true, bwOk()][step] : [!!d.name.trim(), true, true, (() => { const es = entrants(); return es.length >= 2 && !(d.unit === 'team' && T.teams.some((t) => !t.members.length)); })()][step];
    var nextBtn = h('button', { class: 'primary', disabled: !ok, onclick: () => { if (step === 0) { const P = presetFor(d.name, d.icon), k = P ? P.key + '|' + d.format : ''; if (!P) { d.sport = ''; d._applied = ''; } else if (k !== d._applied) { applyPreset(d, P); d._applied = k; fitTeams(); } }   // 종목 규칙은 한 번만 (같은 종목이면 다시 덮어쓰지 않음)
      if (step < last) { step++; rd(); } else create(); } }, step < last ? '다음' : '대회 만들기');
    foot.replaceChildren(h('div', null, step > 0 ? h('button', { onclick: () => { step--; rd(); } }, '이전') : null), h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), nextBtn));
  };
  const createBW = () => {
    if (d.unit !== 'individual') {   // 팀·반대항: 팀·반 하나하나가 참가자, 청/백에 나눠 출전 순서대로
      const us = bwUnits(), es = us.map((u, i) => ({ id: 'e' + i, name: u.name, members: u.members || [] }));
      const team = (t) => ({ name: (SB.names[t] || '').trim() || (t ? '백팀' : '청팀'), order: us.map((u, i) => (SB.side[u.id] === t ? i : null)).filter((i) => i != null), cap: null });
      const bw = { size: d.bw.size, every: d.bw.every, target: d.bw.target, teams: [team(0), team(1)], games: [{ log: [] }], cur: 0 };
      const c = { id: uid(), name: d.name.trim(), icon: d.icon || sportIcon(d.name), sport: d.sport || undefined, format: 'bw', unit: d.unit, created: Date.now(), legs: 1, pts: { w: 3, d: 1, l: 0 }, draw: false, tie: 'diff', third: false, scoring: 'score', target: d.bw.target, sets: 3, courts: 1, entrants: es, res: {}, out: {}, big: {}, live: {}, bw };
      dl.close(); onCreate(c); return;
    }
    const es = [], idxOf = new Map(), roll = roster();
    const ensure = (n) => { if (idxOf.has(n)) return idxOf.get(n); const st = roll.find((x) => x.num === n); if (!st) return null; const i = es.length; es.push({ id: 'e' + i, name: st.name, sub: st.num + '번', members: [st.num] }); idxOf.set(n, i); return i; };
    const used = new Set(), mk = (ti) => ({ name: (TB.teams[ti].name || '').trim() || (ti % 2 ? '백팀' : '청팀'), order: shuffle(TB.teams[ti].members.filter((n) => !used.has(n)).map((n) => { used.add(n); return ensure(n); }).filter((i) => i != null)), cap: null });   // 처음 출전 순서는 무작위, 팀장이 바꿈
    const bw = { size: d.bw.size, every: d.bw.every, target: d.bw.target };
    if (TB.teams.length === 4) { bw.split = true; bw.sel = 0; bw.sets = [{ dv: 'm', teams: [mk(0), mk(1)], games: [{ log: [] }], cur: 0 }, { dv: 'f', teams: [mk(2), mk(3)], games: [{ log: [] }], cur: 0 }]; }
    else { bw.teams = [mk(0), mk(1)]; bw.games = [{ log: [] }]; bw.cur = 0; }
    const c = { id: uid(), name: d.name.trim(), icon: d.icon || sportIcon(d.name), sport: d.sport || undefined, format: 'bw', unit: 'individual', created: Date.now(), legs: 1, pts: { w: 3, d: 1, l: 0 }, draw: false, tie: 'diff', third: false, scoring: 'score', target: d.bw.target, sets: 3, courts: 1, entrants: es, res: {}, out: {}, big: {}, live: {}, bw };
    dl.close(); onCreate(c);
  };
  const create = () => {
    if (d.format === 'bw') return createBW();
    let es = entrants(); const isL = d.format === 'league';
    if (!isL && d.seed === 'random') es = shuffle(es);
    es = es.map((e, i) => ({ ...e, id: 'e' + i }));
    const c = { id: uid(), name: d.name.trim(), icon: d.icon || sportIcon(d.name), sport: d.sport || undefined, ...(d.format === 'tournament' && d.prelim != null ? { prelim: d.prelim } : {}), format: d.format, unit: d.unit, created: Date.now(), legs: d.legs, pts: { ...d.pts }, draw: isL && d.draw, tie: d.scoring === 'wdl' ? 'h2h' : d.tie, third: d.third,
      scoring: d.scoring, target: d.scoring === 'score' && d.useTarget ? d.target : null, sets: d.sets, courts: d.courts, entrants: es, res: {}, out: {}, big: {}, live: {} };
    const ids = es.map((_, i) => i);
    if (!d.split && d.unit === 'team' && T.gmode === 'sep') { d.split = true; splitCourtsOn(d); c.courts = d.courts; toast(`팀을 남녀 따로 짜서 ${isL ? '리그' : '토너먼트'}와 경기장도 남녀 따로 나눴어요`); }
    if (!isL && d.split && d.unit !== 'class') {
      c.split = true; c.mCourts = d.mCourts && d.mCourts < d.courts ? d.mCourts : null;
      const mixed = setDivs(c), ds = tDivSlots(c, d.seed === 'random');
      if (ds) { c.dslots = ds; c.slots = []; if (mixed) toast(`남녀가 섞인 팀 ${mixed}개는 더 많은 쪽 부에 넣었어요`); dl.close(); return onCreate(c); }
      c.split = false; c.mCourts = null; toast('한쪽 부의 참가자가 2보다 적어서 남녀 함께 토너먼트로 만들었어요', true);
    }
    if (isL && d.split && d.unit !== 'class') {
      c.split = true; c.mCourts = d.mCourts && d.mCourts < d.courts ? d.mCourts : null;
      const mixed = setDivs(c); c.matches = splitMatches(c);
      if (mixed) toast(`남녀가 섞인 팀 ${mixed}개는 더 많은 쪽 부에 넣었어요`);
    } else if (isL) c.matches = leagueMatches(ids.length, d.legs); else c.slots = makeSlots(ids);
    dl.close(); onCreate(c);
  };
  rd();
}

/* ---------- 설정 고치기 ---------- */
function editDialog(c, onSave) {
  const played = Object.keys(c.res).length > 0, isL = c.format === 'league', hasDraw = Object.values(c.res).some((r) => r && r.w === 'd');
  const d = { sport: c.sport || '', unit: c.unit, split: !!c.split, mCourts: c.mCourts || null, name: c.name, icon: c.icon || '', legs: c.legs, pts: { ...c.pts }, draw: !!c.draw, tie: c.tie, third: !!c.third, scoring: c.scoring, useTarget: !!c.target, target: c.target || 11, sets: c.sets || 3, courts: c.courts, names: c.entrants.map((e) => e.name) };
  const body = h('div'); const foot = h('div', { class: 'cz-foot-in' });
  const dl = dialog('대회 설정', body, foot);
  const icf = iconField(d);
  const rd = () => {
    body.replaceChildren(h('p', { class: 'muted', style: 'margin:0 0 10px' }, played ? '경기 기록이 있어서 일부 항목은 바꿀 수 없어요. 승점 같은 규칙은 바꾸면 지금까지의 기록에도 바로 적용돼요.' : '아직 기록이 없어서 모든 규칙을 바꿀 수 있어요.'),
      h('div', { class: 'field' }, h('label', null, '대회 이름'), h('input', { value: d.name, maxlength: 30, oninput: (e) => { d.name = e.target.value; icf.refresh(); } })),
      icf,
      c.unit === 'class' ? h('div', { class: 'field' }, h('label', null, '반 이름'),
        h('div', { class: 'cz-names' }, d.names.map((n, i) => h('input', { value: n, maxlength: 12, 'aria-label': `${i + 1}번째 반 이름`, oninput: (e) => { d.names[i] = e.target.value; } }))),
        h('p', { class: 'muted', style: 'font-size:12px;margin:4px 0 0' }, '경기 기록은 그대로 유지되고 이름만 바뀌어요.')) : null,
      ...rulesBody(d, rd, isL, { edit: true, legs: played, scoring: played, noDraw: hasDraw, split: played }));
    foot.replaceChildren(h('div'), h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', onclick: () => {
      if (!d.name.trim()) return toast('대회 이름을 넣어 주세요', true);
      if (c.unit === 'class') c.entrants.forEach((e, i) => { const nn = String(d.names[i] || '').trim(); if (nn) e.name = nn; });
      c.name = d.name.trim(); c.icon = d.icon || sportIcon(c.name); c.pts = d.pts; c.courts = d.courts; c.tie = (played ? c.scoring : d.scoring) === 'wdl' ? 'h2h' : d.tie;
      if (isL) c.draw = d.draw; else c.third = d.third;
      c.target = (played ? c.scoring : d.scoring) === 'score' && d.useTarget ? d.target : null;
      if (!played) {
        c.scoring = d.scoring; c.sets = d.sets;
        const spl = isL && !!d.split && c.unit !== 'class';
        if (isL && (d.legs !== c.legs || spl !== !!c.split)) {
          c.legs = d.legs; c.split = spl; c.live = {}; c.manualOrder = false;
          if (spl) { setDivs(c); c.matches = splitMatches(c); } else c.matches = leagueMatches(c.entrants.length, d.legs);
        }
        const tsp = !isL && !!d.split && c.unit !== 'class';
        if (!isL && tsp !== !!c.split) {   // 토너먼트 남녀 따로 켜고 끄기 (기록이 없을 때만)
          c.live = {};
          if (tsp) { setDivs(c); const ds = tDivSlots(c, true); if (ds) { c.split = true; c.dslots = ds; } else toast('한쪽 부의 참가자가 2보다 적어서 남녀 따로 할 수 없어요', true); }
          else { const all = [...(c.dslots ? [...c.dslots.m, ...c.dslots.f] : [])].filter((x) => x != null); c.split = false; delete c.dslots; c.slots = makeSlots(all.length ? all : c.entrants.map((_, i) => i)); }
        }
      }
      c.mCourts = c.split && d.mCourts && d.mCourts < c.courts ? d.mCourts : null;   // 경기장 나누기는 언제든 바꿀 수 있음
      dl.close(); onSave();
    } }, '저장')));
  };
  rd();
}

/* ---------- 경기 결과 적기 ---------- */
/* ---------- 볼링 점수판 (10프레임) ----------
   한 사람 = 칸 21개: 1~9프레임은 2칸씩, 10프레임은 3칸. 칸 값: 'X'(스트라이크) '/'(스페어) '-'(0) '0'~'9' 또는 '' */
const BOWL_N = 21;
const bowlBlank = () => Array(BOWL_N).fill('');
const bowlVal = (v) => (v === 'X' ? 10 : v === '-' ? 0 : /^\d$/.test(v) ? Number(v) : null);
/* 칸 i가 새 핀(10개)으로 시작하는 칸인지: 1~9프레임의 첫 칸, 10프레임은 앞 칸이 X이거나 / 일 때 */
function bowlFresh(cells, i) {
  if (i < 18) return i % 2 === 0;
  if (i === 18) return true;
  if (i === 19) return cells[18] === 'X';
  return cells[19] === 'X' || cells[19] === '/';
}
/* 칸을 쓸 수 있는지 (스트라이크 다음 칸, 10프레임 보너스 칸) */
function bowlOpen(cells, i) {
  if (i < 18) return i % 2 === 0 || cells[i - 1] !== 'X';
  if (i === 20) return cells[18] === 'X' || cells[19] === '/';
  return true;
}
/* 적은 값을 칸 규칙에 맞게: 10 → X, 앞 칸과 합이 10 → /, 넘치면 '' */
function bowlParse(raw, cells, i) {
  let v = String(raw || '').trim().toUpperCase().replace(/[ＸX×ｘ]/g, 'X');
  if (!v) return '';
  if (v === '0') v = '-';
  if (v === 'X' || v === '10') return bowlFresh(cells, i) ? 'X' : (bowlVal(cells[i - 1]) === 0 ? '/' : '');
  const prev = bowlFresh(cells, i) ? null : bowlVal(cells[i - 1]);
  if (v === '/') return prev != null && prev < 10 ? '/' : '';
  if (v === '-') return '-';
  if (!/^\d$/.test(v)) return '';
  const n = Number(v);
  if (prev != null) { if (prev + n === 10) return '/'; if (prev + n > 10) return ''; }
  return v;
}
/* 쓰러뜨린 핀을 차례대로 (프레임 경계도 함께) */
function bowlPins(cells) {
  const frames = [];
  for (let f = 0; f < 10; f++) {
    const idx = f < 9 ? [2 * f, 2 * f + 1] : [18, 19, 20], rolls = [];
    for (const i of idx) {
      const v = cells[i]; if (!v || !bowlOpen(cells, i)) break;
      const p = v === '/' ? 10 - (rolls.length ? rolls[rolls.length - 1] : 0) : bowlVal(v);
      if (p == null) break; rolls.push(p);
      if (f < 9 && v === 'X') break;
    }
    frames.push(rolls);
  }
  return frames;
}
/* 보너스를 포함한 프레임별 누적 점수와 합계. 덜 끝난 프레임은 지금까지 쓰러뜨린 핀 수만 더해요 */
function bowlScore(cells) {
  const frames = bowlPins(cells || []), flat = frames.flat(), cum = []; let tot = 0, pos = 0;
  frames.forEach((r, f) => {
    if (!r.length) { cum.push(null); return; }
    let sc = r.reduce((a, b) => a + b, 0);
    if (f < 9) {
      if (r[0] === 10) sc = 10 + (flat[pos + 1] || 0) + (flat[pos + 2] || 0);
      else if (r.length === 2 && r[0] + r[1] === 10) sc = 10 + (flat[pos + 2] || 0);
    }
    pos += r.length; tot += sc; cum.push(tot);
  });
  return { total: tot, cum, frames };
}
/* 한쪽(참가자) 점수판: 팀이면 팀원마다 한 줄, 팀 점수는 합계 */
function bowlPlayers(c, ei) {
  const e = c.entrants[ei] || { name: '?' }, all = roster();
  const mem = c.unit === 'team' ? (e.members || []).map((n) => { const s = all.find((x) => x.num === n); return s ? s.name : n + '번'; }) : [];
  return mem.length ? mem : [e.name];
}
function bowlSide(c, k, ei, cells, rd) {
  const names = bowlPlayers(c, ei);
  while (cells.length < names.length) cells.push(bowlBlank());
  const tot = names.reduce((a, _, p) => a + bowlScore(cells[p]).total, 0);
  return h('div', { class: 'cz-bowl-side' },
    h('div', { class: 'cz-bowl-head' }, h('b', null, c.entrants[ei] ? c.entrants[ei].name : '?'), h('span', { class: 'cz-bowl-tot' }, names.length > 1 ? `팀 합계 ${tot}` : `${tot}점`)),
    names.map((nm, p) => {
      const cl = cells[p], S = bowlScore(cl);
      return h('div', { class: 'cz-bowl-row' }, names.length > 1 ? h('div', { class: 'cz-bowl-nm' }, nm, h('small', null, ` ${S.total}`)) : null,
        h('div', { class: 'cz-bowl-frames' }, Array.from({ length: 10 }, (_, f) => h('div', { class: 'cz-bowl-f' + (f === 9 ? ' ten' : '') },
          h('small', { class: 'cz-bowl-no' }, f + 1),
          h('div', { class: 'cz-bowl-cells' }, (f < 9 ? [2 * f, 2 * f + 1] : [18, 19, 20]).map((i) => h('input', {
            class: 'cz-bowl-c', value: cl[i] || '', maxlength: 2, inputmode: 'text', autocomplete: 'off', 'data-k': `${k}-${p}-${i}`, disabled: !bowlOpen(cl, i), 'aria-label': `${nm} ${f + 1}프레임 ${i < 18 ? (i % 2) + 1 : i - 17}번째`,
            onfocus: (ev) => ev.target.select(),
            onkeydown: (ev) => { if (ev.key === 'Backspace' && !ev.target.value) { const j = i - 1; if (j >= 0) { ev.preventDefault(); const el = ev.target.closest('.cz-bowl-row').querySelector(`[data-k="${k}-${p}-${j}"]`); if (el && !el.disabled) { cl[j] = ''; rd(`${k}-${p}-${j}`); } } } },
            oninput: (ev) => {
              const t = ev.target.value.trim();
              if (cl[i] === '1' && /^1[1-9]$/.test(t)) {   // 1을 적고 기다리던 칸에 다른 숫자: 1은 그대로 두고 새 숫자는 다음 칸으로
                let j = i + 1; while (j < BOWL_N && !bowlOpen(cl, j)) j++;
                if (j < BOWL_N) { cl[j] = bowlParse(t[1], cl, j); let nx = j; if (cl[j]) for (let q = j + 1; q < BOWL_N; q++) if (bowlOpen(cl, q)) { nx = q; break; } rd(`${k}-${p}-${nx}`); return; }
              }
              const v = bowlParse(t === '10' ? '10' : t.slice(-1), cl, i);
              cl[i] = v;
              const wait = v === '1' && bowlFresh(cl, i) && t === '1';   // 1 다음에 0을 적어 10(=X)이 될 수 있으니 이 칸에서 기다림
              for (let j = i + 1; j < BOWL_N; j++) if (!bowlOpen(cl, j)) cl[j] = '';   // 스트라이크 다음 칸 등은 비움
              let nx = null; if (v && !wait) { for (let j = i + 1; j < BOWL_N; j++) if (bowlOpen(cl, j)) { nx = j; break; } }   // 다음 칸으로
              rd(nx != null ? `${k}-${p}-${nx}` : `${k}-${p}-${i}`);
            } }))),
          h('b', { class: 'cz-bowl-cum' }, S.cum[f] != null ? S.cum[f] : ''))),
        h('div', { class: 'cz-bowl-sum' }, h('small', null, '합계'), h('b', null, S.total))));
    }));
}
/* 결과 창의 볼링 부분 */
function bowlBody(c, m, st, rd) {
  return h('div', { class: 'cz-bowl' }, bowlSide(c, 'a', m.a, st.a, rd), bowlSide(c, 'b', m.b, st.b, rd),
    h('p', { class: 'muted cz-bowl-help' }, 'X = 스트라이크 · / = 스페어 · - = 0. 숫자를 적으면 다음 칸으로 넘어가요. 10을 적으면 X, 앞 칸과 합이 10이면 /로 바뀌어요.'));
}
const bowlTotal = (cells) => (cells || []).reduce((a, cl) => a + bowlScore(cl).total, 0);
function resultDialog(c, m, nm, onSave, onDelete) {
  const r = m.res, needWinner = c.format !== 'league' || !c.draw;
  let sa = r && r.sa != null ? r.sa : 0, sb = r && r.sb != null ? r.sb : 0;
  const max = c.scoring === 'sets' ? Math.ceil(c.sets / 2) : 999, goal = c.scoring === 'sets' ? max : c.target || 0;
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' });
  const title = m.name || `${m.r + 1}라운드`;
  const isB = c.scoring === 'bowling';
  const dl = dialog(title, body, foot, isB ? 'wide' : 'mid');
  const done = (res) => { dl.close(); onSave(res); };
  const bst = isB ? { a: ((r && r.bowl && r.bowl.a) || []).map((x) => x.slice()), b: ((r && r.bowl && r.bowl.b) || []).map((x) => x.slice()) } : null;
  const rd = (focusK) => {
    const head = h('div', { class: 'row', style: 'gap:6px;margin-bottom:6px;justify-content:flex-start' }, m.no ? h('span', { class: 'cz-badge' }, `${m.no}경기`) : null, c.courts > 1 && m.court ? h('span', { class: 'cz-badge' }, `${m.court}경기장`) : null);
    if (isB) {
      body.replaceChildren(head, bowlBody(c, m, bst, rd));
      sa = bowlTotal(bst.a.slice(0, bowlPlayers(c, m.a).length)); sb = bowlTotal(bst.b.slice(0, bowlPlayers(c, m.b).length));
      if (sa === sb && needWinner && (sa || sb)) body.append(h('p', { class: 'muted', style: 'text-align:center;color:var(--danger);margin:4px 0 0;font-size:13px' }, `${sa} : ${sb} 동점이에요. 비기면 저장할 수 없어요.`));
      const f = focusK && body.querySelector(`[data-k="${focusK}"]`); if (f) setTimeout(() => f.focus(), 0);
    } else if (c.scoring === 'wdl') {
      body.replaceChildren(head, h('div', { class: 'cz-wdl' },
        h('button', { type: 'button', class: 'cz-opt' + (r && r.w === 'a' ? ' on' : ''), onclick: () => done({ sa: null, sb: null, w: 'a' }) }, h('b', null, nm(m.a)), h('span', null, '승리')),
        needWinner ? null : h('button', { type: 'button', class: 'cz-opt' + (r && r.w === 'd' ? ' on' : ''), onclick: () => done({ sa: null, sb: null, w: 'd' }) }, h('b', null, '무승부'), h('span', null, ' ')),
        h('button', { type: 'button', class: 'cz-opt' + (r && r.w === 'b' ? ' on' : ''), onclick: () => done({ sa: null, sb: null, w: 'b' }) }, h('b', null, nm(m.b)), h('span', null, '승리'))));
    } else {
      const side = (k) => {
        const v = k === 'a' ? sa : sb, o = k === 'a' ? sb : sa, set = (x) => { if (k === 'a') sa = x; else sb = x; rd(); };
        return h('div', { class: 'cz-rside' }, goal ? h('button', { type: 'button', class: 'cz-winbtn' + (v === goal && o < goal ? ' on' : ''), onclick: () => { if (k === 'a') { sa = goal; if (sb >= goal) sb = goal - 1; } else { sb = goal; if (sa >= goal) sa = goal - 1; } rd(); } }, `${nm(m[k])} 승리`) : h('b', { class: 'cz-rnm' }, nm(m[k])),
          stepper(v, 0, max, set, 'big'));
      };
      body.replaceChildren(...[head, h('div', { class: 'cz-rgrid' }, side('a'), h('span', { class: 'cz-colon' }, ':'), side('b')),
        h('p', { class: 'muted', style: 'text-align:center;margin:10px 0 0;font-size:13px' }, c.scoring === 'sets' ? `${c.sets}세트 경기 · ${max}세트 먼저` : c.target ? `목표 ${c.target}점 · '승리' 버튼을 누르면 이긴 쪽에 목표 점수가 들어가요` : ' '),
        sa === sb && needWinner ? h('p', { class: 'muted', style: 'text-align:center;color:var(--danger);margin:4px 0 0;font-size:13px' }, '비기면 저장할 수 없어요. 이긴 쪽 점수를 더 높게 적어 주세요.') : null].filter(Boolean));
    }
    foot.replaceChildren(h('div', { class: 'row', style: 'gap:6px' }, r ? h('button', { class: 'danger', onclick: () => done(null) }, '기록 지우기') : null,
      onDelete ? h('button', { class: 'ghost', title: '이 경기를 일정에서 아예 빼요', onclick: async () => { if (!await uiConfirm('이 경기를 일정에서 삭제할까요? 기록도 함께 지워져요.')) return; dl.close(); onDelete(); } }, '경기 삭제') : null),
      h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), c.scoring === 'wdl' ? null : h('button', { class: 'primary', disabled: sa === sb && needWinner, onclick: () => done({ sa, sb, w: sa > sb ? 'a' : sb > sa ? 'b' : 'd', ...(isB ? { bowl: { a: bst.a.slice(0, bowlPlayers(c, m.a).length), b: bst.b.slice(0, bowlPlayers(c, m.b).length) } } : {}) }) }, '저장')));
  };
  rd();
}
/* 리그 경기 순서 바꾸기: 지금 보이는 순서에서 fromKey를 toKey 자리로 (기록 번호도 함께 옮김) */
function reorderMatch(c, fromKey, toKey, after) {
  const order = arranged(c).map((x) => x.key);
  const i = order.indexOf(fromKey); if (i < 0) return;
  order.splice(i, 1);
  let j = order.indexOf(toKey); if (j < 0) return; if (after) j++;
  order.splice(j, 0, fromKey);
  const old = (k) => Number(k.slice(1)), res = {}, live = {};
  c.matches = order.map((k, n) => { const o = old(k); if (c.res[k]) res['m' + n] = c.res[k]; if (c.live[k]) live['m' + n] = true; return c.matches[o]; });
  c.res = res; c.live = live; c.manualOrder = true;
}
/* ---------- 경기 일정 (날짜 · 교시 · 장소: 모두 안 적어도 됨) ----------
   리그는 경기(c.matches[i])에, 토너먼트는 경기 자리 번호(c.sched['t0-1'] 등)에 적어 둠 */
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDay = (s) => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return `${m}월 ${d}일(${WD[new Date(y, m - 1, d).getDay()]})`; };
const hasSched = (x) => !!(x && (x.date || x.period || x.place));
const schedChips = (x) => [x.date ? h('span', { class: 'cz-badge cz-sch' }, '📅 ' + fmtDay(x.date)) : null, x.period ? h('span', { class: 'cz-badge cz-sch' }, `${x.period}교시`) : null, x.place ? h('span', { class: 'cz-badge cz-sch' }, `📍 ${x.place}`) : null];
const applySched = (m, d) => { const date = d.date || '', period = d.period || 0, place = String(d.place || '').trim(); if (date) m.date = date; else delete m.date; if (period) m.period = period; else delete m.period; if (place) m.place = place; else delete m.place; };
/* 월을 고르면 오늘과 가장 가까운 해로 (12월에 3월을 고르면 다음 해 3월) */
const yearFor = (mo) => { const t = new Date(), y = t.getFullYear(); return [y - 1, y, y + 1].map((yy) => [yy, Math.abs(new Date(yy, mo - 1, 15) - t)]).sort((p, q) => p[1] - q[1])[0][0]; };
/* 일정 한 줄: [ 0월 ] [ 0일(요일) ] [ 0교시 ] [ 장소 ] — 모두 고르지 않아도 됨 */
function schedLine(d) {
  const st = { y: 0, m: 0, dd: 0 };
  if (d.date) { const [y, m, dd] = d.date.split('-').map(Number); Object.assign(st, { y, m, dd }); }
  const wrap = h('div', { class: 'cz-sline' });
  const sync = () => { d.date = st.m && st.dd ? `${st.y}-${String(st.m).padStart(2, '0')}-${String(st.dd).padStart(2, '0')}` : ''; };
  const draw = () => {
    const days = st.m ? new Date(st.y, st.m, 0).getDate() : 31;
    if (st.dd > days) st.dd = days;
    const mSel = h('select', { class: 'cz-sel-m', onchange: (e) => { st.m = Number(e.target.value) || 0; if (st.m) st.y = yearFor(st.m); else st.dd = 0; sync(); draw(); } },
      h('option', { value: 0 }, '-- 월'), Array.from({ length: 12 }, (_, i) => h('option', { value: i + 1, selected: st.m === i + 1 }, `${i + 1}월`)));
    const dSel = h('select', { class: 'cz-sel-d', disabled: !st.m, onchange: (e) => { st.dd = Number(e.target.value) || 0; sync(); draw(); } },
      h('option', { value: 0 }, '-- 일'), Array.from({ length: days }, (_, i) => h('option', { value: i + 1, selected: st.dd === i + 1 }, `${i + 1}일 (${WD[new Date(st.y, st.m - 1, i + 1).getDay()]})`)));
    const pSel = h('select', { class: 'cz-sel-p', onchange: (e) => { d.period = Number(e.target.value) || 0; } },
      h('option', { value: 0 }, '-- 교시'), Array.from({ length: 9 }, (_, i) => h('option', { value: i + 1, selected: d.period === i + 1 }, `${i + 1}교시`)));
    const place = h('input', { class: 'cz-sel-pl', value: d.place || '', maxlength: 20, placeholder: '장소 (예: 체육관)', oninput: (e) => { d.place = e.target.value; } });
    const today = h('button', { type: 'button', class: 'sm ghost', 'data-noic': '1', title: '오늘 날짜로', onclick: () => { const t = new Date(); Object.assign(st, { y: t.getFullYear(), m: t.getMonth() + 1, dd: t.getDate() }); sync(); draw(); } }, '오늘');
    const clr = h('button', { type: 'button', class: 'sm ghost', 'data-noic': '1', title: '일정 비우기', onclick: () => { Object.assign(st, { m: 0, dd: 0 }); d.period = 0; d.place = ''; sync(); draw(); } }, '비우기');
    wrap.replaceChildren(h('span', { class: 'cz-sl-ic' }, '📅'), mSel, dSel, today, pSel, place, clr);
  };
  draw();
  return wrap;
}
/* 일정 저장 대상: 리그는 경기 자체, 토너먼트는 c.sched[자리] */
function schedTarget(c, key) {
  if (c.format === 'league') return c.matches[Number(String(key).slice(1))] || null;
  c.sched = c.sched || {}; return c.sched[key] || (c.sched[key] = {});
}
function setSched(c, key, d) {
  const m = schedTarget(c, key); if (!m) return;
  applySched(m, d);
  if (c.format !== 'league' && !hasSched(m)) delete c.sched[key];
}
/* 경기 카드 모양 창: 위에는 일정 한 줄, 아래에는 [A] VS [B] */
function matchCard(sched, left, right, label) {
  return h('div', { class: 'cz-mcard' }, label ? h('div', { class: 'cz-mcard-l' }, label) : null,
    sched ? h('div', { class: 'cz-mcard-s' }, h('small', null, '일정 (적지 않아도 돼요)'), sched) : null,
    h('div', { class: 'cz-mcard-v' }, left, h('span', { class: 'cz-mcard-vs' }, 'VS'), right));
}
/* 이미 있는 경기의 일정 등록·고치기 */
function schedDialog(c, x, nm, onSave) {
  const cur = c.format === 'league' ? c.matches[Number(String(x.key).slice(1))] : (c.sched || {})[x.key];
  if (c.format === 'league' && !cur) return;
  const d = { date: (cur && cur.date) || '', period: (cur && cur.period) || 0, place: (cur && cur.place) || '' };
  const side = (i) => h('div', { class: 'cz-mcard-t' + (i == null ? ' tbd' : '') }, nm(i));
  const label = `${x.no ? x.no + '경기' : ''}${x.name ? ' · ' + (x.rn && x.name !== '결승' ? `${x.name} ${x.rn}경기` : x.name) : ''}`.replace(/^ · /, '');
  const body = h('div', null, matchCard(schedLine(d), side(x.a), side(x.b), label)), foot = h('div', { class: 'cz-foot-in' }), dl = dialog('경기 일정', body, foot, 'cz-mdlg');
  foot.append(h('button', { class: 'ghost', disabled: !hasSched(cur), onclick: () => { setSched(c, x.key, {}); dl.close(); onSave(); toast('일정을 지웠어요'); } }, '일정 지우기'),
    h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', onclick: () => { setSched(c, x.key, d); dl.close(); onSave(); toast('일정을 저장했어요'); } }, '저장')));
}
/* 리그에 경기 하나를 직접 추가 (지금 보이는 순서는 그대로 두고 맨 뒤에 붙임) */
function addMatch(c, a, b, sch) {
  const order = arranged(c).map((x) => x.key), res = {}, live = {};
  const ms = order.map((k, n) => { const o = Number(k.slice(1)); if (c.res[k]) res['m' + n] = c.res[k]; if (c.live[k]) live['m' + n] = true; return c.matches[o]; });
  const nm = { a, b, r: ms.reduce((mx, m) => Math.max(mx, m.r || 0), 0) + 1 };
  if (sch) applySched(nm, sch);
  ms.push(nm);
  c.matches = ms; c.res = res; c.live = live; c.manualOrder = true;
}
/* 경기 추가: 경기 카드 모양 — 일정 한 줄 + [0반 ▾] VS [0반 ▾] (반·팀·학생을 각각 골라요) */
function addMatchDialog(c, nm, onSave) {
  const d = { a: null, b: null, date: '', period: 0, place: '' };
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' }), dl = dialog('경기 추가', body, foot, 'cz-mdlg');
  const divTag = (i) => (c.split ? ` (${DIVN[divOf(c, i)] || ''})` : '');
  const word = c.unit === 'class' ? '반' : c.unit === 'team' ? '팀' : '학생';
  const sched = c.unit === 'class' ? schedLine(d) : null;   // 반대항만 일정. 일정 줄은 한 번만 만들어 입력하던 값이 남게
  const pick = (k) => {
    const other = k === 'a' ? 'b' : 'a';
    const ok = (i) => i !== d[other] && (!c.split || d[other] == null || divOf(c, i) === divOf(c, d[other]));
    return h('select', { class: 'cz-mcard-sel' + (d[k] != null ? ' on' : ''), onchange: (e) => { d[k] = e.target.value === '' ? null : Number(e.target.value); rd(); } },
      h('option', { value: '' }, `${word} 고르기`),
      c.entrants.map((_, i) => h('option', { value: i, selected: d[k] === i, disabled: !ok(i) }, nm(i) + divTag(i))));
  };
  const rd = () => {
    body.replaceChildren(matchCard(sched, pick('a'), pick('b')));
    const ready = d.a != null && d.b != null;
    foot.replaceChildren(h('div', { class: 'muted' }, ready ? `${nm(d.a)} VS ${nm(d.b)} 경기를 맨 뒤에 추가해요` : `양쪽에서 ${word}을(를) 하나씩 골라 주세요`),
      h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', disabled: !ready, onclick: () => { addMatch(c, d.a, d.b, sched ? d : null); dl.close(); onSave(); toast('경기를 추가했어요'); } }, '추가')));
  };
  rd();
}
/* 리그 경기 하나를 일정에서 빼기 (기록 번호를 다시 맞춤) */
function deleteMatch(c, key) {
  const idx = Number(String(key).slice(1)); if (!(idx >= 0) || !c.matches[idx]) return;
  const res = {}, live = {};
  c.matches.forEach((m, j) => { if (j === idx) return; const nk = 'm' + (j < idx ? j : j - 1); if (c.res['m' + j]) res[nk] = c.res['m' + j]; if (c.live['m' + j]) live[nk] = true; });
  c.matches.splice(idx, 1); c.res = res; c.live = live;
}
/* 결과 적용 (토너먼트는 이 경기에 달린 다음 라운드 기록 정리) */
function applyRes(c, m, res) {
  const old = c.res[m.key];
  if (res) c.res[m.key] = res; else delete c.res[m.key];
  if (c.format !== 'league' && !m.third && (!res || !old || old.w !== res.w)) {
    const P = m.div || '', R = Math.round(Math.log2(slotsOf(c, m.div).length));
    for (let rr = m.r + 1; rr < R; rr++) delete c.res[`${P}t${rr}-${m.i >> (rr - m.r)}`];
    delete c.res[P + 'third'];
  }
  delete c.live[m.key];
}

/* ---------- 대회 한 개 ---------- */
function compView(c, redraw) {
  if (c.format === 'bw') return bwView(c, redraw);
  const isL = c.format === 'league', out = c.out, big = c.big, live = c.live;
  const nm = (i) => (i != null && c.entrants[i] ? c.entrants[i].name : '미정');
  const list = allGames(c), shown = C.pend ? list.filter((x) => !x.res) : list;
  const canSched = c.unit === 'class', sortMode = canSched ? (C.sort || 'order') : 'order', sortOn = sortMode !== 'order';   // 반대항(리그·토너먼트): 경기마다 일정 등록 + 날짜순 보기
  const total = list.length, played = list.filter((x) => x.res).length, pct = total ? Math.round(played / total * 100) : 0;
  const brs = isL ? [] : brackets(c), br = brs[0] || null, champ = !isL && brs.length === 1 && br.final.w != null ? nm(br.final.w) : null;
  const upd = () => { save(c); redraw(); };
  const open = (x) => { if (x.a != null && x.b != null && !x.bye) resultDialog(c, x, nm, (res) => { applyRes(c, x, res); upd(); }, isL ? () => { deleteMatch(c, x.key); upd(); toast('경기를 삭제했어요'); } : null); };
  const toggle = (kind, i) => {
    if (c[kind][i]) delete c[kind][i]; else c[kind][i] = true;
    if (kind === 'big' && !isL && !tSplit(c) && !Object.keys(c.res).length) c.slots = makeSlots(arrangeIds(seedOrder(c.slots), c.big));
    upd();
  };
  // 참가자 메뉴 (불참 · 빅매치 · 팀 수정)
  const menu = (e, i) => {
    e.stopPropagation(); document.querySelectorAll('.cz-pop').forEach((p) => p.remove());
    const pop = h('div', { class: 'cz-pop', style: `left:${Math.min(e.clientX, innerWidth - 220)}px;top:${e.clientY + 6}px` }, h('b', null, nm(i)),
      h('div', { class: 'cz-pop-btns' },
        h('button', { type: 'button', class: 'cz-flag out' + (out[i] ? ' on' : ''), onclick: () => { pop.remove(); toggle('out', i); } }, '🚫 불참'),
        h('button', { type: 'button', class: 'cz-flag big' + (big[i] ? ' on' : ''), onclick: () => { pop.remove(); toggle('big', i); } }, '🔥 빅매치'),
        c.unit === 'team' ? h('button', { type: 'button', class: 'cz-flag', onclick: () => { pop.remove(); teamEdit(c, upd); } }, '✏️ 팀 수정') : null));
    document.body.append(pop);
    setTimeout(() => document.addEventListener('pointerdown', function f(ev) { if (!pop.contains(ev.target)) { pop.remove(); document.removeEventListener('pointerdown', f); } }), 0);
  };
  const shuffleIt = () => {
    if (isL && c.split) { c.manualOrder = false; const perm = c.entrants.map((_, i) => i); ['m', 'f'].forEach((dv) => { const ids = perm.filter((i) => divOf(c, i) === dv), sh = shuffle(ids); ids.forEach((i, k) => { perm[i] = sh[k]; }); }); c.matches = splitMatches(c).map((m) => ({ ...m, a: perm[m.a], b: perm[m.b] })); }
    else if (isL) { c.manualOrder = false; const perm = shuffle(c.entrants.map((_, i) => i)); c.matches = leagueMatches(c.entrants.length, c.legs).map((m) => ({ ...m, a: perm[m.a], b: perm[m.b] })); }
    else if (tSplit(c)) c.dslots = tDivSlots(c, true);
    else c.slots = makeSlots(arrangeIds(shuffle(c.entrants.map((_, i) => i)), big));
    upd(); toast('대진을 다시 짰어요'); };

  // 머리 카드
  const head = h('section', { class: 'card cz-det' },
    h('div', { class: 'cz-dtop' },
      h('div', { class: 'cz-dnm' }, h('h3', null, c.name), h('span', { class: 'muted' }, `${played} / ${total}경기`)),
      h('div', { class: 'cz-meta' },
        h('span', { class: 'cz-badge' }, isL ? (c.legs === 2 ? '리그 · 두 번씩' : '리그') : '토너먼트'), h('span', { class: 'cz-badge' }, UNIT[c.unit]),
        h('span', { class: 'cz-badge' }, SCORING.find((x) => x[0] === c.scoring)[1] + (c.target ? ` · ${c.target}점` : c.scoring === 'sets' ? ` · ${c.sets}세트` : '')),
        isL ? h('span', { class: 'cz-badge' }, `승점 ${c.pts.w}${c.draw ? '·' + c.pts.d : ''}·${c.pts.l}`) : null, h('span', { class: 'cz-badge' }, `경기장 ${c.courts}`),
        h('button', { class: 'sm primary', title: '비밀번호를 넣으면 경기 기록만 할 수 있는 화면이 열려요', onclick: () => recEnter(c.id, redraw) }, '📝 기록 모드'),
        !isL ? h('button', { class: 'sm cz-bmode', 'data-noic': '1', title: '대진표를 가로로 볼지 세로로 볼지 바꿔요', onclick: () => { C.bmode = C.bmode === 'h' ? 'v' : 'h'; saveView(); redraw(); } }, C.bmode === 'h' ? '⇄ 가로' : '⇅ 세로') : null,
        !played ? h('button', { class: 'sm', title: isL ? '경기 순서를 무작위로 다시 짜요' : '대진을 무작위로 다시 짜요', onclick: shuffleIt }, '🔀 대진표 섞기') : null,
        h('button', { class: 'sm', onclick: () => editDialog(c, upd) }, '⚙ 설정'),
        h('button', { class: 'sm', disabled: !played, onclick: async () => { if (!await uiConfirm('경기 기록을 모두 지울까요? 대진과 참가자는 그대로 두고 결과만 지워요.')) return; c.res = {}; c.live = {}; upd(); } }, '기록 초기화'),
        h('button', { class: 'sm has-ic ic-only', 'data-noic': '1', title: '대회 삭제', onclick: async () => {
          if (!await uiTypeConfirm('대회 삭제', `'${c.name}' 대회를 완전히 삭제해요.\n참가자·대진표·경기 기록이 모두 지워지고 되돌릴 수 없어요.`, '삭제')) return;
          C.deleted.add(c.id); C.index.list = C.index.list.filter((q) => q.id !== c.id); delete C.cache[c.id]; C.cur = null;
          try { await APP.kvDel(keyOf(c.id)); await putIndex(); toast('대회를 삭제했어요'); } catch (e) { toast(errMsg(e), true); }
          redraw();
        } }, APP.icon('trash'), '대회 삭제'),
        h('button', { class: 'sm', title: '보관함에 넣기', onclick: async () => { if (!await uiConfirm(`'${c.name}' 대회를 보관함으로 보낼까요? 기록은 그대로 남고, 보관함에서 다시 꺼내거나 삭제할 수 있어요.`)) return; c.archived = true; C.cur = null; saveNow(c).then(redraw); } }, '보관함에 넣기'))),
    h('div', { class: 'cz-prog' }, bar(pct, icOf(c)), h('b', { class: 'cz-pct' }, pct + '%'), champ ? h('span', { class: 'cz-champ' }, `🏆 우승 ${champ}`) : null));

  // 참가자 카드
  // 이름순(1팀, 2팀, … 10팀)으로 정렬하고, 남녀 따로 하는 대회는 남자부·여자부로 나눠서 보여 줌 (대진·기록 번호는 그대로)
  const entOrder = (ids) => ids.slice().sort((x, y) => {
    const a = c.entrants[x], b = c.entrants[y], na = parseInt(a.sub, 10), nb = parseInt(b.sub, 10);
    if (c.unit === 'individual' && !isNaN(na) && !isNaN(nb)) return na - nb;
    return String(a.name).localeCompare(String(b.name), 'ko', { numeric: true }) || x - y;
  });
  const entBtn = (i) => { const e = c.entrants[i]; return h('button', { type: 'button', class: 'cz-ent' + (out[i] ? ' out' : '') + (big[i] ? ' big' : ''), onclick: (ev) => menu(ev, i) },
    big[i] ? h('span', { class: 'fire' }, '🔥') : null, e.sub ? h('small', null, e.sub) : null, h('b', null, e.name),
    c.unit === 'team' && e.members.length ? h('span', { class: 'cz-mems' }, e.members.map(stu).filter(Boolean).map((s) => h('i', { class: gcls(s.gender) }, s.name))) : null); };
  const entGroups = c.split ? ['m', 'f'].map((dv) => [dv, entOrder(c.entrants.map((_, i) => i).filter((i) => divOf(c, i) === dv))]).filter((g) => g[1].length) : [['', entOrder(c.entrants.map((_, i) => i))]];
  const ent = isL && c.unit === 'individual' ? null : h('section', { class: 'card cz-entcard' }, h('div', { class: 'cz-ch' }, h('b', null, '참가자'), h('span', { class: 'muted' }, c.entrants.length)),
    entGroups.map(([dv, ids]) => h('div', { class: 'cz-entgrp' }, dv ? h('div', { class: 'cz-entdv' }, h('span', { class: 'cz-badge dv-' + dv }, DIVN[dv]), h('span', { class: 'muted' }, ids.length)) : null,
      h('div', { class: 'cz-ents' + (c.unit === 'team' ? ' team' : '') }, ids.map(entBtn)))),
    h('p', { class: 'muted', style: 'font-size:12px;margin:8px 0 0' }, '이름을 누르면 오늘 불참이나 빅매치를 정할 수 있어요.'));

  // 경기 한 줄
  const schedBtn = (x) => h('button', { type: 'button', class: 'cz-schedbtn' + (x.date || x.period || x.place ? ' on' : ''), title: x.date || x.period || x.place ? '일정 고치기' : '일정 등록 (날짜·교시·장소)', onclick: (e) => { e.stopPropagation(); schedDialog(c, x, nm, upd); } }, x.date || x.period || x.place ? '✏️' : '📅 일정 등록');
  const mrow = (x, cvm) => {
    const lv = live[x.key] && !x.res, ho = !x.res && (out[x.a] || out[x.b]);
    const pill = h('span', { class: 'cz-live' + (lv ? ' on' : ''), title: '지금 경기 중이면 눌러서 표시해요', onclick: (e) => { e.stopPropagation(); if (live[x.key]) delete live[x.key]; else live[x.key] = true; upd(); } }, `${x.no}경기`);
    const side = (k) => h('b', { class: 'cz-m' + k + (x.res && x.res.w === k ? ' win' : '') + (out[x[k]] ? ' out' : '') }, nm(x[k]), memEl(c, x[k]));
    const grip = !cvm && isL && !sortOn ? h('span', { class: 'cz-grip', title: '끌어서 경기 순서 바꾸기', onclick: (e) => e.stopPropagation() }, '⠿') : null;
    if (grip) grip.addEventListener('pointerdown', (e) => dragRow(e, x.key));
    return h('div', { class: 'cz-mrow' + (x.res ? ' done' : '') + (cvm ? ' cv' : '') + (grip ? ' dg' : '') + (x.bigm ? ' bigm' : '') + (lv ? ' live' : '') + (ho ? ' hasout' : ''), 'data-key': x.key, onclick: () => open(x) },
      grip, cvm ? h('span', { class: 'cz-mtop' }, pill, x.bigm ? h('span', { class: 'cz-bigtag' }, '🔥 빅매치') : null, ...(canSched ? [...schedChips(x), schedBtn(x)] : []))
        : h('span', { class: 'cz-mmeta' }, pill, x.div ? h('span', { class: 'cz-badge dv-' + x.div }, DIVN[x.div]) : null, x.bigm ? h('span', { class: 'cz-bigtag' }, '🔥 빅매치') : h('span', { class: 'cz-badge' }, isL ? `${x.r + 1}R` : x.rn && x.name !== '결승' ? `${x.name} ${x.rn}` : x.name), c.courts > 1 ? h('span', { class: 'cz-badge' }, `${x.court}경기장`) : null, ...(canSched ? [...schedChips(x), schedBtn(x)] : [])),
      side('a'), h('span', { class: 'cz-msc' + (x.res ? '' : ' vs') }, scText(c, x.res)), side('b'));
  };

  /* 경기 순서 끌어서 바꾸기 (리그, 한 줄 보기) */
  const dragRow = (e, key) => {
    e.preventDefault(); e.stopPropagation();
    const listEl = e.target.closest('.cz-mlist'); if (!listEl) return;
    const rowsEl = [...listEl.querySelectorAll('.cz-mrow')], me = rowsEl.find((r) => r.dataset.key === key); if (!me) return;
    const rects = rowsEl.map((r) => r.getBoundingClientRect()), from = rowsEl.indexOf(me), y0 = e.clientY, hgt = rects[from].height + 6;
    let to = from;
    me.classList.add('drag'); e.target.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const dy = ev.clientY - y0; me.style.transform = `translateY(${dy}px)`;
      if (ev.clientY > innerHeight - 60) scrollBy(0, 12); else if (ev.clientY < 60) scrollBy(0, -12);
      to = Math.max(0, Math.min(rowsEl.length - 1, Math.round(from + dy / hgt)));
      rowsEl.forEach((r, j) => { if (r === me) return; r.style.transform = from < to && j > from && j <= to ? `translateY(${-hgt}px)` : to < from && j >= to && j < from ? `translateY(${hgt}px)` : ''; });
    };
    const up = () => {
      e.target.removeEventListener('pointermove', mv); e.target.removeEventListener('pointerup', up); e.target.removeEventListener('pointercancel', up);
      rowsEl.forEach((r) => { r.style.transform = ''; r.classList.remove('drag'); });
      if (to !== from) { reorderMatch(c, key, rowsEl[to].dataset.key, to > from); upd(); }
    };
    e.target.addEventListener('pointermove', mv); e.target.addEventListener('pointerup', up); e.target.addEventListener('pointercancel', up);
  };
  /* 경기 일정 카드: 반대항이면 날짜순(빠른순·늦은순) 정렬 — 앞으로 할 경기가 위, 지난 경기(결과가 있거나 날짜가 지난 경기)는 맨 아래 */
  const schedCard = () => {
    let up = [], past = [];
    if (sortOn) {
      const today = ymd(new Date()), dir = sortMode === 'desc' ? -1 : 1;
      const cmp = (p, q) => { const dp = p.date || '', dq = q.date || ''; if (!dp !== !dq) return dp ? -1 : 1; if (dp !== dq) return (dp < dq ? -1 : 1) * dir; const pp = p.period || 0, pq = q.period || 0; if (!pp !== !pq) return pp ? -1 : 1; if (pp !== pq) return (pp - pq) * dir; return p.no - q.no; };
      const isPast = (x) => !!x.res || (!!x.date && x.date < today);
      up = shown.filter((x) => !isPast(x)).sort(cmp); past = shown.filter(isPast).sort(cmp);
    }
    const view = sortOn ? [...up, ...past] : shown;
    const useCv = isL && C.cv && c.courts > 1;
    return h('section', { class: 'card' }, h('div', { class: 'cz-ch' }, h('b', null, '경기 일정'),
      h('div', { class: 'cz-btns' }, isL ? h('button', { class: 'sm', title: '선택한 두 참가자의 경기를 일정 맨 뒤에 추가해요', onclick: () => addMatchDialog(c, nm, upd) }, '＋ 경기 추가') : null,
        canSched ? seg(sortMode, [['order', isL ? '대진 순' : '경기 순'], ['asc', '날짜 ↑ 빠른순'], ['desc', '날짜 ↓ 늦은순']], (v) => { C.sort = v; saveView(); redraw(); }) : null,
        seg(C.pend ? 'p' : 'a', [['a', '모든 경기'], ['p', '예정 경기']], (v) => { C.pend = v === 'p'; saveView(); redraw(); }),
        isL && c.courts > 1 ? seg(C.cv ? 'c' : 'a', [['a', '한 줄 보기'], ['c', '경기장 보기']], (v) => { C.cv = v === 'c'; saveView(); redraw(); }) : null)),
      canSched && !list.some(hasSched) ? h('div', { class: 'cz-schtip' }, '경기마다 "📅 일정 등록"을 눌러 날짜·교시·장소를 적어 두면 날짜순으로 볼 수 있어요.') : null,
      !shown.length ? h('div', { class: 'muted', style: 'padding:16px;text-align:center' }, '남은 경기가 없어요.')
        : useCv ? h('div', { class: 'cz-courts', style: `--cn:${c.courts}` }, Array.from({ length: c.courts }, (_, i) => h('div', { class: 'cz-court' }, h('b', { class: 'cz-court-h' }, `${i + 1}경기장`), view.filter((x) => x.court === i + 1).map((x) => mrow(x, true)))))
          : h('div', { class: 'cz-mlist' }, sortOn ? [...up.map((x) => mrow(x, false)), past.length ? h('div', { class: 'cz-pastdiv' }, `지난 경기 ${past.length}개`) : null, ...past.map((x) => mrow(x, false))] : shown.map((x) => mrow(x, false))));
  };
  let main;
  if (isL) {
    const showFA = c.scoring !== 'wdl';
    const rankTbl = (dv) => { const rows = standings(c, dv); return [h('div', { class: 'cz-ch' }, h('b', null, dv ? `${DIVN[dv]} 순위표` : '순위표')),
      h('div', { class: 'cz-scroll' }, h('table', { class: 'cz-rank' },
        h('thead', null, h('tr', null, ['순위', '참가자', '경기', '승', ...(c.draw ? ['무'] : []), '패', ...(showFA ? ['득', '실', '차'] : []), '승점'].map((t, k) => h('th', { class: k === 1 ? 'l' : '' }, t)))),
        h('tbody', null, rows.map((r) => h('tr', { class: r.rank === 1 && r.p > 0 ? 'top' : '' }, h('td', null, r.rank),
          h('td', { class: 'l' }, h('button', { type: 'button', class: 'cz-rk' + (out[r.i] ? ' out' : ''), onclick: (e) => menu(e, r.i) }, nm(r.i), big[r.i] ? ' 🔥' : '', memEl(c, r.i))),
          h('td', null, r.p), h('td', null, r.w), c.draw ? h('td', null, r.d) : null, h('td', null, r.l), ...(showFA ? [h('td', null, r.f), h('td', null, r.a), h('td', null, (r.diff > 0 ? '+' : '') + r.diff)] : []), h('td', { class: 'pts' }, r.pts))))))]; };
    const rankCard = h('section', { class: 'card' }, ...(c.split ? [...rankTbl('m'), h('div', { style: 'height:16px' }), ...rankTbl('f')] : rankTbl('')),
      h('p', { class: 'muted', style: 'font-size:12px;margin:10px 0 0;line-height:1.6' }, `승점이 같으면 ${c.scoring === 'wdl' ? '승자승 → 승수' : c.tie === 'h2h' ? '승자승 → 득실차 → 다득점' : '득실차 → 다득점 → 승자승'} 순이에요.`, h('br'), '이름을 누르면 오늘 불참이나 빅매치를 정할 수 있어요.'));
    const sched = schedCard();
    main = h('div', { class: 'cz-cols' }, rankCard, sched);
  } else {
    const onSwap = (dv) => (a, b) => {
      const t = slotsOf(c, dv).slice(); [t[a], t[b]] = [t[b], t[a]];
      for (let i = 0; i < t.length; i += 2) if (t[i] == null && t[i + 1] == null) return toast('한 경기의 두 자리가 모두 부전승이 될 수는 없어요', true);
      if (dv) c.dslots[dv] = t; else c.slots = t;
      Object.keys(c.live || {}).forEach((k) => { if (k.startsWith((dv || '') + 't0-')) delete c.live[k]; }); upd(); toast('자리를 바꿨어요');
    };
    const bb = brs.find((b) => b.byes);
    const preToggle = bb && bb.rounds.length >= 2 ? (() => { const T = prelimText(bb.rounds[0].length * 2 - bb.byes);
      return h('div', { class: 'cz-pretg' }, h('span', { class: 'muted' }, '대진 크기'), seg(bb.prelim ? 'pre' : 'full', [['full', T.full], ['pre', T.pre]], (v) => { c.prelim = v === 'pre'; upd(); }),
        h('small', { class: 'muted' }, '경기 짝은 그대로고 보이는 모양만 바뀌어서, 기록이 있어도 바꿀 수 있어요')); })() : null;
    main = h('div', { class: 'cz-brs' }, preToggle, brs.map((b, k) => h('section', { class: 'card' },
      h('div', { class: 'cz-ch' }, h('b', null, b.dv ? h('span', { class: 'cz-badge dv-' + b.dv, style: 'margin-right:6px;font-size:15px' }, DIVN[b.dv]) : null, '대진표', b.dv && b.final.w != null ? h('span', { class: 'cz-champtag', style: 'margin-left:8px' }, `우승 · ${nm(b.final.w)}`) : null),
        k === 0 ? h('span', { class: 'muted cz-draghint' }, b.prelim ? '예선 경기의 이름을 끌어서 다른 자리에 놓으면 서로 바뀌어요 (부전승 칸을 옮기려면 위에서 16강부터 보기로 바꿔요)' : '첫 경기의 이름(또는 부전승 칸)을 끌어서 다른 자리에 놓으면 서로 바뀌어요 · 휴대폰은 길게 누른 뒤 끌기') : null),
      hScroll(bracketEl(c, b, nm, open, null, onSwap(b.dv))))), canSched ? schedCard() : null);
  }
  let top = ent;
  if (!isL) {
    const showFA = c.scoring !== 'wdl';
    const tbl = (b) => { const rows = tourStandings(c, b); return [h('div', { class: 'cz-ch' }, h('b', null, b.dv ? `${DIVN[b.dv]} 순위표` : '순위표')),
      h('div', { class: 'cz-scroll' }, h('table', { class: 'cz-rank' },
        h('thead', null, h('tr', null, ['순위', '참가자', '경기', '승', '패', ...(showFA ? ['득', '실', '차'] : []), '성적'].map((t, k) => h('th', { class: k === 1 ? 'l' : '' }, t)))),
        h('tbody', null, rows.map((r) => h('tr', { class: r.rank === 1 ? 'top' : '' }, h('td', null, r.rank == null ? '-' : r.rank),
          h('td', { class: 'l' }, h('button', { type: 'button', class: 'cz-rk' + (out[r.i] ? ' out' : ''), onclick: (e) => menu(e, r.i) }, nm(r.i), big[r.i] ? ' 🔥' : '', memEl(c, r.i))),
          h('td', null, r.p), h('td', null, r.w), h('td', null, r.l), ...(showFA ? [h('td', null, r.f), h('td', null, r.a), h('td', null, (r.diff > 0 ? '+' : '') + r.diff)] : []),
          h('td', { class: 'pts' }, r.label))))))]; };
    const rankT = h('section', { class: 'card cz-rankcard' }, ...brs.flatMap((b, k) => [k ? h('div', { style: 'height:16px' }) : null, ...tbl(b)]),
      h('p', { class: 'muted', style: 'font-size:12px;margin:10px 0 0;line-height:1.6' }, '진 경기의 라운드로 순위가 정해져요. 같은 라운드에서 진 팀은 같은 순위예요.', h('br'), '아직 지지 않은 팀은 "진행 중"이에요.'));
    top = h('div', { class: 'cz-tcols' }, ent, rankT);
  }
  return h('div', { class: 'cz-view' }, head, top, main);
}
/* 토너먼트 경기 상자 */
function bmBox(c, x, nm, open) {
  const out = c.out, big = c.big, r = x.res;
  const slot = (k) => (x.r === 0 && !x.third ? x.i * 2 + k : null);
  const line = (id, w, s, k) => h('div', { class: 'cz-bl' + (w ? ' win' : '') + (id == null ? ' tbd' : '') + (id != null && out[id] ? ' out' : ''), 'data-slot': slot(k) }, h('span', null, id != null ? nm(id) : x.bye ? '부전승' : '미정', id != null && big[id] ? ' 🔥' : '', id != null ? memEl(c, id) : null), s != null && s !== '' ? h('b', null, s) : null);
  const sv = (k) => (!r ? null : c.scoring === 'wdl' ? (r.w === k ? '승' : '') : k === 'a' ? r.sa : r.sb);
  return h('button', { type: 'button', class: 'cz-bm' + (x.bye ? ' bye' : '') + (x.a != null && x.b != null && !x.bye ? ' play' : '') + (r ? ' done' : ''), 'data-key': x.key, onclick: () => open(x) },
    x.no ? h('small', null, (x.rn ? (x.name === '결승' ? '결승' : `${x.name} ${x.rn}경기`) : `${x.no}경기`) + (c.courts > 1 && x.court ? ` · ${x.court}경기장` : '')) : null,
    c.unit === 'class' && hasSched(x) ? h('small', { class: 'cz-bsch' }, [x.date ? fmtDay(x.date) : '', x.period ? x.period + '교시' : '', x.place || ''].filter(Boolean).join(' · ')) : null,
    line(x.a, r ? r.w === 'a' : x.bye && x.a != null, sv('a'), 0), line(x.b, r ? r.w === 'b' : x.bye && x.b != null, sv('b'), 1));
}
/* 대진표: 상자를 놓고 선은 SVG로 이어요 (이긴 쪽 선은 색) */
function bracketEl(c, br, nm, open, force, onSwap) {
  const vert = force ? force === 'v' : C.bmode === 'v';
  const wrap = h('div', { class: 'cz-br ' + (vert ? 'v' : 'h') + (force ? ' big' : '') });
  // 3·4위전 카드는 준결승 두 경기 사이에 놓음 (선으로 잇지 않음)
  const semi = br.third && br.rounds.length >= 2 ? br.rounds.length - 2 : -1;
  const cols = br.rounds.map((ms, r) => h('div', { class: 'cz-bcol' }, h('span', { class: 'cz-bname' }, ms[0].name), h('div', { class: 'cz-bms' + (r === semi ? ' has-third' : '') },
    ms.map((x) => h('div', { class: 'cz-bcell' + (br.prelim && r === 0 && x.bye ? ' ghost' : '') }, bmBox(c, x, nm, open), r === br.rounds.length - 1 && x.w != null ? h('span', { class: 'cz-champtag' }, `우승 · ${nm(x.w)}`) : null)),
    r === semi ? h('div', { class: 'cz-bthird' }, h('span', { class: 'cz-bname' }, '3·4위전'), bmBox(c, br.third, nm, open)) : null)));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'cz-blines');
  wrap.append(svg, ...cols);
  const draw = () => {
    if (!wrap.isConnected) return;
    // 3·4위전 카드는 다른 경기 카드와 같은 크기로 맞춤
    const th = wrap.querySelector('.cz-bthird .cz-bm'), ref = wrap.querySelector('.cz-bcell .cz-bm');
    if (th && ref) { th.style.maxWidth = 'none'; th.style.width = ''; const rw = ref.getBoundingClientRect().width; if (rw) th.style.width = rw + 'px'; }
    svg.setAttribute('width', 0); svg.setAttribute('height', 0);   // 선 그림이 자리 크기를 붙잡지 않게 먼저 줄임
    const W = wrap.scrollWidth, H = wrap.scrollHeight, o = wrap.getBoundingClientRect();
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.replaceChildren();
    const box = (k) => { const el = wrap.querySelector(`.cz-bm[data-key="${k}"]`); if (!el) return null; const b = el.getBoundingClientRect(); return { l: b.left - o.left + wrap.scrollLeft, t: b.top - o.top + wrap.scrollTop, w: b.width, h: b.height }; };
    for (let r = 1; r < br.rounds.length; r++) br.rounds[r].forEach((m) => {
      const to = box(m.key); if (!to) return;
      [0, 1].forEach((s) => {
        const src = br.rounds[r - 1][m.i * 2 + s]; if (br.prelim && r === 1 && src.bye) return;   // 예선 모드: 부전승은 바로 8강 자리에 (선 없음)
        const f = box(src.key); if (!f) return;
        const win = src.w != null && !!src.res;
        let d;
        if (vert) { const x1 = f.l + f.w / 2, y1 = f.t + f.h, x2 = to.l + to.w / 2, y2 = to.t, my = (y1 + y2) / 2; d = `M${x1},${y1} V${my} H${x2} V${y2}`; }
        else { const x1 = f.l + f.w, y1 = f.t + f.h / 2, x2 = to.l, y2 = to.t + to.h / 2, mx = (x1 + x2) / 2; d = `M${x1},${y1} H${mx} V${y2} H${x2}`; }
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); p.setAttribute('class', win ? 'win' : '');
        svg.append(p);
      });
    });
  };
  requestAnimationFrame(() => requestAnimationFrame(draw));
  window.addEventListener('resize', function f() { if (!wrap.isConnected) return window.removeEventListener('resize', f); draw(); });
  if (onSwap) slotDrag(wrap, c, onSwap, br.dv);
  return wrap;
}
/* 넓은 대진표: 가로 스크롤 막대를 화면 맨 아래에 붙여 둠 (대진표 끝까지 내려가지 않아도 됨) */
function hScroll(inner) {
  const sc = h('div', { class: 'cz-hs' }, inner), fill = h('div'), bar = h('div', { class: 'cz-hbar' }, fill);
  sc.addEventListener('scroll', () => { if (Math.abs(bar.scrollLeft - sc.scrollLeft) > 1) bar.scrollLeft = sc.scrollLeft; });
  bar.addEventListener('scroll', () => { if (Math.abs(sc.scrollLeft - bar.scrollLeft) > 1) sc.scrollLeft = bar.scrollLeft; });
  const fit = () => { fill.style.width = sc.scrollWidth + 'px'; bar.style.display = sc.scrollWidth > sc.clientWidth + 2 ? '' : 'none'; };
  if (window.ResizeObserver) { const ro = new ResizeObserver(fit); ro.observe(sc); ro.observe(inner); }
  requestAnimationFrame(() => requestAnimationFrame(fit));
  return h('div', { class: 'cz-hwrap' }, sc, bar);
}
/* 첫 경기 자리 끌어서 바꾸기 (마우스: 바로 끌기 / 터치: 길게 누른 뒤 끌기). 결과가 있는 경기 줄기는 잠김 */
function slotDrag(wrap, c, onSwap, dv) {
  const P = dv || '', SN = slotsOf(c, dv).length;
  const locked = (k) => { let i = k >> 1; for (let r = 0; (SN >> (r + 1)) >= 1; r++, i >>= 1) if (c.res[`${P}t${r}-${i}`]) return true; return false; };
  wrap.querySelectorAll('.cz-bl[data-slot]').forEach((el) => el.classList.toggle('dragok', !locked(+el.dataset.slot)));
  let st = null, noClick = 0;
  const clear = () => { if (!st) return; clearTimeout(st.timer); if (st.ghost) st.ghost.remove(); wrap.querySelectorAll('.drop-on, .drag-src').forEach((e) => e.classList.remove('drop-on', 'drag-src')); document.body.classList.remove('cz-dragging'); st = null; };
  const target = (x, y) => { const el = document.elementFromPoint(x, y), t = el && el.closest && el.closest('.cz-bl[data-slot]'); return t && wrap.contains(t) && !locked(+t.dataset.slot) ? t : null; };
  const move = (x, y) => {
    st.x = x; st.y = y; if (!st.on) return;
    st.ghost.style.left = x + 'px'; st.ghost.style.top = y + 'px';
    wrap.querySelectorAll('.drop-on').forEach((e) => e.classList.remove('drop-on'));
    const t = target(x, y); if (t && t !== st.src) t.classList.add('drop-on');
  };
  const begin = () => {
    st.on = true; st.src.classList.add('drag-src');
    const g = st.src.cloneNode(true); g.className = 'cz-bl cz-ghost'; g.style.width = st.src.offsetWidth + 'px';
    document.body.append(g); st.ghost = g; document.body.classList.add('cz-dragging'); move(st.x, st.y);
    try { if (navigator.vibrate) navigator.vibrate(20); } catch (e) { /* 없음 */ }
  };
  wrap.addEventListener('pointerdown', (e) => {
    const src = e.target.closest('.cz-bl[data-slot]'); if (!src || e.button) return;
    const k = +src.dataset.slot; if (locked(k)) return;
    clear(); st = { src, k, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, on: false, mouse: e.pointerType === 'mouse' };
    if (!st.mouse) st.timer = setTimeout(() => { if (st) begin(); }, 380);
  });
  const pm = (e) => {
    if (!wrap.isConnected) return off();
    if (!st) return;
    if (!st.on) { const d = Math.hypot(e.clientX - st.sx, e.clientY - st.sy); if (st.mouse && d > 6) begin(); else if (!st.mouse && d > 10) return clear(); }
    move(e.clientX, e.clientY);
  };
  const pu = (e) => {
    if (!st) return;
    if (st.on) {
      const t = target(e.clientX, e.clientY), a = st.k; noClick = Date.now(); clear();
      if (t && +t.dataset.slot !== a) onSwap(a, +t.dataset.slot);
    } else clear();
  };
  const tm = (e) => { if (st && st.on) e.preventDefault(); };
  const off = () => { window.removeEventListener('pointermove', pm); window.removeEventListener('pointerup', pu); window.removeEventListener('pointercancel', clear); window.removeEventListener('touchmove', tm); };
  window.addEventListener('pointermove', pm); window.addEventListener('pointerup', pu); window.addEventListener('pointercancel', clear);
  window.addEventListener('touchmove', tm, { passive: false });
  wrap.addEventListener('click', (e) => { if (Date.now() - noClick < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  wrap.addEventListener('contextmenu', (e) => { if (e.target.closest('.cz-bl.dragok')) e.preventDefault(); });
}
/* 팀 수정 */
function teamEdit(c, onDone) {
  const T = { teams: c.entrants.map((e) => ({ id: e.id, name: e.name, members: (e.members || []).slice() })), pool: [], gmode: 'equal', pick: null };
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' });
  const dl = dialog('팀 수정', body, foot, 'wide');
  const rd = () => {
    body.replaceChildren(teamBoard(T, rd, true), h('p', { class: 'cz-note' }, '팀 수는 대진이 이미 만들어져 있어서 바꿀 수 없어요. 경기 기록은 그대로예요.' + (T.pool.length ? ` 미배정 ${T.pool.length}명은 대회에서 빠져요.` : '')));
    foot.replaceChildren(h('div'), h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: dl.close }, '취소'), h('button', { class: 'primary', onclick: () => {
      c.entrants = c.entrants.map((e) => { const t = T.teams.find((y) => y.id === e.id); return t ? { ...e, name: (t.name || '').trim() || e.name, members: t.members } : e; });
      dl.close(); onDone();
    } }, '저장')));
  };
  rd();
}
/* 보관함 */
function archiveBox(redraw) {
  const body = h('div'), foot = h('div', { class: 'cz-foot-in' });
  const dl = dialog('대회 보관함', body, foot, 'mid');
  const rd = () => {
    const kept = C.index.list.filter((x) => x.archived);
    body.replaceChildren(h('p', { class: 'muted', style: 'margin:0 0 10px' }, '보관한 대회는 목록에 나오지 않아요. 삭제는 여기에서만 할 수 있어요.'),
      kept.length ? h('div', { class: 'cz-arch' }, kept.map((x) => h('div', { class: 'cz-arow' },
        h('div', { style: 'flex:1;min-width:0' }, h('b', null, x.name), h('span', { class: 'muted', style: 'font-size:13px' }, ` ${FMT[x.format] || '대회'} · ${UNIT[x.unit] || ''} · ${x.total ? Math.round(x.done / x.total * 100) : 0}%`)),
        h('button', { class: 'sm', onclick: async () => { const c = await getContest(x.id); x.archived = false; if (c) { delete c.archived; await saveNow(c); } else saveIndex(); C.cur = x.id; rd(); redraw(); } }, '꺼내기'),
        h('button', { class: 'sm ghost', onclick: async () => {
          if (!await uiConfirm(`'${x.name}' 대회를 삭제할까요? 경기 기록도 함께 삭제되고 되돌릴 수 없어요.`)) return;
          C.deleted.add(x.id); C.index.list = C.index.list.filter((q) => q !== x); delete C.cache[x.id];
          try { await APP.kvDel(keyOf(x.id)); await putIndex(); } catch (e) { toast(errMsg(e), true); }
          rd(); redraw();
        } }, '삭제')))) : h('p', { class: 'muted' }, '보관한 대회가 없어요.'));
    foot.replaceChildren(h('div'), h('button', { class: 'primary', onclick: dl.close }, '닫기'));
  };
  rd();
}

/* ---------- 기록 모드: 비밀번호로 들어가고 나감. 경기 일정만 보이고 기록만 할 수 있음 ---------- */
const REC_KEY = 'contest_rec', RW = [560, 900, 1300, 0];
function pwAsk(title, desc) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'password', placeholder: '비밀번호', autocomplete: 'off' }), err = h('div', { class: 'err' });
    const done = (v) => { ov.remove(); resolve(v); };
    const go = async () => {
      btn.disabled = true; err.textContent = '';
      try { await APP.api('unlock', { pw: input.value }); done(true); } catch (e) { err.textContent = errMsg(e); btn.disabled = false; input.select(); }
    };
    const btn = h('button', { class: 'primary', onclick: go }, '확인');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); if (e.key === 'Escape') done(false); });
    const ov = h('div', { class: 'overlay', style: 'z-index:120' }, h('div', { class: 'modal' }, h('h3', null, title), h('div', { class: 'muted' }, desc), input, err, h('div', { class: 'row' }, h('button', { onclick: () => done(false) }, '취소'), btn)));
    document.body.append(ov); input.focus();
  });
}
/* 기록 모드(리그): 대회 화면과 같은 순위표를 위에 보여 줌 */
function recRank(c, nm) {
  const showFA = c.scoring !== 'wdl';
  const tbl = (dv) => h('div', { class: 'rec-rank' }, h('b', { class: 'rec-h', style: 'margin-top:0' }, dv ? `${DIVN[dv]} 순위표` : '순위표'),
    h('div', { class: 'cz-scroll' }, h('table', { class: 'cz-rank' },
      h('thead', null, h('tr', null, ['순위', '참가자', '경기', '승', ...(c.draw ? ['무'] : []), '패', ...(showFA ? ['득', '실', '차'] : []), '승점'].map((t, k) => h('th', { class: k === 1 ? 'l' : '' }, t)))),
      h('tbody', null, standings(c, dv).map((r) => h('tr', { class: r.rank === 1 && r.p > 0 ? 'top' : '' }, h('td', null, r.rank), h('td', { class: 'l' }, h('b', null, nm(r.i)), memEl(c, r.i)),
        h('td', null, r.p), h('td', null, r.w), c.draw ? h('td', null, r.d) : null, h('td', null, r.l), ...(showFA ? [h('td', null, r.f), h('td', null, r.a), h('td', null, (r.diff > 0 ? '+' : '') + r.diff)] : []), h('td', { class: 'pts' }, r.pts)))))));
  return h('div', { class: 'rec-ranks' + (c.split ? ' two' : '') }, ...(c.split ? [tbl('m'), tbl('f')] : [tbl('')]));
}
async function recEnter(id, redraw) {
  if (!(await pwAsk('기록 모드로 들어가기', '선생님 비밀번호를 넣어 주세요. 기록 모드에서는 경기 결과만 적을 수 있어요.'))) return;
  try { localStorage.setItem(REC_KEY, id); } catch (e) { /* 저장 안 됨 */ }
  recOpen(id, redraw);
}
async function recOpen(id, redraw) {
  document.querySelectorAll('.rec-layer').forEach((x) => x.remove());
  if (!C.index) await loadIndex();
  const c = await getContest(id); if (!c) { try { localStorage.removeItem(REC_KEY); } catch (e) { /* 없음 */ } return; }
  const layer = h('div', { class: 'rec-layer' }); document.body.append(layer); document.body.classList.add('rec-on');
  let wi = 3; try { wi = Math.max(0, Math.min(RW.length - 1, Number(localStorage.getItem('rec_w2') ?? 3))); } catch (e) { /* 기본 */ }
  let cview = true; try { cview = localStorage.getItem('rec_cv') !== 'list'; } catch (e) { /* 기본: 경기장 보기 */ }
  const nm = (i) => (i != null && c.entrants[i] ? c.entrants[i].name : '미정');
  const draw = () => {
    const isL = c.format === 'league', list = allGames(c), p = progress(c);
    const ready = list.filter((x) => !x.res && x.a != null && x.b != null && !x.bye);
    const wait = list.filter((x) => !x.res && (x.a == null || x.b == null));
    const done = list.filter((x) => x.res);
    const open = (x) => { if (x.a == null || x.b == null) return; resultDialog(c, x, nm, (res) => { applyRes(c, x, res); save(c); draw(); }); };
    const row = (x, k, kind) => {
      const lv = c.live[x.key] && !x.res;
      return h('div', { class: 'rec-row ' + kind + (lv ? ' live' : '') + (k === 0 && kind === 'ready' ? ' next' : ''), onclick: () => open(x) },
        h('div', { class: 'rec-meta' }, k === 0 && kind === 'ready' ? h('span', { class: 'rec-next' }, '다음 경기') : null,
          h('span', { class: 'cz-live' + (lv ? ' on' : ''), onclick: (e) => { e.stopPropagation(); if (kind !== 'ready') return; if (c.live[x.key]) delete c.live[x.key]; else c.live[x.key] = true; save(c); draw(); } }, lv ? '경기 중' : `${x.no}경기`),
          x.div ? h('span', { class: 'cz-badge dv-' + x.div }, DIVN[x.div]) : null, h('span', { class: 'cz-badge' }, isL ? `${x.r + 1}R` : x.name), c.courts > 1 && x.court ? h('span', { class: 'cz-badge' }, `${x.court}경기장`) : null),
        h('b', { class: 'rec-a' + (x.res && x.res.w === 'a' ? ' win' : '') + (c.out[x.a] ? ' out' : '') }, nm(x.a), memEl(c, x.a)),
        h('span', { class: 'rec-sc' + (x.res ? '' : ' vs') }, scText(c, x.res)),
        h('b', { class: 'rec-b' + (x.res && x.res.w === 'b' ? ' win' : '') + (c.out[x.b] ? ' out' : '') }, nm(x.b), memEl(c, x.b)));
    };
    const W = RW[wi];
    layer.replaceChildren(h('div', { class: 'rec-in', style: W ? `max-width:${W}px` : 'max-width:none' },
      h('div', { class: 'rec-head' },
        h('div', { class: 'rec-title' }, h('span', { class: 'cz-badge' }, '📝 기록 모드'), h('b', null, c.name), h('span', { class: 'muted' }, `${p.done} / ${p.total}경기`)),
        h('div', { class: 'rec-tools' },
          isL && c.courts > 1 ? seg(cview ? 'c' : 'l', [['c', '경기장 보기'], ['l', '한 줄 보기']], (v) => { cview = v === 'c'; try { localStorage.setItem('rec_cv', cview ? 'court' : 'list'); } catch (e) { /* 저장 안 됨 */ } draw(); }) : null,
          APP.widthCtl(wi, RW.length, (v) => { wi = v; try { localStorage.setItem('rec_w2', wi); } catch (e) { /* 저장 안 됨 */ } draw(); }),
          h('button', { class: 'sm danger', onclick: async () => {
            if (!(await pwAsk('기록 모드 나가기', '나가려면 선생님 비밀번호를 넣어 주세요.'))) return;
            try { localStorage.removeItem(REC_KEY); } catch (e) { /* 없음 */ }
            layer.remove(); document.body.classList.remove('rec-on');
            C.cur = id;   // 나가면 이 대회 화면으로
            if (APP.S.tab !== 'contest' && APP.go) APP.go('contest'); else if (redraw) redraw(); else if (APP.renderPage) APP.renderPage();
          } }, '나가기'))),
      h('div', { class: 'rec-prog' }, bar(p.pct, icOf(c)), h('b', null, p.pct + '%')),
      isL ? recRank(c, nm) : null,
      !isL ? recBracket(c, nm, open, draw)
      : c.courts > 1 && cview
        ? [h('div', { class: 'rec-courts', style: `--cn:${c.courts}` }, Array.from({ length: c.courts }, (_, ci) => {
            const r1 = ready.filter((x) => x.court === ci + 1), d1 = done.filter((x) => x.court === ci + 1);
            return h('div', { class: 'rec-court' }, h('b', { class: 'rec-court-h' }, `${ci + 1}경기장`, h('span', null, ` 남은 ${r1.length}`)),
              r1.length ? r1.map((x, k) => row(x, k, 'ready')) : h('div', { class: 'rec-empty sm' }, d1.length ? '🏁 이 경기장은 끝났어요' : '경기가 없어요'),
              d1.length ? [h('div', { class: 'rec-h' }, `끝난 경기 ${d1.length}`), ...d1.slice().reverse().map((x, k) => row(x, k, 'done'))] : null);
          })),
          wait.length ? [h('div', { class: 'rec-h' }, `대기 (앞 경기 결과를 기다려요) ${wait.length}`), h('div', { class: 'rec-list' }, wait.map((x, k) => row(x, k, 'wait')))] : null]
        : [ready.length ? [h('div', { class: 'rec-h' }, `다가올 경기 ${ready.length}`), h('div', { class: 'rec-list' }, ready.map((x, k) => row(x, k, 'ready')))] : h('div', { class: 'rec-empty' }, p.total && p.done === p.total ? '🏁 모든 경기가 끝났어요!' : '지금 할 수 있는 경기가 없어요.'),
          wait.length ? [h('div', { class: 'rec-h' }, `대기 (앞 경기 결과를 기다려요) ${wait.length}`), h('div', { class: 'rec-list' }, wait.map((x, k) => row(x, k, 'wait')))] : null,
          done.length ? [h('div', { class: 'rec-h' }, `끝난 경기 ${done.length}`), h('div', { class: 'rec-list' }, done.slice().reverse().map((x, k) => row(x, k, 'done')))] : null],
      !isL ? null : h('p', { class: 'muted', style: 'font-size:12px;text-align:center;margin:16px 0' }, '경기를 누르면 결과를 적을 수 있어요. 끝난 경기는 아래로 내려가요. "N경기"를 누르면 경기 중 표시가 켜져요.')));
  };
  draw();
}
/* 기록 모드(토너먼트): 대진표를 세로로 — 위가 첫 경기, 아래로 갈수록 결승 */
function recBracket(c, nm, open, redraw) {
  const brs = brackets(c);
  let m = 'v'; try { m = localStorage.getItem('rec_bmode') || 'v'; } catch (e) { /* 기본 세로 */ }
  return h('div', { class: 'rec-brcard' },
    h('div', { class: 'rec-brtop' }, h('button', { class: 'cz-bmode', 'data-noic': '1', title: '대진표를 가로로 볼지 세로로 볼지 바꿔요', onclick: () => { try { localStorage.setItem('rec_bmode', m === 'v' ? 'h' : 'v'); } catch (e) { /* 저장 안 됨 */ } redraw(); } }, m === 'h' ? '⇄ 가로' : '⇅ 세로')),
    brs.map((br) => h('div', { class: 'rec-brdiv' },
      br.dv ? h('div', { class: 'rec-brdv' }, h('span', { class: 'cz-badge dv-' + br.dv }, DIVN[br.dv]), br.final.w != null ? h('span', { class: 'cz-champtag' }, `우승 · ${nm(br.final.w)}`) : null) : null,
      hScroll(bracketEl(c, br, nm, open, m)))),
    h('p', { class: 'muted', style: 'font-size:13px;text-align:center;margin:14px 0 0' }, '파란 테두리 경기를 누르면 결과를 적을 수 있어요.'));
}
/* 새로고침해도 기록 모드가 풀리지 않게 */
APP.contestRecResume = () => { let id = null; try { id = localStorage.getItem(REC_KEY); } catch (e) { /* 없음 */ } if (id) recOpen(id, null).catch(() => {}); };
APP.pwAsk = pwAsk;

/* ---------- 페이지 ---------- */
APP.pages.contest = () => {
  const wrap = h('div', { class: 'cz-page' });
  const redraw = async () => {
    if (!C.index) { wrap.replaceChildren(APP.loading()); try { await loadIndex(); } catch (e) { wrap.replaceChildren(h('div', { class: 'card placeholder' }, errMsg(e))); return; } }
    const live = C.index.list.filter((x) => !x.archived), kept = C.index.list.length - live.length;
    if (!live.some((x) => x.id === C.cur)) C.cur = (live[live.length - 1] || {}).id || null;
    if (C.index.cur !== C.cur) { C.index.cur = C.cur; saveIndex(); }
    const addContest = async (c, msg) => {
      const p = progress(c); C.cache[c.id] = c;
      C.index.list.push({ id: c.id, name: c.name, icon: c.icon, format: c.format, unit: c.unit, created: c.created, done: p.done, total: p.total });
      C.cur = C.index.cur = c.id;
      try { await APP.kvSet(keyOf(c.id), pack(c)); await putIndex(); toast(msg || '대회를 만들었어요'); } catch (e) { toast(errMsg(e), true); }
      redraw();
    };
    const create = () => wizard((c) => addContest(c));
    // 예전 버전이 모든 계정에 자동으로 넣던 견본 대회(다른 학급 학생 이름과 점수가 든 '6학년 개인 리그')를 지움.
    // 견본을 받은 계정(목록에 견본 표시가 있는 계정)에서만, 이름이 정확히 같은 대회만 지워요.
    const junk = (C.index.seeded || []).includes('wq4aiv51') ? C.index.list.filter((x) => String(x.name).trim() === '6학년 개인 리그') : [];
    if (junk.length && !C.purging) {
      C.purging = true;
      for (const x of junk) await dropEntry(x.id);
      C.purging = false; toast('이 계정에 잘못 들어와 있던 견본 대회(다른 학급 자료)를 지웠어요'); return redraw();
    }
    const top = h('div', { class: 'cz-top' },
      h('div', { class: 'cz-chips-top' }, live.map((x) => { const pct = x.total ? Math.round(x.done / x.total * 100) : 0;
        return h('button', { type: 'button', class: 'cz-cchip' + (x.id === C.cur ? ' on' : '') + (C.missing.has(x.id) ? ' missing' : ''), title: C.missing.has(x.id) ? '기록을 찾을 수 없는 대회예요' : '', onclick: () => { C.cur = x.id; redraw(); } },
          h('span', { class: 'cz-ctop' }, h('span', { class: 'cz-badge' }, FMT[x.format] || '대회'), h('b', null, x.name)),
          h('span', { class: 'cz-cbar' }, bar(pct, icOf(x)), h('em', null, C.missing.has(x.id) ? '기록 없음' : pct + '%'))); })),
      h('div', { class: 'cz-topbtns' }, h('button', { class: 'sm primary', onclick: create }, '+ 대회 만들기'), h('button', { class: 'sm', onclick: () => archiveBox(redraw) }, '보관함' + (kept ? ` ${kept}` : '')), APP.takeWidthBtn ? APP.takeWidthBtn() : null));
    if (!live.length) return wrap.replaceChildren(top, h('div', { class: 'card cz-empty' }, h('div', { class: 'muted', style: 'margin-bottom:14px' }, '진행 중인 대회가 없어요. 먼저 새 대회를 만들어 주세요.'), h('button', { class: 'primary big', onclick: create }, '+ 대회 만들기')));
    // 다시 그려도 보던 자리 그대로: 잠깐 높이를 붙잡아 두고, 그린 뒤 스크롤 위치를 되돌림
    const sc = document.scrollingElement || document.documentElement, keepY = sc.scrollTop, keepH = wrap.offsetHeight;
    if (keepH) wrap.style.minHeight = keepH + 'px';
    const body = h('div', null, APP.loading());
    wrap.replaceChildren(top, body);
    const c = await getContest(C.cur).catch((e) => { toast(errMsg(e), true); return null; });
    const release = () => { sc.scrollTop = keepY; requestAnimationFrame(() => { sc.scrollTop = keepY; wrap.style.minHeight = ''; }); };
    if (c) { body.replaceChildren(compView(c, redraw)); release(); return; }
    release();
    const it = C.index.list.find((x) => x.id === C.cur);
    body.replaceChildren(h('div', { class: 'card placeholder' },
      h('p', null, it ? `"${it.name}" 대회의 기록을 찾을 수 없어요. 목록에만 남아 있는 대회예요.` : '대회 기록을 불러오지 못했어요.'),
      it ? h('button', { class: 'sm danger', onclick: async () => { await dropEntry(it.id); redraw(); } }, '목록에서 지우기') : null));
  };
  redraw();
  return wrap;
};
APP._contest = { leagueMatches, makeSlots, bracket, standings, pack, unpack, migrate, arranged };   // 시험용
})();
