/* 학급일정 관리: 달력(월) — 하루를 [일정(교시와 상관없는 일정) · 1~6교시]로 나눠 기록
   - 칸을 눌러 일정 적기 / 고치기 / 지우기
   - 다른 사이트에서 내려받은 우리 반 일정 파일(.xlsx / .csv)로 한 번에 등록 ('목록' 시트 또는 '달력' 시트 모양)
   - 여기 적은 일정을 학급보드판의 '다가오는 일정'에서 불러가요 (모든 보드에서 같은 일정) */
(() => {
'use strict';
const APP = window.APP;
const { h, toast, errMsg } = APP;

const KEY = 'sched:main', MOVED = 'sched-moved';
const F_IMP = 1, F_NOTICE = 2, F_BOARD = 4;   // 가져온 일정 / 보드판 공지(날짜 전까지 계속 보이기) / 학급보드판에 보이기
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const SC = { data: null, loading: null, ym: null, view: 'cal' };
try { SC.we = localStorage.getItem('sched_we') === '1'; SC.view = localStorage.getItem('sched_view') === 'list' ? 'list' : 'cal'; } catch (e) { /* 기본 */ }
APP.onClear.push(() => { SC.data = null; });
APP.onRefresh(async (keys) => { if (keys && keys.length && !keys.some((k) => k === '*' || k === KEY)) return; await flush(); SC.data = null; });

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dOf = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const mdw = (s) => { const d = dOf(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})`; };
let seq = 0;
const uid = () => { let id; do { id = Date.now().toString(36).slice(-5) + (seq++ % 1296).toString(36) + Math.random().toString(36).slice(2, 5); } while (SC.data && SC.data.ev[id]); return id; };   // 한꺼번에 많이 넣어도 겹치지 않게
const pName = (p) => (p ? `${p}교시` : '일정');

/* ---------- 저장 ---------- */
// data = { v: 2, ev: { id: [날짜, 교시(0 = 교시 없는 일정), 내용, 표시] } }
// v1 → v2: 학급보드판에 보일지 고르는 표시(F_BOARD)가 생김. 예전 일정은 직접 적은 것만 보이게, 파일로 가져온 것은 숨김
const norm = (o) => {
  const d = o && typeof o === 'object' ? o : {}, ev = d.ev && typeof d.ev === 'object' ? d.ev : {};
  if ((Number(d.v) || 1) < 2) Object.values(ev).forEach((a) => { if (Array.isArray(a) && !(a[3] & F_IMP)) a[3] = (a[3] | 0) | F_BOARD; });
  return { v: 2, ev };
};
async function load() {
  if (SC.data) return SC.data;
  if (!SC.loading) SC.loading = (async () => {
    const kv = await APP.kvGet([KEY, MOVED]);
    let data = kv[KEY];
    if (!data && !kv[MOVED]) {   // 처음: 예전에 학급보드판 설정에 적어 둔 일정을 옮겨 옴
      data = norm(null);
      try {
        const ix = (await APP.kvGet(['board:index']))['board:index'];
        const ids = ix && Array.isArray(ix.boards) && ix.boards.length ? ix.boards.map((b) => b.id) : ['main'];
        const keys = ids.map((id) => (id === 'main' ? 'board:main' : 'board:b:' + id)), vals = await APP.kvGet(keys), seen = new Set();
        keys.forEach((k) => ((vals[k] && vals[k].events) || []).forEach((e) => {
          if (!e || !/^\d{4}-\d\d-\d\d$/.test(e.date) || !e.text) return;
          ((e.periods && e.periods.length) ? e.periods : [0]).forEach((p) => {
            const sig = e.date + '|' + p + '|' + e.text; if (seen.has(sig)) return; seen.add(sig);
            data.ev[uid()] = [e.date, Number(p) || 0, String(e.text).slice(0, 100), F_BOARD | (e.notice ? F_NOTICE : 0)];
          });
        }));
        if (Object.keys(data.ev).length) { data.v = 2; await APP.kvSet(KEY, data); }
        await APP.kvSet(MOVED, 1);
      } catch (e) { /* 옮기기는 다음에 다시 */ }
    }
    const old = data && (Number(data.v) || 1) < 2 && data.ev && Object.keys(data.ev).length;
    SC.data = norm(data);
    if (old) save();   // 바뀐 모양으로 저장
    return SC.data;
  })().finally(() => { SC.loading = null; });
  return SC.loading;
}
let saveT = null, savePend = null;
function save() {
  clearTimeout(saveT);
  const data = SC.data;
  savePend = async () => { savePend = null; try { await APP.kvSet(KEY, data); } catch (e) { toast(e.message === 'TOOBIG' ? '일정이 너무 많아요. 지난 일정을 조금 지워 주세요.' : errMsg(e), true); } };
  saveT = setTimeout(() => savePend && savePend(), 500);
}
async function flush() { if (savePend) { clearTimeout(saveT); await savePend(); } }
window.addEventListener('pagehide', () => { if (savePend) { clearTimeout(saveT); savePend(); } });

const items = () => Object.entries((SC.data || { ev: {} }).ev).map(([id, a]) => ({ id, date: a[0], p: Number(a[1]) || 0, text: String(a[2] || ''), imp: !!(a[3] & F_IMP), notice: !!(a[3] & F_NOTICE), board: !!(a[3] & (F_BOARD | F_NOTICE)) }));
const put = (it) => { SC.data.ev[it.id || uid()] = [it.date, it.p || 0, String(it.text).trim().slice(0, 100), (it.imp ? F_IMP : 0) | (it.notice ? F_NOTICE : 0) | (it.board || it.notice ? F_BOARD : 0)]; };
const sigOf = (x) => `${x.date}|${x.p}|${String(x.text).trim()}`;

/* 학급보드판용: '보드판에 보이기'로 고른 일정 중 오늘부터 days일 안의 것 (+ 공지는 날짜 전까지 항상). 같은 날 같은 내용은 교시를 모아서 한 줄 */
function upcoming(days) {
  if (!SC.data) return [];
  const t = new Date(), today = ymd(t), end = ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + (days || 7)));
  const g = new Map();
  items().filter((e) => e.board && e.date >= today && (e.date <= end || e.notice)).forEach((e) => {
    const k = e.date + '|' + e.text; const o = g.get(k) || { date: e.date, text: e.text, periods: [], notice: false, day: false };
    if (e.p) o.periods.push(e.p); else o.day = true; o.notice = o.notice || e.notice; g.set(k, o);
  });
  return [...g.values()].map((o) => ({ ...o, periods: o.periods.sort((a, b) => a - b) }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.day ? 0 : a.periods[0] || 0) - (b.day ? 0 : b.periods[0] || 0));
}
APP.sched = { load, upcoming, loaded: () => !!SC.data };

/* ---------- 파일 읽기 ---------- */
const excelDate = (n) => { const d = new Date(Math.round((n - 25569) * 86400000)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const okDate = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : ''; };
/* 학년도: 3월~다음 해 2월 */
const schoolYearOf = (m) => { const t = new Date(), sy = t.getMonth() + 1 >= 3 ? t.getFullYear() : t.getFullYear() - 1; return m >= 3 ? sy : sy + 1; };
function parseDate(v) {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? excelDate(v) : '';
  const s = String(v || '').trim(); if (!s) return '';
  let m = /(\d{4})\s*[년.\-\/]\s*(\d{1,2})\s*[월.\-\/]\s*(\d{1,2})/.exec(s); if (m) return okDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\s*[월.\-\/]\s*(\d{1,2})/.exec(s); if (m) return okDate(schoolYearOf(+m[1]), +m[1], +m[2]);
  if (/^\d{5}(\.\d+)?$/.test(s)) return excelDate(Number(s));
  return '';
}
function parsePeriods(v) {
  const s = String(v == null ? '' : v), out = new Set();
  for (const m of s.matchAll(/(\d+)\s*[~\-]\s*(\d+)\s*교시/g)) for (let p = +m[1]; p <= +m[2]; p++) out.add(p);
  for (const m of s.matchAll(/(\d+)\s*교시/g)) out.add(+m[1]);
  if (!out.size && /^\s*\d+(\s*[,·\/]\s*\d+)*\s*$/.test(s)) s.split(/[,·\/]/).forEach((x) => out.add(Number(x)));
  const ps = [...out].filter((p) => p >= 1 && p <= 9).sort((a, b) => a - b);
  return ps.length ? ps : [0];
}
const cellS = (v) => String(v == null ? '' : v).trim();
const yes = (v) => /^(o|y|yes|예|네|ㅇ|○|◯|●|v|✓|✔|1|true|표시|보이기)$/i.test(cellS(v));
/* '목록' 모양: 날짜 · 반 · 교시 · 강좌이름(내용) */
function parseList(rows) {
  for (let hi = 0; hi < Math.min(10, rows.length); hi++) {
    const hd = (rows[hi] || []).map((x) => cellS(x).replace(/\s/g, ''));
    const find = (re, not) => hd.findIndex((x, i) => re.test(x) && !(not || []).includes(i));
    const dc = find(/^(날짜|일자|일시|date)/i); if (dc < 0) continue;
    const pc = find(/교시|시간|period/i, [dc]);
    const cc = find(/^(반|학급|학반|class)$/i, [dc, pc]);
    const bc = find(/보드/, [dc, pc, cc]), nc = find(/공지/, [dc, pc, cc, bc]);   // 업로드 양식: 보드판 표시 / 공지
    let tc = find(/강좌|내용|일정|행사|제목|과목|활동|이름|title|event/i, [dc, pc, cc, bc, nc]);
    if (tc < 0) tc = hd.findIndex((x, i) => x && ![dc, pc, cc, bc, nc].includes(i));
    if (tc < 0) continue;
    const out = [];
    rows.slice(hi + 1).forEach((r) => {
      const date = parseDate(r[dc]), text = cellS(r[tc]); if (!date || !text) return;
      const board = bc >= 0 ? yes(r[bc]) : null, notice = nc >= 0 && yes(r[nc]);
      parsePeriods(pc >= 0 ? r[pc] : '').forEach((p) => out.push({ date, p, text, cls: cc >= 0 ? cellS(r[cc]) : '', board, notice }));
    });
    if (out.length) return out;
  }
  return [];
}
/* '달력' 모양: [2026년 3월 · 2반] / 날짜 행(2일, 3일 …) / 1교시~6교시 행 */
function parseCalendar(rows) {
  const out = []; let y = 0, m = 0, cls = '', days = null;
  rows.forEach((r) => {
    const a = cellS(r[0]); let t;
    if ((t = /(\d{4})\s*년\s*(\d{1,2})\s*월/.exec(a))) { y = +t[1]; m = +t[2]; const c = /[·\-|]\s*([^·\-|]+)$/.exec(a); cls = c ? c[1].trim() : ''; days = null; return; }
    if (/^(날짜|일자)$/.test(a.replace(/\s/g, ''))) { days = r.map((v, i) => { if (!i) return 0; const x = /(\d{1,2})\s*일?/.exec(cellS(v)); return x ? +x[1] : 0; }); return; }
    if (!y || !days) return;
    let p = null;
    if ((t = /^(\d+)\s*교시/.exec(a))) p = +t[1]; else if (/^(일정|행사|종일|학급일정|기타)$/.test(a.replace(/\s/g, ''))) p = 0;
    if (p == null) return;
    r.forEach((v, i) => { const text = cellS(v); if (!i || !text || !days[i]) return; const date = okDate(y, m, days[i]); if (date) out.push({ date, p, text, cls }); });
  });
  return out;
}
function parseBook(sheets) {
  const order = sheets.slice().sort((a, b) => (/목록|list/i.test(b.name) ? 1 : 0) - (/목록|list/i.test(a.name) ? 1 : 0));
  for (const sh of order) { const r = parseList(sh.rows); if (r.length) return { items: r, from: sh.name || '목록', hasBoard: r.some((x) => x.board != null) }; }
  for (const sh of sheets) { const r = parseCalendar(sh.rows); if (r.length) return { items: r, from: sh.name || '달력' }; }
  return { items: [], from: '' };
}

/* ---------- 창 ---------- */
function modal(title, cls) {
  const box = h('div', { class: 'modal sc-modal ' + (cls || '') }, h('h3', null, title));
  const ov = h('div', { class: 'overlay' }, box);
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc); };
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esc); document.body.append(ov);
  return { box, close };
}
/* 칸 하나를 눌렀을 때: 그 칸의 일정을 '같은 날 같은 내용'끼리 묶어서 한꺼번에 고치기
   (예: 1·2교시에 함께 넣은 "강당"은 1교시를 눌러도 1·2교시가 같이 체크된 채로 나와요 — 날짜·교시·내용·보드판·공지를 바꿀 수 있어요) */
function cellDialog(date, p, P, redraw) {
  const { box, close } = modal(`${mdw(date)} · ${pName(p)}`, 'sc-cell');
  const all = items();
  const groups = [...new Set(all.filter((e) => e.date === date && e.p === p).map((e) => e.text))].map((text) => {
    const mem = all.filter((e) => e.date === date && e.text === text);
    return { mem, text, date, ps: new Set(mem.map((e) => e.p)), board: mem.some((e) => e.board), notice: mem.some((e) => e.notice), imp: mem.every((e) => e.imp), del: false };
  });
  const psKey = (g) => [...g.ps].sort((a, b) => a - b).join();
  groups.forEach((g) => { g.o = { text: g.text, date: g.date, ps: psKey(g), board: g.board, notice: g.notice }; });
  const add = { text: '', date, ps: new Set([p]), board: !p, notice: false, touchedBd: false };
  const maxP = (g) => Math.max(P, ...g.ps);
  const chips = (g, onch) => h('div', { class: 'sc-ps' }, h('span', { class: 'muted sc-lab' }, '교시'), Array.from({ length: maxP(g) + 1 }, (_, q) => h('label', { class: 'sc-chk' + (g.ps.has(q) ? ' on' : '') },
    h('input', { type: 'checkbox', checked: g.ps.has(q), disabled: g.del, onchange: (ev) => { if (ev.target.checked) g.ps.add(q); else g.ps.delete(q); if (onch) onch(); draw(); } }), pName(q))));
  const flags = (g) => [
    h('label', { class: 'sc-chk sc-bdchk' + (g.board || g.notice ? ' on' : ''), title: '학급보드판의 "다가오는 일정"에 보이기' },
      h('input', { type: 'checkbox', checked: g.board || g.notice, disabled: g.del || g.notice, onchange: (ev) => { g.board = ev.target.checked; g.touchedBd = true; draw(); } }), '보드판에 보이기'),
    h('label', { class: 'sc-chk', title: '학급보드판에 날짜 전까지 계속 보이기' }, h('input', { type: 'checkbox', checked: g.notice, disabled: g.del, onchange: (ev) => { g.notice = ev.target.checked; if (g.notice) g.board = true; draw(); } }), '📌 공지')];
  const dateIn = (g) => h('input', { type: 'date', class: 'sc-date', value: g.date, disabled: g.del, onchange: (ev) => { if (ev.target.value) g.date = ev.target.value; else ev.target.value = g.date; draw(); } });
  let first = true;
  const draw = () => {
    const ae = document.activeElement, keep = ae && ae.dataset ? ae.dataset.k : null;
    const cards = groups.map((g, gi) => h('div', { class: 'sc-gcard' + (g.del ? ' del' : '') },
      h('div', { class: 'sc-erow' },
        h('input', { value: g.text, maxlength: 100, disabled: g.del, 'data-k': 'g' + gi, oninput: (ev) => { g.text = ev.target.value; } }),
        g.imp ? h('span', { class: 'sc-imp', title: '파일로 가져온 일정' }, '가져옴') : null,
        h('button', { class: 'sm ghost', 'data-noic': '1', title: g.del ? '지우기 취소' : '이 일정 지우기 (모든 교시)', onclick: () => { g.del = !g.del; draw(); } }, g.del ? '되살리기' : '✕ 지우기')),
      h('div', { class: 'sc-ps' }, h('span', { class: 'muted sc-lab' }, '날짜'), dateIn(g), ...flags(g)),
      chips(g)));
    const addIn = h('input', { value: add.text, maxlength: 100, 'data-k': 'add', placeholder: p ? '예) 영어, 과학실, 강당' : '예) 현장체험학습, 학부모 상담 주간', oninput: (ev) => { add.text = ev.target.value; }, onkeydown: (ev) => { if (ev.key === 'Enter') ok(); } });
    box.replaceChildren(box.firstChild,
      groups.length ? h('div', { class: 'opt-title' }, '등록된 일정') : '',
      groups.length ? h('div', { class: 'sc-elist' }, cards) : '',
      h('div', { class: 'opt-title' }, groups.length ? '새 일정 더하기' : '새 일정'),
      h('div', { class: 'sc-gcard new' }, addIn,
        h('div', { class: 'sc-ps' }, h('span', { class: 'muted sc-lab' }, '날짜'), dateIn(add), ...flags(add)),
        chips(add, () => { if (!add.touchedBd) add.board = add.ps.has(0); })),
      h('div', { class: 'row', style: 'justify-content:flex-end;gap:6px;margin-top:14px' }, h('button', { onclick: close }, '취소'), h('button', { class: 'primary', onclick: ok }, '저장')));
    const f = keep && box.querySelector(`[data-k="${keep}"]`);
    if (f) f.focus(); else if (first && !groups.length) setTimeout(() => addIn.focus(), 0);
    first = false;
  };
  const ok = () => {
    let n = 0;
    for (const g of groups) {
      const t = g.text.trim();
      if (!g.del && t && !g.ps.size) return toast(`"${t}" 일정의 교시를 하나 이상 골라 주세요 (지우려면 ✕ 지우기)`, true);
    }
    const t = add.text.trim();
    if (t && !add.ps.size) return toast('새 일정을 넣을 교시(일정·교시)를 하나 이상 골라 주세요', true);
    for (const g of groups) {
      const gt = g.text.trim();
      if (g.del || !gt) { g.mem.forEach((e) => { delete SC.data.ev[e.id]; }); n++; continue; }
      if (gt === g.o.text && g.date === g.o.date && psKey(g) === g.o.ps && g.board === g.o.board && g.notice === g.o.notice) continue;
      const imp = g.imp && gt === g.o.text && g.date === g.o.date;   // 내용·날짜를 고친 '가져온 일정'은 직접 적은 일정이 됨 (다시 가져와도 지워지지 않게)
      g.mem.forEach((e) => { delete SC.data.ev[e.id]; });
      g.ps.forEach((q) => { if (!items().some((x) => sigOf(x) === sigOf({ date: g.date, p: q, text: gt }))) put({ date: g.date, p: q, text: gt, imp, board: g.board, notice: g.notice }); });
      n++;
    }
    if (t) add.ps.forEach((q) => { if (!items().some((x) => sigOf(x) === sigOf({ date: add.date, p: q, text: t }))) { put({ date: add.date, p: q, text: t, board: add.board, notice: add.notice }); n++; } });
    close(); if (n) { save(); redraw(); toast('일정을 저장했어요'); }
  };
  draw();
}
/* 업로드 양식 (.xlsx): '목록' 시트(날짜 · 교시 · 내용 · 보드판 표시 · 공지) + '작성 방법' 시트 */
function downloadTemplate() {
  const wd = []; for (let x = new Date(); wd.length < 4; x.setDate(x.getDate() + 1)) if (x.getDay() % 6) wd.push(ymd(x));   // 예시 날짜: 오늘부터 평일 4일
  const d = (k) => wd[k];
  const rows = [['날짜', '교시', '내용', '보드판 표시', '공지'],
    [d(0), '', '학부모 상담 주간', 'O', 'O'],
    [d(1), '1교시', '영어', '', ''],
    [d(1), '3~4교시', '과학실 실험', 'O', ''],
    [d(2), '5교시, 6교시', '체육 (강당)', '', ''],
    [d(3), '', '현장체험학습', 'O', '']];
  const help = [['업로드 양식 작성 방법'], [''],
    ['날짜', '2027-03-02 / 2027.3.2 / 3월 2일 / 3/2 모두 돼요. (연도를 빼면 3월~다음 해 2월 학년도로 봐요)'],
    ['교시', '비워 두면 "일정" 줄(교시와 상관없는 일정)에 들어가요. "1교시", "3~4교시", "5교시, 6교시"처럼 여러 교시도 돼요.'],
    ['내용', '일정 내용 (100자까지)'],
    ['보드판 표시', 'O를 적으면 학급보드판 "다가오는 일정"에 보여요. 비워 두면 보이지 않아요.'],
    ['공지', 'O를 적으면 📌 공지가 되어 학급보드판에 그 날짜 전까지 계속 보여요.'], [''],
    ['※ "목록" 시트의 예시 줄은 지우고 적어 주세요. 첫 줄(제목 줄)은 그대로 두세요.'],
    ['※ 다 적은 뒤 .xlsx로 저장해서 학급일정 관리 → 파일로 일괄 등록에 올리면 돼요. (구글 스프레드시트: 파일 → 다운로드 → Microsoft Excel)']];
  APP.xl.saveBlob(APP.xl.buildXlsx([
    { name: '목록', rows, widths: [14, 14, 30, 12, 8], lists: [{ col: 3, values: ['O'] }, { col: 4, values: ['O'] }] },
    { name: '작성 방법', rows: help, widths: [14, 90], header: false }]), '학급일정 업로드 양식.xlsx');
}
/* 파일로 한꺼번에 등록 */
function importDialog(redraw) {
  const { box, close } = modal('파일로 일정 한꺼번에 등록', 'sc-imp-dlg');
  const st = { parsed: null, cls: '', mode: 'replace', name: '', bd: 'none' };
  const fileIn = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv,.txt', hidden: true, onchange: async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const sheets = await APP.xl.readTableSheets(f), r = parseBook(sheets);
      if (!r.items.length) return toast('일정을 찾지 못했어요. "날짜·교시·내용"이 있는 목록이나 달력 모양의 파일인지 확인해 주세요.', true);
      const classes = [...new Set(r.items.map((x) => x.cls).filter(Boolean))];
      st.parsed = { ...r, classes }; st.cls = classes[0] || ''; st.name = f.name; st.bd = r.hasBoard ? 'file' : 'none'; draw();
    } catch (x) { toast(x.message && !/^[A-Z]+$/.test(x.message) ? x.message : errMsg(x), true); }
  } });
  const pick = () => fileIn.click();
  const chosen = () => { const P = st.parsed; if (!P) return []; const seen = new Set(); return P.items.filter((x) => !st.cls || !P.classes.length || x.cls === st.cls).filter((x) => { const k = sigOf(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const draw = () => {
    const P = st.parsed;
    const intro = h('div', { class: 'muted', style: 'line-height:1.7' },
      '다른 사이트에서 내려받은 우리 반 일정 파일(.xlsx)이나, 아래 "업로드 양식"에 맞춰 적은 파일을 올리면 한 번에 등록돼요.', h('br'),
      '· "목록" 시트(날짜 · 반 · 교시 · 강좌이름)를 먼저 읽고, 없으면 "달력" 시트(월별 · 1~6교시)를 읽어요.', h('br'),
      '· 구글 스프레드시트라면 "파일 → 다운로드 → Microsoft Excel(.xlsx)"로 받아서 올려 주세요. CSV도 돼요.', h('br'),
      '· "1교시, 2교시"처럼 여러 교시인 일정은 교시마다 나눠서 넣어요.');
    if (!P) {
      box.replaceChildren(box.firstChild, intro, fileIn,
        h('div', { class: 'sc-tpl' },
          h('div', null, h('b', null, '다른 사이트를 쓰지 않는다면?'), h('br'), h('span', { class: 'muted' }, '업로드 양식을 내려받아 날짜 · 교시 · 내용을 적고 저장한 뒤 그대로 올리면 돼요. 구글 스프레드시트에 올려서 적어도 돼요.')),
          h('button', { class: 'sm', 'data-noic': '1', onclick: downloadTemplate }, '⬇ 업로드 양식 내려받기')),
        h('div', { class: 'row', style: 'justify-content:flex-end;gap:6px;margin-top:14px' }, h('button', { onclick: close }, '취소'), h('button', { class: 'primary', onclick: pick }, '파일 고르기')));
      return;
    }
    const list = chosen(), dates = list.map((x) => x.date).sort(), from = dates[0], to = dates[dates.length - 1];
    const have = new Set(items().map(sigOf));
    const oldImp = items().filter((e) => e.imp && e.date >= from && e.date <= to);
    const newCnt = list.filter((x) => !have.has(sigOf(x))).length;
    const keepSigs = new Set(items().filter((e) => !e.imp || e.date < from || e.date > to).map(sigOf));
    const repAdd = list.filter((x) => !keepSigs.has(sigOf(x))).length;
    box.replaceChildren(box.firstChild,
      h('div', { class: 'sc-sum' },
        h('div', null, h('b', null, st.name), h('span', { class: 'muted' }, ` · "${P.from}" 시트에서 읽음`)),
        P.classes.length > 1 ? h('div', { class: 'row', style: 'gap:6px;margin-top:6px' }, h('span', null, '반'), h('select', { onchange: (e) => { st.cls = e.target.value; draw(); } }, P.classes.map((c) => h('option', { value: c, selected: c === st.cls }, c)))) : P.classes.length ? h('div', { class: 'muted' }, '반: ' + P.classes[0]) : null,
        h('div', { style: 'margin-top:6px' }, `기간 ${mdw(from)} ~ ${mdw(to)} · 칸으로 나눈 일정 ${list.length}개`)),
      h('div', { class: 'sc-prev' }, list.slice(0, 8).map((x) => h('div', null, `${mdw(x.date)} · ${pName(x.p)} · ${x.text}${x.notice ? ' · 📌공지' : x.board ? ' · 보드판' : ''}`)), list.length > 8 ? h('div', { class: 'muted' }, `… 외 ${list.length - 8}개`) : null),
      h('div', { class: 'opt-title' }, '등록 방법'),
      h('label', { class: 'sc-radio' }, h('input', { type: 'radio', name: 'scm', checked: st.mode === 'replace', onchange: () => { st.mode = 'replace'; draw(); } }),
        h('span', null, h('b', null, '새로 받은 파일로 바꾸기 (추천)'), h('br'), h('small', { class: 'muted' }, `이 기간에 예전에 파일로 가져온 일정 ${oldImp.length}개를 지우고 새로 넣어요. 직접 적은 일정은 그대로예요. → ${repAdd}개 등록`))),
      h('label', { class: 'sc-radio' }, h('input', { type: 'radio', name: 'scm', checked: st.mode === 'add', onchange: () => { st.mode = 'add'; draw(); } }),
        h('span', null, h('b', null, '있는 일정에 더하기'), h('br'), h('small', { class: 'muted' }, `이미 똑같은 일정(날짜·교시·내용)이 있으면 건너뛰어요. → ${newCnt}개 등록`))),
      h('div', { class: 'opt-title' }, '학급보드판에 보이기'),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;justify-content:flex-start' },
        h('select', { onchange: (e) => { st.bd = e.target.value; } }, [
          ...(P.hasBoard ? [['file', '파일의 "보드판 표시" 칸대로']] : []),
          ['none', '보이지 않기 (나중에 골라서 켜기)'], ['day', '"일정" 줄(교시 없는 일정)만 보이기'], ['all', '모두 보이기']].map(([v, n]) => h('option', { value: v, selected: st.bd === v }, n))),
        h('small', { class: 'muted' }, '가져온 뒤에도 일정마다 "보드판에 보이기"를 켜고 끌 수 있어요.')),
      fileIn,
      h('div', { class: 'row', style: 'justify-content:space-between;gap:6px;margin-top:14px' }, h('button', { class: 'ghost', onclick: pick }, '다른 파일 고르기'),
        h('div', { class: 'row', style: 'gap:6px' }, h('button', { onclick: close }, '취소'), h('button', { class: 'primary', onclick: () => {
          let removed = 0, added = 0;
          const kept = new Map();   // 바꾸기: 예전에 가져온 일정에서 직접 켠 "보드판에 보이기"·공지는 같은 일정이면 그대로
          if (st.mode === 'replace') oldImp.forEach((e) => { kept.set(sigOf(e), e); delete SC.data.ev[e.id]; removed++; });
          const now = new Set(items().map(sigOf));
          const bdOf = (x) => (st.bd === 'file' ? !!x.board : st.bd === 'all' ? true : st.bd === 'day' ? !x.p : false);
          list.forEach((x) => { const k = sigOf(x); if (now.has(k)) return; now.add(k); const o = kept.get(k); put({ date: x.date, p: x.p, text: x.text, imp: true, board: bdOf(x) || !!(o && o.board), notice: !!x.notice || !!(o && o.notice) }); added++; });
          save(); close();
          const d = dOf(from); SC.ym = [d.getFullYear(), d.getMonth()];
          const t = new Date(); if (ymd(t) >= from && ymd(t) <= to) SC.ym = [t.getFullYear(), t.getMonth()];
          redraw(); toast(`${added}개 등록했어요${removed ? ` (예전에 가져온 ${removed}개는 지움)` : ''}`);
        } }, '등록'))));
  };
  draw();
}
/* 일정 지우기 (이 달 / 가져온 일정 / 전체) */
function clearDialog(y, m, redraw) {
  const { box, close } = modal('일정 지우기');
  const pre = `${y}-${pad(m + 1)}-`, all = items();
  const opts = [['month', `${m + 1}월 일정 모두`, all.filter((e) => e.date.startsWith(pre))], ['monthImp', `${m + 1}월에 파일로 가져온 일정만`, all.filter((e) => e.imp && e.date.startsWith(pre))],
    ['imp', '파일로 가져온 일정 모두', all.filter((e) => e.imp)], ['past', '지난 일정 모두 (오늘 전)', all.filter((e) => e.date < ymd(new Date()))], ['all', '모든 일정', all]];
  let sel = 'month';
  const draw = () => box.replaceChildren(box.firstChild, ...opts.map(([k, n, l]) => h('label', { class: 'sc-radio' }, h('input', { type: 'radio', name: 'scc', checked: sel === k, disabled: !l.length, onchange: () => { sel = k; draw(); } }), h('span', null, `${n} `, h('span', { class: 'muted' }, `(${l.length}개)`)))),
    h('div', { class: 'row', style: 'justify-content:flex-end;gap:6px;margin-top:14px' }, h('button', { onclick: close }, '취소'), h('button', { class: 'danger', onclick: async () => {
      const l = opts.find((x) => x[0] === sel)[2]; if (!l.length) return close();
      if (!await uiConfirm(`일정 ${l.length}개를 지울까요? 되살릴 수 없어요.`)) return;
      l.forEach((e) => { delete SC.data.ev[e.id]; }); save(); close(); redraw(); toast(`${l.length}개 지웠어요`);
    } }, '지우기')));
  draw();
}

/* ---------- 화면 ---------- */
APP.pages.sched = () => {
  const wrap = h('div', { class: 'sc-page' });
  const draw = () => wrap.replaceChildren(view(draw));
  if (!SC.data) { wrap.append(APP.loading()); load().then(draw).catch((e) => wrap.replaceChildren(h('div', { class: 'card placeholder' }, errMsg(e)))); } else draw();
  return wrap;
};
function view(redraw) {
  const t = new Date(), today = ymd(t);
  if (!SC.ym) SC.ym = [t.getFullYear(), t.getMonth()];
  const [Y, M] = SC.ym;
  const go = (dm) => { const d = new Date(Y, M + dm, 1); SC.ym = [d.getFullYear(), d.getMonth()]; redraw(); };
  const all = items(), byCell = new Map();
  all.forEach((e) => { const k = e.date + '|' + e.p; if (!byCell.has(k)) byCell.set(k, []); byCell.get(k).push(e); });
  const pre = `${Y}-${pad(M + 1)}-`, inMonth = all.filter((e) => e.date.startsWith(pre));
  const P = Math.max(6, ...inMonth.map((e) => e.p));
  const nDays = SC.we ? 7 : 5;

  const bar = h('div', { class: 'card sc-bar' },
    h('div', { class: 'sc-nav' }, h('button', { class: 'sm', 'data-noic': '1', title: '이전 달', onclick: () => go(-1) }, '◀'), h('b', { class: 'sc-ym' }, `${Y}년 ${M + 1}월`), h('button', { class: 'sm', 'data-noic': '1', title: '다음 달', onclick: () => go(1) }, '▶'),
      h('button', { class: 'sm ghost', 'data-noic': '1', onclick: () => { SC.ym = null; redraw(); } }, '오늘'), h('span', { class: 'muted' }, `이 달 일정 ${inMonth.length}개`)),
    h('div', { class: 'sc-tools' },
      h('div', { class: 'cz-seg' }, [['cal', '달력'], ['list', '목록']].map(([v, n]) => h('button', { type: 'button', class: SC.view === v ? 'on' : '', onclick: () => { SC.view = v; try { localStorage.setItem('sched_view', v); } catch (e) { /* 저장 안 됨 */ } redraw(); } }, n))),
      h('label', { class: 'sc-chk' }, h('input', { type: 'checkbox', checked: SC.we, onchange: (e) => { SC.we = e.target.checked; try { localStorage.setItem('sched_we', SC.we ? '1' : '0'); } catch (x) { /* 저장 안 됨 */ } redraw(); } }), '주말'),
      h('button', { class: 'sm primary', title: '다른 사이트에서 내려받은 우리 반 일정 파일(.xlsx·.csv)로 한 번에 등록해요', onclick: () => importDialog(redraw) }, '파일로 일괄 등록'),
      h('button', { class: 'sm ghost', 'data-noic': '1', disabled: !all.length, onclick: () => clearDialog(Y, M, redraw) }, '일정 지우기…')));

  if (SC.view === 'list') {
    const rows = inMonth.slice().sort((a, b) => a.date.localeCompare(b.date) || a.p - b.p || a.text.localeCompare(b.text));
    let last = '';
    return h('div', null, bar, h('div', { class: 'card' }, rows.length ? h('table', { class: 'sc-list' },
      h('thead', null, h('tr', null, h('th', null, '날짜'), h('th', null, '교시'), h('th', { class: 'l' }, '내용'), h('th', { title: '학급보드판 "다가오는 일정"에 보이기' }, '보드판'), h('th', null, ''))),
      h('tbody', null, rows.map((e) => { const first = e.date !== last; last = e.date; return h('tr', { class: (first ? 'first' : '') + (e.date < today ? ' past' : '') + (e.date === today ? ' today' : '') },
        h('td', null, first ? mdw(e.date) : ''), h('td', null, pName(e.p)), h('td', { class: 'l' }, (e.notice ? '📌 ' : '') + e.text, e.imp ? h('span', { class: 'sc-imp' }, '가져옴') : null),
        h('td', null, h('label', { class: 'sc-bdtg', title: e.notice ? '📌 공지는 항상 보여요' : '학급보드판에 보이기' }, h('input', { type: 'checkbox', checked: e.board, disabled: e.notice, onchange: (ev) => { put({ ...e, board: ev.target.checked }); save(); redraw(); } }))),
        h('td', null, h('button', { class: 'sm ghost has-ic ic-only', 'data-noic': '1', title: '고치기', onclick: () => cellDialog(e.date, e.p, P, redraw) }, APP.icon('pencil'), '고치기'),
          h('button', { class: 'sm ghost', 'data-noic': '1', title: '지우기', onclick: () => { delete SC.data.ev[e.id]; save(); redraw(); } }, '✕'))); })))
      : h('div', { class: 'muted', style: 'padding:20px;text-align:center' }, '이 달에 등록된 일정이 없어요. 달력에서 칸을 누르거나 "파일로 일괄 등록"을 눌러 주세요.')));
  }

  // 달력: 그 달의 날이 하나라도 있는 주만 (월요일 시작)
  const first = new Date(Y, M, 1), start = new Date(Y, M, 1 - ((first.getDay() + 6) % 7)), weeks = [];
  for (let w = new Date(start); w <= new Date(Y, M + 1, 0); w.setDate(w.getDate() + 7)) {
    const days = Array.from({ length: nDays }, (_, i) => new Date(w.getFullYear(), w.getMonth(), w.getDate() + i));
    if (days.some((d) => d.getMonth() === M)) weeks.push(days);
  }
  const cell = (d, p) => {
    const ds = ymd(d), list = byCell.get(ds + '|' + p) || [], out = d.getMonth() !== M;
    return h('td', { class: 'sc-c' + (out ? ' out' : '') + (ds === today ? ' today' : '') + (list.length ? ' has' : ''), title: `${mdw(ds)} ${pName(p)} — 눌러서 일정 적기`, onclick: () => cellDialog(ds, p, P, redraw) },
      list.map((e) => h('div', { class: 'sc-it' + (e.imp ? ' imp' : '') + (e.notice ? ' notice' : '') + (e.board ? ' bd' : ''), title: e.board ? '학급보드판에 보이는 일정' : '' }, (e.notice ? '📌 ' : '') + e.text)));
  };
  const table = h('table', { class: 'sc-cal' + (SC.we ? ' we' : '') },
    h('colgroup', null, h('col', { class: 'sc-colh' }), Array.from({ length: nDays }, () => h('col'))),
    h('thead', null, h('tr', null, h('th', null, '구분'), Array.from({ length: nDays }, (_, i) => h('th', { class: i === 5 ? 'sat' : i === 6 ? 'sun' : '' }, WD[(i + 1) % 7] + '요일')))),
    weeks.map((days, wi) => h('tbody', { class: 'wk ' + (wi % 2 ? 'wk-b' : 'wk-a') },
      h('tr', { class: 'sc-dr' }, h('th', null, '날짜'), days.map((d) => { const ds = ymd(d); return h('td', { class: (d.getMonth() !== M ? 'out' : '') + (ds === today ? ' today' : '') + (d.getDay() === 6 ? ' sat' : d.getDay() === 0 ? ' sun' : '') }, `${d.getDate()}일`, ds === today ? h('span', { class: 'sc-todaytag' }, '오늘') : null); })),
      h('tr', { class: 'sc-pr sc-day' }, h('th', null, '일정'), days.map((d) => cell(d, 0))),
      Array.from({ length: P }, (_, k) => h('tr', { class: 'sc-pr' + (k % 2 ? '' : ' alt') }, h('th', null, `${k + 1}교시`), days.map((d) => cell(d, k + 1)))))));
  return h('div', null, bar, h('div', { class: 'card sc-calcard' }, h('div', { class: 'sc-scroll' }, table),
    h('div', { class: 'muted sc-help' }, '칸을 누르면 일정을 적거나 고칠 수 있어요. "일정" 줄에는 교시와 상관없는 학급 일정을 적어요. ', h('span', { class: 'sc-it bd sc-legend' }, '왼쪽에 초록 줄'), ' 이 있는 일정만 학급보드판 "다가오는 일정"에 보여요 (칸을 눌러 "보드판에 보이기"를 켜고 꺼요). 📌 공지는 날짜 전까지 계속 보여요.')));
}
})();
