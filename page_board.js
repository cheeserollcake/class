/* 학급보드판 (제출확인 화면 오른쪽)
   - 글상자(글씨 색·크기·굵기), 이미지(QR코드 등 붙여넣기/올리기), 제출확인판·다가오는 일정 불러오기
   - 기본은 열 맞춤 배치, 끌어서 옮기면 자유 배치. 화면 크기마다 배치를 따로 기억 */
(() => {
'use strict';
const APP = window.APP;
const { h, toast, errMsg } = APP;

/* 보드가 여러 개: 'board:index' = { boards:[{id,name}], cur }, 보드 내용 = 'board:main'(첫 보드) 또는 'board:b:<id>' */
const keyOf = (id) => (id === 'main' ? 'board:main' : 'board:b:' + id);
const B = { data: null, loading: null, imgs: {}, panel: null, canvas: null, focus: null, H: 0, index: null, cache: {} };
APP._boardState = () => B;
/* 학급보드판만 전체화면으로 (옆 메뉴 없이 보드판과 위쪽 도구만 보이고, 그대로 고칠 수 있음. Esc로 나가기) */
const fsTitle = () => (document.fullscreenElement ? '전체화면 끝내기 (Esc)' : '전체화면');
const newWin = () => h('button', { class: 'sm has-ic ic-only bd-fs', 'data-noic': '1', title: fsTitle(), onclick: () => {
  if (document.fullscreenElement) return document.exitFullscreen();
  const w = (B.panel && B.panel.closest('.bd-page')) || B.panel;
  if (w && w.requestFullscreen) w.requestFullscreen().catch(() => toast('이 브라우저에서는 전체화면을 쓸 수 없어요', true));
  else toast('이 브라우저에서는 전체화면을 쓸 수 없어요', true);
} }, APP.icon(document.fullscreenElement ? 'fsexit' : 'newwin'), '전체화면');
/* 한눈에 보기: 상자 위치는 그대로 두고, 보드 전체가 한 화면에 들어오도록 화면만 줄여서 보여 줌 (켜 두면 상자를 더하거나 창 크기를 바꿔도 자동으로 다시 맞춤) */
const fitTitle = () => (B.fit ? '한눈에 보기 끄기 (원래 크기로)' : '한눈에 보기 — 모든 내용이 한 화면에 들어오게 줄여서 보여요');
const fitBtn = () => { const b = h('button', { class: 'sm has-ic ic-only bd-fit' + (B.fit ? ' primary' : ''), 'data-noic': '1', title: fitTitle(), onclick: () => { B.fit = !B.fit; b.classList.toggle('primary', B.fit); b.title = fitTitle(); place(); } }, APP.icon('picfit'), '한눈에 보기'); return b; };
const def = () => ({ items: [], layouts: {}, cfg: { showSubmit: false, submitIds: [], showEvents: false }, events: [], locked: false });
const uid = () => 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const PERIODS = [1, 2, 3, 4, 5, 6];
const COLORS = ['#1f2937', '#e5484d', '#2f6fed', '#16a34a', '#f59e0b', '#9333ea', '#ec4899', '#ffffff'];
const SIZES = [14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80];
const norm = (v) => { const d = Object.assign(def(), v || {}); d.cfg = Object.assign(def().cfg, d.cfg); return d; };

async function load() {
  if (B.data && !B.bad) return B.data;
  if (!B.loading) B.loading = (async () => {
    try {
      const v = await APP.kvGet(['board:index']);
      B.index = v['board:index'] && Array.isArray(v['board:index'].boards) && v['board:index'].boards.length ? v['board:index'] : { boards: [{ id: 'main', name: '보드 1' }], cur: 'main' };
      if (!B.index.boards.some((b) => b.id === B.index.cur)) B.index.cur = B.index.boards[0].id;
      const k = keyOf(B.index.cur), d = await APP.kvGet([k]);
      B.data = B.cache[B.index.cur] = norm(d[k]); B.bad = false;
    } catch (e) {
      // 불러오기에 실패했을 때 빈 보드로 덮어써 버리지 않도록: 이 상태에서는 저장하지 않고, 다음에 열 때 다시 불러옴
      B.index = B.index || { boards: [{ id: 'main', name: '보드 1' }], cur: 'main' }; B.data = norm(null); B.bad = true;
      toast('학급보드판을 불러오지 못했어요. 저장은 하지 않아요. 잠시 뒤 이 메뉴를 다시 열어 주세요.', true);
    }
    B.loading = null;
    return B.data;
  })();
  return B.loading;
}
let saveT = null;
let savePend = null;
function save() {
  if (B.bad) { toast('보드를 불러오지 못한 상태라 저장하지 않았어요. 다시 열어 주세요.', true); return; }
  clearTimeout(saveT);
  try { captureShapes(); } catch (e) { /* 모양 기억 실패해도 저장은 */ }
  const id = B.index.cur, data = B.data;
  savePend = async () => {
    savePend = null;
    try { await APP.kvSet(keyOf(id), data); }
    catch (e) { toast(e.message === 'TOOBIG' ? '학급보드판 내용이 너무 많아요. 글상자를 조금 지워 주세요.' : errMsg(e), true); }
  };
  saveT = setTimeout(() => savePend && savePend(), 700);
}
// 창을 닫거나 다른 탭으로 갈 때 기다리던 저장을 바로 보내기
const flushSave = () => { if (savePend) { clearTimeout(saveT); savePend(); } };
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
const saveIndex = () => APP.kvSet('board:index', B.index).catch((e) => toast(errMsg(e), true));
async function flush() { if (B.bad) return; if (saveT) { clearTimeout(saveT); saveT = null; try { await APP.kvSet(keyOf(B.index.cur), B.data); } catch (e) { /* 다음에 */ } } }
// 다른 창이 보드를 바꿨을 때: 내 쪽 저장을 먼저 끝내고, 다음 화면 그리기 때 서버의 최신 내용을 다시 읽음
APP.onRefresh(async (keys) => {
  if (keys && keys.length && !keys.some((k) => k === '*' || /^board:/.test(k))) return;
  if (saveT || savePend) { clearTimeout(saveT); saveT = null; if (savePend) await savePend(); }
  B.data = null; B.cache = {}; B.loading = null; B.bad = false;
});
async function switchTo(id) {
  await flush();
  B.index.cur = id; saveIndex(); B.focus = null;
  B.bad = false;
  if (!B.cache[id]) { try { const k = keyOf(id), d = await APP.kvGet([k]); B.cache[id] = norm(d[k]); } catch (e) { B.cache[id] = norm(null); B.bad = true; toast('보드를 불러오지 못했어요. 저장은 하지 않아요.', true); } }
  B.data = B.cache[id]; render();
}
async function addBoard() {
  const name = await uiPrompt('새 보드 이름', `보드 ${B.index.boards.length + 1}`); if (!name || !name.trim()) return;
  const id = 'b' + Date.now().toString(36);
  B.index.boards.push({ id, name: name.trim().slice(0, 20) });
  B.cache[id] = norm(null);
  await switchTo(id); save();
  toast(`"${name.trim()}" 보드를 만들었어요`);
}
async function removeBoard() {
  if (B.index.boards.length < 2) return toast('보드가 하나뿐이라 지울 수 없어요', true);
  const cur = B.index.boards.find((b) => b.id === B.index.cur);
  if (!await uiConfirm(`"${cur.name}" 보드를 지울까요? 안의 글상자·이미지도 모두 지워져요.`)) return;
  clearTimeout(saveT); saveT = null;
  B.data.items.filter((it) => it.type === 'image' && it.fileId).forEach((it) => APP.api('delFile', { fileId: it.fileId }).catch(() => {}));
  try { await APP.kvDel(keyOf(cur.id)); } catch (e) { /* 이미 없음 */ }
  B.index.boards = B.index.boards.filter((b) => b !== cur); delete B.cache[cur.id];
  await switchTo(B.index.boards[0].id);
}

/* ---------- 날짜 ---------- */
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const mdw = (s) => { const d = new Date(s + 'T00:00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`; };
function upcoming() {
  const t = new Date(), today = ymd(t), end = ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + 7));
  return (B.data.events || []).filter((e) => e.date >= today && (e.date <= end || e.notice)).sort((a, b) => a.date.localeCompare(b.date) || (a.periods[0] || 0) - (b.periods[0] || 0));
}

/* ---------- 글상자 HTML 정리 (허용: b, strong, span[style], br, div) ---------- */
function cleanHtml(html) {
  const t = document.createElement('template'); t.innerHTML = html;
  const walk = (n) => [...n.childNodes].forEach((c) => {
    if (c.nodeType === 3) return;
    if (c.nodeType !== 1) { c.remove(); return; }
    const tag = c.tagName.toLowerCase();
    if (!['b', 'strong', 'span', 'br', 'div', 'font', 'p', 'u', 'i', 'em', 'a'].includes(tag)) { c.replaceWith(...c.childNodes); walk(n); return; }
    const st = c.getAttribute('style') || '', color = c.getAttribute('color'), href = c.getAttribute('href') || '';
    [...c.attributes].forEach((a) => c.removeAttribute(a.name));
    if (tag === 'a') { if (!safeUrl(href)) { c.replaceWith(...c.childNodes); walk(n); return; } c.setAttribute('href', href); c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener'); }
    const keep = st.split(';').map((x) => x.trim()).filter((x) => /^(color|font-size|font-weight|font-style|text-decoration|text-decoration-line)\s*:\s*[#\w(),.\s%-]+$/i.test(x)).join(';');
    if (keep) c.setAttribute('style', keep);
    if (tag === 'font' && color) c.setAttribute('style', (keep ? keep + ';' : '') + 'color:' + color.replace(/[^#\w]/g, ''));
    walk(c);
  });
  walk(t.content);
  return t.innerHTML.slice(0, 6000);
}

/* ---------- 링크 ---------- */
const URL_RE = /https?:\/\/[^\s<>"']+/g;
const safeUrl = (u) => /^https?:\/\/[^\s<>"']+$/i.test(String(u || '').trim());
const trimUrl = (u) => u.replace(/[.,!?)\]}'"’”。、]+$/, '');
function openLink(u) { if (safeUrl(u)) window.open(u, '_blank', 'noopener'); }
/* 글상자 안의 https:// 로 시작하는 글을 링크로 바꾸기 (이미 있는 링크는 글과 주소를 맞춤) */
function linkify(root) {
  root.querySelectorAll('a').forEach((a) => {
    const t = (a.textContent || '').trim();
    if (safeUrl(t) && trimUrl(t) === t) { a.setAttribute('href', t); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); } else a.replaceWith(...a.childNodes);
  });
  root.normalize();
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
  while (tw.nextNode()) if (!tw.currentNode.parentElement.closest('a')) nodes.push(tw.currentNode);
  nodes.forEach((tn) => {
    const v = tn.nodeValue; URL_RE.lastIndex = 0; if (!URL_RE.test(v)) return;
    const frag = document.createDocumentFragment(); let last = 0; URL_RE.lastIndex = 0; let m;
    while ((m = URL_RE.exec(v))) {
      const u = trimUrl(m[0]); if (!u.replace(/^https?:\/\//, '')) continue;
      frag.append(v.slice(last, m.index));
      const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.textContent = u; frag.append(a);
      last = m.index + u.length;
    }
    frag.append(v.slice(last)); tn.replaceWith(frag);
  });
  return root;
}
const linkHtml = (html) => { const t = document.createElement('div'); t.innerHTML = cleanHtml(html); linkify(t); return t.innerHTML; };

/* ---------- QR 코드 읽기 (브라우저 기능 → 없으면 jsQR) ---------- */
let jsqrP = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (!jsqrP) jsqrP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'; sc.onload = () => (window.jsQR ? res(window.jsQR) : rej(new Error('jsQR'))); sc.onerror = () => { jsqrP = null; rej(new Error('jsQR')); }; document.head.append(sc); });
  return jsqrP;
}
/* 이미지에서 QR 읽기: 원본 크기 → 줄인 크기 → (작으면) 키운 크기 순서로 여러 번 시도
   (예전에는 900px로 줄인 그림에서만 읽어서, 큰 사진·화면 캡처 속 작은 QR을 놓쳤음) */
async function readQRImg(img) {
  const W = img.naturalWidth, H = img.naturalHeight, M = Math.max(W, H);
  const sizes = [Math.min(1, 2400 / M), Math.min(1, 1200 / M), Math.min(1, 700 / M)];
  if (M < 500) sizes.push(Math.min(3, 900 / M));
  const seen = new Set();
  for (const k of sizes) {
    const w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k)); if (seen.has(w)) continue; seen.add(w);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, hh); cx.imageSmoothingEnabled = k < 1; cx.drawImage(img, 0, 0, w, hh);
    const t = await readQR(cv); if (t) return t;
  }
  return '';
}
/* QR 글자 → 링크 (https:// 없이 "www.…", "forms.gle/…"처럼 적힌 것도 링크로) */
function qrLink(t) {
  t = String(t || '').trim(); if (!t) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t) && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t)) t = 'https://' + t;
  return safeUrl(t) ? t : '';
}
/* 예전에 붙인 이미지 중 링크가 없는 것: 한 번 더 QR을 읽어 보고, 찾으면 링크를 걸어 둠 */
async function recheckQR(it, img) {
  if (it.link || it.qrChecked) return;
  it.qrChecked = 1;
  const q = qrLink(await readQRImg(img).catch(() => ''));
  if (q) { it.link = q; save(); render(); toast('이미지 속 QR 코드를 읽어 링크를 걸었어요'); } else save();
}
async function readQR(cv) {
  // 1) 사이트에 들어 있는 해독기 (꾸민 QR·점 모양 QR도 읽음, 인터넷 필요 없음)
  try { const t = window.QRDecode && window.QRDecode.fromCanvas(cv); if (t) return String(t).trim(); } catch (e) { /* 다음 방법 */ }
  try {
    if ('BarcodeDetector' in window) {
      const f = await window.BarcodeDetector.getSupportedFormats();
      if (f.includes('qr_code')) { const r = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(cv); if (r[0] && r[0].rawValue) return r[0].rawValue.trim(); }
    }
  } catch (e) { /* 다음 방법 */ }
  try {
    const jsQR = await loadJsQR(), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
    const r = jsQR(d.data, cv.width, cv.height, { inversionAttempts: 'attemptBoth' }); if (r && r.data) return String(r.data).trim();
  } catch (e) { /* 못 읽음 */ }
  return '';
}

const boxStyle = (st) => `color:${st.color || '#1f2937'};font-size:${st.size || 20}px;font-weight:${st.bold ? 700 : 400};font-style:${st.italic ? 'italic' : 'normal'};text-decoration:${st.underline ? 'underline' : 'none'}`;

/* ---------- 위젯 목록 맞추기 (설정에 따라 제출확인판·일정 상자 추가/제거) ---------- */
function syncWidgets() {
  const d = B.data, want = [];
  if (d.cfg.showEvents) want.push('w-events');
  if (d.cfg.showSubmit) (d.cfg.submitIds || []).forEach((id) => { if (APP.S.boards.some((b) => b.id === id)) want.push('w-sub-' + id); });
  d.items = d.items.filter((it) => it.type !== 'widget' || want.includes(it.id));
  want.forEach((id) => { if (!d.items.some((it) => it.id === id)) d.items.unshift({ id, type: 'widget' }); });
}

/* ---------- 배치 ---------- */
const bucketOf = (W) => String(Math.round(W / 60) * 60);
/* 배치는 계정에 하나만 저장(main): 어느 화면에서 열어도 같은 배치를 화면 너비에 맞춰 크기만 바꿔 보여 줌
   (예전처럼 화면 너비마다 따로 저장하면, 너비가 몇 px만 달라져도 다른 배치가 나와서 정렬이 바뀌어 보였음) */
const MAINK = 'main';
const realKeys = (L) => L && Object.keys(L).some((x) => x[0] !== '_');
function mainLayout() {
  const L = B.data.layouts || (B.data.layouts = {});
  if (realKeys(L[MAINK]) && L[MAINK]._w) return L[MAINK];
  // 예전 배치 옮기기: 가장 넓은 화면에서 저장한 배치를 기준으로
  const keys = Object.keys(L).filter((k) => k !== MAINK && realKeys(L[k]) && Number(k)).sort((a, b) => Number(b) - Number(a));
  if (!keys.length) return null;
  const src = L[keys[0]], m = { ...JSON.parse(JSON.stringify(src)), _w: Number(keys[0]), _z: src._z || 1 };
  B.data.layouts = { [MAINK]: m };
  return m;
}
/* 묶음 모양: 묶인 상자들의 서로 간 위치를 기억해서, 어느 화면 크기에서도 같은 모양으로 놓기 */
function groupsNow() {
  const g = {}; B.data.items.forEach((it) => { if (it.g) (g[it.g] = g[it.g] || []).push(it.id); });
  Object.keys(g).forEach((k) => { if (g[k].length < 2) delete g[k]; });
  return g;
}
function relOf(ids, P) {
  if (!P || !ids.every((id) => P[id])) return null;
  const x0 = Math.min(...ids.map((id) => P[id].x)), y0 = Math.min(...ids.map((id) => P[id].y)), rel = {};
  ids.forEach((id) => { const p = P[id]; rel[id] = { dx: p.x - x0, dy: p.y - y0, w: p.w, ...(p.h ? { h: p.h } : {}) }; });
  return rel;
}
function shapeOf(gid, ids) {
  const S = B.data.gshape && B.data.gshape[gid];
  if (S && ids.every((id) => S[id])) return S;
  // 예전에 묶은 것: 가장 넓은 화면의 배치를 기준으로
  const L = B.data.layouts, keys = Object.keys(L).filter((k) => ids.every((id) => L[k] && L[k][id])).sort((a, b) => Number(b) - Number(a));
  return keys.length ? relOf(ids, L[keys[0]]) : null;
}
function captureShapes() {
  if (!B.data || !B.canvas) return;
  const G = groupsNow(), L = mainLayout();
  const src = L || B.cur;
  const out = {};
  Object.entries(G).forEach(([gid, ids]) => { const r = relOf(ids, src) || shapeOf(gid, ids); if (r) out[gid] = r; });
  B.data.gshape = out;
}
function applyShapes(pos, store) {
  const out = { ...pos };
  Object.entries(groupsNow()).forEach(([gid, ids]) => {
    const sh = shapeOf(gid, ids); if (!sh) return;
    const have = ids.filter((id) => out[id]); if (!have.length) return;
    const ax = Math.min(...have.map((id) => out[id].x)), ay = Math.min(...have.map((id) => out[id].y));
    ids.forEach((id) => { const r = sh[id]; const np = { x: ax + r.dx, y: ay + r.dy, w: r.w, ...(r.h ? { h: r.h } : {}) }; out[id] = np; if (store) store[id] = { ...np }; });
  });
  return out;
}
function autoLayout(W) {
  const gap = 10, cols = Math.max(1, Math.floor((W + gap) / (230 + gap))), cw = (W - gap * (cols - 1)) / cols, colY = Array(cols).fill(0), pos = {};
  const G = groupsNow(), done = new Set();
  B.data.items.forEach((it) => {
    const el = B.inner.querySelector(`[data-id="${it.id}"]`); if (!el) return;
    if (it.g && G[it.g]) {   // 묶음은 모양 그대로 한 덩어리로
      if (done.has(it.g)) return; done.add(it.g);
      const ids = G[it.g], sh = shapeOf(it.g, ids);
      if (sh) {
        let bw = 0, bh = 0;
        ids.forEach((id) => { const e = B.inner.querySelector(`[data-id="${id}"]`), r = sh[id]; if (!e) return; e.style.width = r.w + 'px'; e.style.height = r.h ? r.h + 'px' : ''; bw = Math.max(bw, r.dx + r.w); bh = Math.max(bh, r.dy + (r.h || e.offsetHeight)); });
        const k = Math.min(cols, Math.max(1, Math.ceil((bw + gap) / (cw + gap))));
        let best = 0, by = Infinity;
        for (let c = 0; c + k <= cols; c++) { const y = Math.max(...colY.slice(c, c + k)); if (y < by) { by = y; best = c; } }
        const x0 = best * (cw + gap);
        ids.forEach((id) => { const r = sh[id]; pos[id] = { x: x0 + r.dx, y: by + r.dy, w: r.w, ...(r.h ? { h: r.h } : {}) }; });
        for (let c = best; c < best + k; c++) colY[c] = by + bh + gap;
        return;
      }
    }
    const w = it.type === 'image' ? Math.min(cw, it.w || cw) : cw;
    el.style.width = w + 'px'; el.style.height = '';
    if (it.type === 'widget') fitSub(el, false);
    const c = colY.indexOf(Math.min(...colY));
    pos[it.id] = { x: c * (cw + gap) + (cw - w) / 2, y: colY[c], w };
    colY[c] += el.offsetHeight + gap;
  });
  return pos;
}
/* 배치 정하기
   - 이 화면 크기에 저장한 배치가 있으면 그대로
   - 없고 다른 크기의 배치가 있으면, 그 배치를 통째로 비율에 맞게 줄이거나 늘려서(모양 그대로) 화면 안에 모으기
   - 아무 배치도 없으면 열 맞춤 자동 정렬 */
function place() {
  if (!B.canvas || !B.canvas.isConnected) return;
  const W = B.canvas.clientWidth, H = B.canvas.clientHeight;
  let pos, z = 1;
  B.inner.style.zoom = 1;
  const M = mainLayout();
  if (M) { pos = M; z = (M._z || 1) * (W / M._w); }
  const auto = !pos;
  if (auto) {   // 자동 정렬: 열 수를 늘려 가며 한 화면(세로)에 다 들어가게
    z = 1; pos = autoLayout(W);
    const hOf = (ps) => Math.max(0, ...Object.keys(ps).map((id) => { const e = B.inner.querySelector(`[data-id="${id}"]`); return ps[id].y + (e ? e.offsetHeight : 0); }));
    for (let i = 0; i < 12 && H > 120 && hOf(pos) * z > H && z > 0.4; i++) { z = Math.max(0.4, z * 0.9); pos = autoLayout(W / z); }
  }
  pos = applyShapes(pos, M);   // 묶음은 어느 화면에서도 같은 모양
  // 새로 생긴 상자는 지금 보이는 화면의 왼쪽 위에
  const els = {}; B.inner.querySelectorAll('.bi').forEach((e) => { els[e.dataset.id] = e; });
  const cur = {}; let nNew = 0;
  B.data.items.forEach((it) => {
    const el = els[it.id]; if (!el) return;
    let p = pos[it.id];
    if (!p) {   // 새 상자: 지금 보이는 화면에서 다른 상자와 겹치지 않는 첫 자리
      const w = Math.min(240, W / z); el.style.width = w + 'px'; const hh = el.offsetHeight || 60;
      const x0 = B.canvas.scrollLeft / z + 10, y0 = B.canvas.scrollTop / z + 10, vw = W / z, vh = Math.max(H / z, 400);
      const rects = Object.entries(cur).concat(Object.entries(pos).filter(([id]) => !cur[id] && els[id])).map(([id, q]) => ({ x: q.x, y: q.y, w: q.w || 200, h: (els[id] && els[id].offsetHeight) || q.h || 60 }));
      const free = (x, y) => rects.every((r) => x + w + 6 <= r.x || r.x + r.w + 6 <= x || y + hh + 6 <= r.y || r.y + r.h + 6 <= y);
      let spot = null;
      for (let y = y0; !spot && y < y0 + vh * 3; y += 20) for (let x = x0; x + w <= x0 + Math.max(vw - 10, w); x += 20) if (free(x, y)) { spot = { x, y }; break; }
      p = { ...(spot || { x: x0 + nNew * 20, y: y0 + nNew * 20 }), w }; nNew++;
    }
    el.style.width = p.w + 'px'; el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
    el.style.height = p.h && it.type !== 'image' ? p.h + 'px' : '';
    if (it.type === 'widget') { fitSub(el, !!p.h); fitEvents(el); }
    cur[it.id] = { x: p.x, y: p.y, w: p.w, ...(p.h ? { h: p.h } : {}) };
  });
  z = Math.max(0.15, Math.min(z, 3));   // 화면 너비에 비례해서 전체 크기를 줄이거나 키움 (배치는 그대로)
  let zv = z;   // 지금 화면에 보이는 배율 (한눈에 보기를 켜면 z보다 더 줄어듦. 저장되는 배치의 기준 배율 z는 그대로)
  if (B.fit && B.data.items.length) {
    let l = 0, t = 0, r = 0, b = 0;
    B.data.items.forEach((it) => { const p = cur[it.id], el = els[it.id]; if (!p || !el) return; l = Math.min(l, p.x); t = Math.min(t, p.y); r = Math.max(r, p.x + p.w); b = Math.max(b, p.y + (el.offsetHeight || p.h || 0)); });
    const zf = Math.min(W / (r - l + 24), H / (b - t + 24));
    if (isFinite(zf) && zf > 0) zv = Math.min(z, Math.max(0.15, zf));
  }
  B.inner.style.zoom = zv;
  B.cur = cur; B.z = zv; B.zBase = z; B.auto = auto;
  // 처음 자동 정렬한 배치나 새로 생긴 상자 자리도 계정에 저장해서 다음에 열 때 그대로
  if (B.data.items.length && (!M || B.data.items.some((it) => cur[it.id] && !M[it.id]))) {
    const m = M || { _w: W, _z: z };
    Object.entries(cur).forEach(([id, p]) => { if (!m[id]) m[id] = { ...p }; });
    B.data.layouts = { [MAINK]: m }; save();
  }
  sizeInner(); updateGbox();
  if (B.fit) { B.canvas.scrollLeft = 0; B.canvas.scrollTop = 0; }
}
/* 보드는 끝없이 넓음: 화면 밖으로 치운 상자까지 스크롤(또는 바탕을 끌어서)로 볼 수 있게 크기 맞추기 */
function sizeInner(extraX, extraY) {
  const z = B.z || 1; let r = 0, b = 0;
  B.inner.querySelectorAll('.bi').forEach((e) => { r = Math.max(r, e.offsetLeft + e.offsetWidth); b = Math.max(b, e.offsetTop + e.offsetHeight); });
  const cw = B.canvas.clientWidth / z, ch = B.canvas.clientHeight / z;
  const fit = (v, c, ex) => Math.floor((v <= c + 2 ? c - 1 : v + 20) + (ex || 0));
  B.inner.style.width = fit(r, cw, extraX) + 'px';
  B.inner.style.height = fit(b, ch, extraY) + 'px';
}
/* 이 화면 크기의 배치로 지금 모습을 저장 (끌기·크기 바꾸기 시작할 때) */
function pin() {
  const M = mainLayout(); if (M) return M;
  B.data.layouts = { [MAINK]: { ...JSON.parse(JSON.stringify(B.cur || {})), _w: B.canvas.clientWidth, _z: B.zBase || B.z || 1 } };
  return B.data.layouts[MAINK];
}

/* ---------- 상자 그리기 ---------- */
function widgetBody(it, ctx) {
  if (it.id === 'w-events') {
    const list = upcoming();
    const go = (e) => { e.stopPropagation(); settings('events'); };
    return h('div', { class: 'bw-events', title: '눌러서 일정 고치기', onclick: go }, h('div', { class: 'bw-title' }, '다가오는 일정', h('span', { class: 'bw-edit' }, '✎ 일정')),
      list.length ? list.map((e) => h('div', { class: 'bw-ev' + (e.notice ? ' notice' : '') },
        h('div', { class: 'bw-ev-date' }, (e.notice ? '📌 ' : '') + mdw(e.date) + (e.periods.length ? ` · ${e.periods.join(',')}교시` : '')),
        h('div', { class: 'bw-ev-text' }, e.text))) : h('div', { class: 'muted' }, '1주일 안에 일정이 없어요.'));
  }
  const b = APP.S.boards.find((x) => 'w-sub-' + x.id === it.id);
  if (!b) return h('div', { class: 'muted' }, '제출확인판이 없어요.');
  const roster = ctx.roster();
  B.wOpen = B.wOpen || new Set();
  const wl = b.locked || !B.wOpen.has(b.id);   // 보드에서는 열 때마다 잠긴 채로 시작
  const done = new Set(b.done || []), green = new Set(b.green || []);
  const count = h('span', { class: 'bw-count' });
  const upCount = () => { count.textContent = ` ${done.size + green.size}/${roster.length}`; };
  const commit = () => { b.done = [...done].sort((x, y) => x - y); b.green = [...green].sort((x, y) => x - y); upCount(); APP.queueBoardSave(b); };
  const paint = (c, n) => { c.classList.toggle('done', done.has(n)); c.classList.toggle('green', green.has(n)); };
  const cells = roster.map((st) => {
    const c = h('span', { class: 'bw-cell' }, h('span', null, ctx.name(st)));
    paint(c, st.num);
    let t = null;
    c.addEventListener('click', (e) => {
      e.stopPropagation();
      if (b.locked || !B.wOpen.has(b.id)) return toast('잠금을 풀어야 누를 수 있어요');
      b.doneAt = b.doneAt || {};
      if (t) { clearTimeout(t); t = null; done.delete(st.num); delete b.doneAt[st.num]; green.add(st.num); paint(c, st.num); commit(); return; }   // 두 번 → 연두색
      t = setTimeout(() => {
        t = null;
        if (green.has(st.num)) { green.delete(st.num); done.add(st.num); b.doneAt[st.num] = Date.now(); }
        else if (done.has(st.num)) { done.delete(st.num); delete b.doneAt[st.num]; } else { done.add(st.num); b.doneAt[st.num] = Date.now(); }
        paint(c, st.num); commit();
      }, 260);
    });
    return c;
  });
  upCount();
  const lockBtn = h('button', { class: 'bw-lock' + (wl ? ' on' : ''), 'data-noic': '1', title: wl ? '잠금 풀기' : '잠그기 (누르지 못하게)', onclick: (e) => {
    e.stopPropagation();
    if (wl) { B.wOpen.add(b.id); if (b.locked) { b.locked = false; APP.queueBoardSave(b); } } else B.wOpen.delete(b.id);
    refresh();
  } }, APP.lockIc(wl));
  return h('div', { class: 'bw-sub' + (wl ? ' locked' : '') }, h('div', { class: 'bw-title' }, h('span', null, b.title || '제목 없는 제출판'), count, h('span', { style: 'flex:1' }), lockBtn),
    h('div', { class: 'bw-cells' }, cells));
}
/* 제출판 이름 카드: 모두 같은 크기로, 상자 크기에 맞게 */
/* 다가오는 일정: 상자 크기에 맞춰 글씨 크기 줄이기 (잘리지 않게) */
function fitEvents(el) {
  const box = el.querySelector('.bw-events'); if (!box) return;
  let k = 1; el.style.setProperty('--evk', 1);
  if (!el.style.height) return;
  for (let i = 0; i < 14 && el.scrollHeight > el.clientHeight + 1 && k > 0.45; i++) { k -= 0.05; el.style.setProperty('--evk', k.toFixed(2)); }
}
function fitSub(el, hasH) {
  const grid = el.querySelector('.bw-cells'); if (!grid) return;
  const n = grid.children.length; if (!n) return;
  const L = Math.max(2, ...[...grid.children].map((c) => [...c.textContent].length)), W = grid.clientWidth, gap = 4;
  let best = null;
  if (hasH) {
    const H = el.clientHeight - grid.offsetTop - 12;
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), cw = (W - gap * (c - 1)) / c, ch = (H - gap * (r - 1)) / r; if (cw <= 0 || ch <= 0) continue; const f = Math.min(ch * 0.5, cw / (L + 0.8), 60); if (!best || f > best.f) best = { c, ch, f }; }
  }
  if (!best) { const f = 13, cw = f * (L + 0.8) + 4, c = Math.max(1, Math.floor((W + gap) / (cw + gap))); best = { c, ch: 28, f }; }
  grid.style.gridTemplateColumns = `repeat(${best.c}, 1fr)`; grid.style.gridAutoRows = Math.max(18, Math.floor(best.ch)) + 'px'; grid.style.fontSize = Math.max(10, Math.floor(best.f)) + 'px';
  // 이름 글씨는 칸 크기에 맞춰 CSS가 정함 (휴대폰 축소 보기에서도 칸을 넘지 않게)
  grid.style.setProperty('--nmL', String(L + 0.6)); grid.classList.add('fitc');
}
function itemEl(it, ctx) {
  const locked = B.data.locked;
  const el = h('div', { class: 'bi bi-' + it.type, 'data-id': it.id });
  let body;
  if (it.type === 'text') {
    const st = it.style || {};
    body = h('div', { class: 'bt-text', contenteditable: locked ? 'false' : 'true', style: boxStyle(st), 'data-ph': '글을 쓰세요' });
    body.innerHTML = linkHtml(it.html || '');
    body.addEventListener('input', () => { it.html = cleanHtml(body.innerHTML); save(); });
    // 링크 누르기: 글을 고치는 중이 아니면 새 창으로 열기
    body.addEventListener('pointerdown', (e) => {
      const a = e.target.closest('a'); if (!a || document.activeElement === body) return;
      e.preventDefault(); e.stopPropagation(); select(it.id); openLink(a.getAttribute('href'));
    });
    body.addEventListener('click', (e) => { if (e.target.closest('a') && document.activeElement !== body) e.preventDefault(); });
    body.addEventListener('focus', () => { B.focus = { it, body }; drawTools(); });
    body.addEventListener('blur', () => {
      const nh = linkHtml(body.innerHTML); if (nh !== body.innerHTML) { body.innerHTML = nh; }
      if (cleanHtml(body.innerHTML) !== it.html) { it.html = cleanHtml(body.innerHTML); save(); }
      setTimeout(() => { if (B.focus && B.focus.body === body && !document.activeElement.closest('.bt-tools')) { B.focus = null; drawTools(); } place(); }, 150); });
    body.addEventListener('paste', (e) => { e.preventDefault(); const tx = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, tx); });
  } else if (it.type === 'image') {
    const img = h('img', { alt: '' });
    if (B.imgs[it.fileId]) { img.src = B.imgs[it.fileId]; if (!it.link && !it.qrChecked) img.addEventListener('load', () => recheckQR(it, img), { once: true }); }
    else APP.api('getFile', { fileId: it.fileId }).then((f) => { B.imgs[it.fileId] = `data:${f.mime};base64,${f.data}`; img.src = B.imgs[it.fileId]; img.onload = () => { place(); recheckQR(it, img); }; }).catch(() => { img.alt = '이미지를 불러오지 못했어요'; });
    img.onload = () => place();
    body = h('div', { class: 'bi-img' + (it.link ? ' has-link' : ''), title: it.link ? it.link + ' (누르면 열려요)' : null }, img, it.link ? h('span', { class: 'bi-link' }, '🔗') : null);
    if (it.link) {
      let sx = 0, sy = 0;
      img.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; });
      img.addEventListener('click', (e) => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) < 8) openLink(it.link); });
    }
  } else body = widgetBody(it, ctx);
  el.append(body);
  if (!locked) {
    const grip = h('div', { class: 'bi-grip', title: '끌어서 옮기기' }, '⠿');
    const tools = h('div', { class: 'bi-tools' },
      it.type === 'image' ? [h('button', { title: '링크 걸기', onclick: () => editLink(it) }, '🔗'), h('button', { title: '작게', onclick: () => resize(it, el, 0.85) }, '−'), h('button', { title: '크게', onclick: () => resize(it, el, 1.18) }, '+')] : null,
      it.type === 'widget' ? h('button', { title: '보드에서 빼기', onclick: async () => {
        const ev = it.id === 'w-events', sid = ev ? null : it.id.replace(/^w-sub-/, '');
        if (!await uiConfirm(ev ? '다가오는 일정 상자를 보드에서 뺄까요?\n일정 내용은 지워지지 않고, 설정에서 다시 불러올 수 있어요.' : '이 제출확인판을 보드에서 뺄까요?\n제출확인판 자체는 지워지지 않고, 설정에서 다시 불러올 수 있어요.')) return;
        pushUndo(); const c = B.data.cfg;
        if (ev) c.showEvents = false; else { c.submitIds = (c.submitIds || []).filter((x) => x !== sid); if (!c.submitIds.length) c.showSubmit = false; }
        syncWidgets(); Object.values(B.data.layouts).forEach((L) => { delete L[it.id]; }); save(); render();
      } }, '✕') : h('button', { title: '삭제', onclick: async () => { if (it.type === 'text' && (it.html || '').trim() && !await uiConfirm('이 글상자를 지울까요?')) return; removeItem(it); } }, '✕'));
    const rz = h('div', { class: 'bi-resize', title: '끌어서 크기 바꾸기' });
    el.append(grip, tools, rz);
    grip.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      if (document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
      const add = addKey(ev); if (add || !B.sels.has(it.id)) select(it.id, add);
      if (B.sels.has(it.id)) drag(ev, el, it);
    });
    rz.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      if (it.g) { if (!B.sels.has(it.id)) select(it.id); groupResize(ev); } else { select(it.id); resizeDrag(ev, el, it); }
    });
  }
  el.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('button')) return;
    // 글상자 안이 아닌 곳(테두리·손잡이)을 누르면 글쓰기를 끝내고 상자를 고른 상태로 → 단축키 사용
    if (!ev.target.closest('.bt-text') && document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
    const add = addKey(ev);
    if (add) { ev.preventDefault(); select(it.id, true); }
    else if (!B.sels.has(it.id)) select(it.id);
  });
  if (it.g) el.classList.add('grp');
  if (B.sels && B.sels.has(it.id)) el.classList.add('sel');
  return el;
}
async function editLink(it) {
  const v = await uiPrompt('이미지를 누르면 열릴 주소 (https://…)\n비우면 링크를 없애요', it.link || 'https://');
  if (v === null) return;
  const u = v.trim();
  if (u && u !== 'https://' && !safeUrl(u)) return toast('https:// 로 시작하는 주소를 넣어 주세요', true);
  pushUndo();
  if (u && u !== 'https://') it.link = u; else delete it.link;
  save(); render(); toast(it.link ? '링크를 걸었어요' : '링크를 없앴어요');
}
function resize(it, el, k) {
  const L = pin(), z = B.z || 1, Wu = B.canvas.clientWidth / z, p = L[it.id] || { x: 0, y: 0, w: el.offsetWidth };
  const w = Math.max(60, Math.min(Wu, p.w * k));
  it.w = w; L[it.id] = { ...p, w };
  save(); place();
}
function removeItem(it) {
  pushUndo();
  B.data.items = B.data.items.filter((x) => x !== it);
  Object.values(B.data.layouts).forEach((L) => { delete L[it.id]; });
  if (B.sel === it.id) B.sel = null;
  B.sels.delete(it.id);
  save(); render();
}
/* 모서리를 끌어서 크기 바꾸기 (이미지는 비율 그대로) */
function resizeDrag(ev, el, it) {
  ev.preventDefault(); ev.stopPropagation(); pushUndo();
  const L = pin(), z = B.z || 1, Wu = B.canvas.clientWidth / z;
  const p0 = { ...(L[it.id] || { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth }) }, h0 = p0.h || el.offsetHeight, sx = ev.clientX, sy = ev.clientY;
  ev.target.setPointerCapture(ev.pointerId); el.classList.add('dragging');
  let p = { ...p0 };
  const mv = (e) => {
    const w = Math.max(60, Math.min(Math.max(Wu, 3000), p0.w + (e.clientX - sx) / z));
    p = { ...p0, w };
    if (it.type !== 'image') { p.h = Math.max(40, h0 + (e.clientY - sy) / z); el.style.height = p.h + 'px'; }
    el.style.width = w + 'px';
    if (it.type === "widget") { fitSub(el, !!p.h); fitEvents(el); }
  };
  const up = () => { ev.target.removeEventListener('pointermove', mv); ev.target.removeEventListener('pointerup', up); el.classList.remove('dragging'); if (it.type === 'image') it.w = p.w; L[it.id] = p; save(); place(); };
  ev.target.addEventListener('pointermove', mv); ev.target.addEventListener('pointerup', up);
}
/* ---------- 고르기 · 단축키 (Ctrl+C / X / V / Z) ---------- */
/* 고르기: 묶음에 든 상자를 누르면 묶음 전체가 골라짐. Shift·Ctrl(또는 "여러 개 고르기")로 더하기/빼기 */
const addKey = (ev) => !!(ev.shiftKey || ev.ctrlKey || ev.metaKey || B.multi);
const groupOf = (id) => { const it = B.data.items.find((x) => x.id === id); return it && it.g ? B.data.items.filter((x) => x.g === it.g).map((x) => x.id) : [id]; };
function select(id, add) {
  B.sels = B.sels || new Set();
  if (id == null) { B.sels.clear(); B.sel = null; }
  else {
    const ids = groupOf(id);
    if (add) { const on = B.sels.has(id); ids.forEach((x) => (on ? B.sels.delete(x) : B.sels.add(x))); B.sel = on ? [...B.sels].pop() || null : id; }
    else { B.sels = new Set(ids); B.sel = id; }
  }
  if (B.inner) B.inner.querySelectorAll('.bi').forEach((e) => e.classList.toggle('sel', B.sels.has(e.dataset.id)));
  updateGbox(); drawGroupBtns();
}
const selItems = () => B.data.items.filter((x) => B.sels.has(x.id));
function groupSel() {
  const its = selItems(); if (its.length < 2) return toast('묶을 상자를 2개 이상 골라 주세요 (Shift를 누른 채 누르기)');
  pushUndo(); const g = 'g' + uid(); its.forEach((x) => { x.g = g; });
  B.multi = false; save(); render(); toast(`${its.length}개를 하나로 묶었어요`);
}
function ungroupSel() {
  const its = selItems().filter((x) => x.g); if (!its.length) return;
  pushUndo(); its.forEach((x) => { delete x.g; }); save(); render(); toast('묶음을 풀었어요');
}
let grpBtns = null;
function drawGroupBtns() {
  if (!grpBtns || !B.data || B.data.locked) return;
  const its = B.data.items.filter((x) => B.sels && B.sels.has(x.id));
  const same = its.length > 1 && its.every((x) => x.g && x.g === its[0].g);
  grpBtns.replaceChildren(...[
    h('button', { class: 'sm' + (B.multi ? ' primary' : ''), title: '켜면 누르는 상자마다 더해서 골라요 (컴퓨터는 Shift를 누른 채 눌러도 돼요)', onclick: () => { B.multi = !B.multi; drawGroupBtns(); } }, B.multi ? '여러 개 고르는 중' : '여러 개 고르기'),
    same ? null : h('button', { class: 'sm' + (its.length > 1 ? ' primary' : ''), disabled: its.length < 2, title: its.length > 1 ? 'Ctrl+G' : 'Shift를 누른 채 상자를 2개 이상 고르면 묶을 수 있어요', onclick: groupSel }, its.length > 1 ? `묶기 (${its.length})` : '묶기'),
    its.some((x) => x.g) ? h('button', { class: 'sm', title: 'Ctrl+Shift+G', onclick: ungroupSel }, '묶음 풀기') : null].filter(Boolean));
}
/* 고른 상자들을 감싸는 테두리 + 크기 손잡이 */
function selBox() {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity, n = 0;
  B.inner.querySelectorAll('.bi').forEach((e) => { if (!B.sels.has(e.dataset.id)) return; n++; x1 = Math.min(x1, e.offsetLeft); y1 = Math.min(y1, e.offsetTop); x2 = Math.max(x2, e.offsetLeft + e.offsetWidth); y2 = Math.max(y2, e.offsetTop + e.offsetHeight); });
  return n ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1, n } : null;
}
function updateGbox() {
  if (!B.inner) return;
  if (!B.gbox) {
    const hd = h('div', { class: 'bd-gbox-rz', title: '끌어서 함께 크기 바꾸기' });
    hd.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); groupResize(ev); });
    B.gbox = h('div', { class: 'bd-gbox' }, hd);
  }
  const b = B.sels && B.sels.size > 1 && !(B.data && B.data.locked) ? selBox() : null;
  if (!b || b.n < 2) { B.gbox.remove(); return; }
  if (B.gbox.parentNode !== B.inner) B.inner.append(B.gbox);
  Object.assign(B.gbox.style, { left: b.x - 6 + 'px', top: b.y - 6 + 'px', width: b.w + 12 + 'px', height: b.h + 12 + 'px' });
}
/* 묶음(또는 고른 것들) 크기 함께 바꾸기: 왼쪽 위를 기준으로 같은 비율로 */
function groupResize(ev) {
  ev.preventDefault();
  const L = pin(), z = B.z || 1, box = selBox(); if (!box) return;
  pushUndo();
  const parts = selItems().map((it) => {
    const el = B.inner.querySelector(`[data-id="${it.id}"]`); if (!el) return null;
    const p = { ...(L[it.id] || { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth }) };
    const body = el.querySelector('.bt-text');
    return { it, el, body, p, h0: p.h || el.offsetHeight, f0: it.type === 'text' ? ((it.style || {}).size || 20) : 0, inner: body ? [...body.querySelectorAll('[style*="font-size"]')].map((n) => [n, parseFloat(n.style.fontSize) || 0]) : [] };
  }).filter(Boolean);
  const sx = ev.clientX, tgt = ev.target; let k = 1;
  tgt.setPointerCapture(ev.pointerId);
  const mv = (e) => {
    k = Math.max(0.2, Math.min(5, (box.w + (e.clientX - sx) / z) / box.w));
    parts.forEach(({ it, el, body, p, h0, f0, inner }) => {
      el.style.left = box.x + (p.x - box.x) * k + 'px'; el.style.top = box.y + (p.y - box.y) * k + 'px'; el.style.width = p.w * k + 'px';
      if (it.type !== 'image') el.style.height = h0 * k + 'px';
      if (body) { body.style.fontSize = f0 * k + 'px'; inner.forEach(([n, v]) => { if (v) n.style.fontSize = v * k + 'px'; }); }
      if (it.type === "widget") { fitSub(el, true); fitEvents(el); }
    });
    updateGbox();
  };
  const up = () => {
    tgt.removeEventListener('pointermove', mv); tgt.removeEventListener('pointerup', up);
    parts.forEach(({ it, p, h0, f0 }) => {
      const np = { x: box.x + (p.x - box.x) * k, y: box.y + (p.y - box.y) * k, w: p.w * k };
      if (it.type !== 'image') np.h = h0 * k; else it.w = np.w;
      if (it.type === 'text') {
        it.style = { ...(it.style || {}), size: Math.max(8, Math.round(f0 * k)) };
        it.html = (it.html || '').replace(/font-size:\s*([\d.]+)px/g, (m, v) => `font-size: ${Math.max(8, Math.round(Number(v) * k))}px`);
      }
      L[it.id] = np;
    });
    save(); render();
  };
  tgt.addEventListener('pointermove', mv); tgt.addEventListener('pointerup', up);
}
function pushUndo() {
  if (!B.data) return;
  B.hist = B.hist || []; B.hist.push(JSON.stringify({ items: B.data.items, layouts: B.data.layouts, cfg: B.data.cfg }));
  if (B.hist.length > 40) B.hist.shift();
}
function undo() {
  if (!B.hist || !B.hist.length) return toast('되돌릴 작업이 없어요');
  const o = JSON.parse(B.hist.pop()); B.data.items = o.items; B.data.layouts = o.layouts; if (o.cfg) B.data.cfg = o.cfg; save(); render();
}
/* 보드에서 복사·잘라내기 하면 컴퓨터 클립보드에도 "보드 상자" 표시를 남김
   → 예전에 다른 곳에서 복사해 둔 이미지가 대신 붙는 일을 막음 */
const CLIP_MARK = 'classapp-board-clip:';
let clipStamp = '';
function markClipboard() {
  clipStamp = CLIP_MARK + Date.now().toString(36);
  try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(clipStamp).catch(() => {}); } catch (e) { /* 안 됨 */ }
}
function copySel(cut) {
  const its = selItems(); if (!its.length) return;
  markClipboard();
  if (its.length === 1 && its[0].type === 'widget') {
    if (!cut) return toast('불러온 상자는 복사할 수 없어요. Ctrl+X → Ctrl+V로 맨 위로 올릴 수는 있어요.');
    B.clip = { moveId: its[0].id }; toast('붙여넣으면(Ctrl+V) 맨 위로 올라와요'); return;
  }
  const list = its.filter((x) => x.type !== 'widget');
  if (list.length < its.length) toast('불러온 상자는 빼고 ' + (cut ? '잘랐어요' : '복사했어요'));
  B.clip = { cut, list: list.map((it) => ({ item: JSON.parse(JSON.stringify(it)), pos: (B.cur || {})[it.id] ? { ...B.cur[it.id] } : null,
    layouts: JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(B.data.layouts).map(([k, L]) => [k, L[it.id] || null])))) })) };
  if (cut) {
    pushUndo();
    const ids = new Set(list.map((x) => x.id));
    B.data.items = B.data.items.filter((x) => !ids.has(x.id)); B.sels.clear(); B.sel = null; save(); render();
  } else if (list.length === its.length) toast(`${list.length > 1 ? list.length + '개를 ' : ''}복사했어요. Ctrl+V로 붙여넣으세요`);
}
function pasteClip() {
  const c = B.clip; if (!c) return false;
  pushUndo();
  if (c.moveId) {   // 불러온 상자: 맨 위(맨 뒤 순서)로
    const it = B.data.items.find((x) => x.id === c.moveId);
    if (it) { B.data.items = B.data.items.filter((x) => x !== it).concat(it); B.sels = new Set([it.id]); B.sel = it.id; }
    B.clip = null; save(); render(); return true;
  }
  const d = c.cut ? 0 : 20, gmap = {}, ids = [];
  c.list.forEach((e) => {
    const it = { ...JSON.parse(JSON.stringify(e.item)), id: c.cut ? e.item.id : uid() };
    if (B.data.items.some((x) => x.id === it.id)) it.id = uid();
    if (it.g && !c.cut) it.g = gmap[it.g] || (gmap[it.g] = 'g' + uid());
    B.data.items.push(it); ids.push(it.id);   // 가장 나중에 붙인 것이 맨 위
    Object.entries(e.layouts || {}).forEach(([k, p]) => { if (p && B.data.layouts[k]) B.data.layouts[k][it.id] = { ...p, x: p.x + d, y: p.y + d }; });
    if (e.pos) { const L = pin(); L[it.id] = { ...e.pos, x: e.pos.x + d, y: e.pos.y + d }; }
    if (!c.cut) e.pos = e.pos ? { ...e.pos, x: e.pos.x + d, y: e.pos.y + d } : null;
  });
  if (c.cut) B.clip = null;
  B.sels = new Set(ids); B.sel = ids[ids.length - 1] || null; save(); render(); return true;
}
let pasteT = null;
const boardActive = () => B.panel && B.panel.isConnected && B.data && !B.data.locked && !document.querySelector('.overlay');
const editing = () => { const a = document.activeElement; return a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
document.addEventListener('keydown', async (e) => {
  if (!boardActive() || editing()) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z') { e.preventDefault(); undo(); }
  else if (mod && k === 'g' && B.sels && B.sels.size) { e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); }
  else if (mod && k === 'c' && B.sels && B.sels.size) { copySel(false); }   // 기본 동작은 막지 않음 → 아래 copy 이벤트에서 클립보드 표시
  else if (mod && k === 'x' && B.sels && B.sels.size) { copySel(true); }
  else if (k === 'escape' && B.sels && B.sels.size) { B.multi = false; select(null); }
  else if (mod && k === 'v' && B.clip) {
    // 붙여넣기 이벤트가 안 오는 브라우저도 있어서, 잠깐 기다렸다가 직접 붙여넣기 (이미지를 복사해 둔 경우는 이미지 우선)
    clearTimeout(pasteT); pasteT = setTimeout(() => { pasteT = null; pasteClip(); }, 120);
  }
  else if ((k === 'delete' || k === 'backspace') && B.sels && B.sels.size) {
    const its = selItems().filter((x) => x.type !== 'widget'); if (!its.length) return;
    e.preventDefault();
    if (its.length > 1 && !await uiConfirm(`고른 상자 ${its.length}개를 지울까요?`)) return;
    pushUndo(); const ids = new Set(its.map((x) => x.id));
    B.data.items = B.data.items.filter((x) => !ids.has(x.id)); Object.values(B.data.layouts).forEach((L) => ids.forEach((id) => delete L[id]));
    B.sels.clear(); B.sel = null; save(); render();
  }
});
['copy', 'cut'].forEach((ev) => document.addEventListener(ev, (e) => {
  if (!boardActive() || editing() || !clipStamp || !B.clip) return;
  try { e.clipboardData.setData('text/plain', clipStamp); e.preventDefault(); } catch (x) { /* 안 됨 */ }
}));
document.addEventListener('paste', (e) => {
  if (!boardActive() || editing()) return;
  const cd = e.clipboardData || {}, tx = cd.getData ? cd.getData('text/plain') : '';
  // 클립보드에 보드 상자 표시가 있으면 보드에서 복사한 것을 붙임 (다른 이미지보다 우선)
  if (B.clip && tx && tx.indexOf(CLIP_MARK) === 0) { e.preventDefault(); if (pasteT) { clearTimeout(pasteT); pasteT = null; } pasteClip(); return; }
  const f = [...(cd.items || [])].find((x) => x.kind === 'file' && /^image\//.test(x.type));
  if (f) { e.preventDefault(); clearTimeout(pasteT); pasteT = null; addImage(f.getAsFile()); return; }
  if (B.clip) { e.preventDefault(); if (pasteT) { clearTimeout(pasteT); pasteT = null; } pasteClip(); }
});
function drag(ev, el, it) {
  ev.preventDefault(); pushUndo();
  const L = pin(), z = B.z || 1;   // 이때부터 이 화면 크기는 자유 배치
  // 고른 상자(묶음) 모두 함께 움직임
  const parts = B.data.items.filter((x) => B.sels.has(x.id) || x === it).map((x) => {
    const e = B.inner.querySelector(`[data-id="${x.id}"]`); if (!e) return null;
    return { x, e, p0: { ...(L[x.id] || { x: e.offsetLeft, y: e.offsetTop, w: e.offsetWidth }) } };
  }).filter(Boolean);
  const minX = Math.min(...parts.map((q) => q.p0.x)), minY = Math.min(...parts.map((q) => q.p0.y)), sx = ev.clientX, sy = ev.clientY;
  parts.forEach((q) => q.e.classList.add('dragging')); el.setPointerCapture(ev.pointerId);
  const C = B.canvas, sl0 = C.scrollLeft, st0 = C.scrollTop;
  let lastE = ev, timer = null, vx = 0, vy = 0;
  const mv = (e) => {
    if (e) lastE = e;
    const dx = Math.max(-minX, (lastE.clientX - sx + C.scrollLeft - sl0) / z), dy = Math.max(-minY, (lastE.clientY - sy + C.scrollTop - st0) / z);
    parts.forEach((q) => { q.p = { ...q.p0, x: q.p0.x + dx, y: q.p0.y + dy }; q.e.style.left = q.p.x + 'px'; q.e.style.top = q.p.y + 'px'; });
    updateGbox();
    // 화면 가장자리로 끌면 보드가 따라 움직임 (보드는 끝없이 넓음)
    const r = C.getBoundingClientRect(), edge = 30;
    vx = lastE.clientX > r.right - edge ? 14 : lastE.clientX < r.left + edge ? -14 : 0; vy = lastE.clientY > r.bottom - edge ? 14 : lastE.clientY < r.top + edge ? -14 : 0;
    if ((vx || vy) && !timer) timer = setInterval(() => { sizeInner(vx > 0 ? 400 : 0, vy > 0 ? 400 : 0); C.scrollLeft += vx; C.scrollTop += vy; mv(); }, 30);
    else if (!vx && !vy && timer) { clearInterval(timer); timer = null; }
  };
  const up = () => {
    if (timer) clearInterval(timer);
    el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up);
    parts.forEach((q) => { q.e.classList.remove('dragging'); if (q.p) L[q.x.id] = q.p; });
    save(); sizeInner();
  };
  el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
}

/* ---------- 글씨 도구 ---------- */
let toolsEl = null;
function applyStyle(kind, v) {
  const f = B.focus; if (!f) return;
  const sel = window.getSelection(), inBox = sel.rangeCount && !sel.isCollapsed && f.body.contains(sel.anchorNode) && f.body.contains(sel.focusNode);
  if (inBox) {   // 고른 글자만
    document.execCommand('styleWithCSS', false, true);
    if (kind === 'color') document.execCommand('foreColor', false, v);
    else if (kind === 'bold') document.execCommand('bold');
    else if (kind === 'underline') document.execCommand('underline');
    else if (kind === 'italic') document.execCommand('italic');
    else if (kind === 'size') { document.execCommand('fontSize', false, '7'); f.body.querySelectorAll('font[size="7"], span[style*="xxx-large"]').forEach((n) => { const s = document.createElement('span'); s.style.fontSize = v + 'px'; s.append(...n.childNodes); n.replaceWith(s); }); }
    f.it.html = cleanHtml(f.body.innerHTML);
  } else {       // 글상자 전체
    const st = (f.it.style = f.it.style || {});
    pushUndo();
    if (kind === 'color') st.color = v; else if (kind === 'bold') st.bold = !st.bold; else if (kind === 'size') st.size = v;
    else if (kind === 'underline') st.underline = !st.underline; else if (kind === 'italic') st.italic = !st.italic;
    f.body.setAttribute('style', boxStyle(st));
  }
  save(); setTimeout(place, 0);
}
function drawTools() {
  if (!toolsEl) return;
  const f = B.focus;
  toolsEl.hidden = !f;
  if (!f) return;
  const st = f.it.style || {};
  const keep = (e) => e.preventDefault();   // 누를 때 글상자의 선택이 풀리지 않게
  toolsEl.replaceChildren(
    ...COLORS.map((c) => h('button', { class: 'bt-color' + ((st.color || '#1f2937') === c ? ' on' : ''), style: `background:${c}`, title: '글씨 색', onmousedown: keep, onclick: () => { applyStyle('color', c); drawTools(); } })),
    h('select', { title: '글씨 크기', onmousedown: (e) => e.stopPropagation(), onchange: (e) => { applyStyle('size', Number(e.target.value)); } }, SIZES.map((s) => h('option', { value: s, selected: s === (st.size || 20) }, s + 'px'))),
    h('button', { class: 'bt-bold' + (st.bold ? ' on' : ''), title: '굵게', onmousedown: keep, onclick: () => { applyStyle('bold'); drawTools(); } }, 'B'),
    h('button', { class: 'bt-bold bt-i' + (st.italic ? ' on' : ''), title: '기울임', onmousedown: keep, onclick: () => { applyStyle('italic'); drawTools(); } }, 'I'),
    h('button', { class: 'bt-bold bt-u' + (st.underline ? ' on' : ''), title: '밑줄', onmousedown: keep, onclick: () => { applyStyle('underline'); drawTools(); } }, 'U'),
    h('span', { class: 'muted', style: 'font-size:11px' }, '글자를 고르면 고른 부분만 바뀌어요'));
}

/* ---------- 새 상자 ---------- */
function addText() {
  const it = { id: uid(), type: 'text', html: '', style: { size: 24, color: '#1f2937' } };
  pushUndo(); B.data.items.push(it); B.sel = it.id; B.sels = new Set([it.id]); save(); render();
  setTimeout(() => { const b = B.inner.querySelector(`[data-id="${it.id}"] .bt-text`); if (b) b.focus(); }, 30);
}
/* GIF 안의 그림(프레임) 수 세기: 2장 이상이면 움직이는 GIF */
function gifFrames(b) {
  try {
    if (b.length < 13 || b[0] !== 0x47 || b[1] !== 0x49 || b[2] !== 0x46) return 0;
    let i = 13, n = 0;
    if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 7) + 1));
    const skipSub = () => { while (i < b.length && b[i] !== 0) i += b[i] + 1; i++; };
    while (i < b.length) {
      const t = b[i];
      if (t === 0x21) { i += 2; skipSub(); }
      else if (t === 0x2C) {
        n++; if (n > 1) return n;
        const f = b[i + 9]; i += 10; if (f & 0x80) i += 3 * (1 << ((f & 7) + 1));
        i++; skipSub();
      } else break;   // 0x3B(끝) 또는 알 수 없는 값
    }
    return n;
  } catch (e) { return 0; }
}
async function addImage(file) {
  if (!file || !/^image\//.test(file.type)) return toast('이미지 파일만 붙일 수 있어요', true);
  try {
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.imageSmoothingEnabled = k < 1; cx.drawImage(img, 0, 0, cv.width, cv.height);
    // 움직이는 GIF(움짤)는 원본 그대로 올려야 움직임 (멈춰 있는 GIF는 다른 이미지처럼 줄여서 올림)
    const anim = /gif/i.test(file.type) && gifFrames(new Uint8Array(await file.arrayBuffer())) > 1;
    if (anim && file.size > 15 * 1024 * 1024) return toast('움직이는 GIF가 너무 커요 (15MB 이하만 올릴 수 있어요)', true);
    const png = /png|gif/.test(file.type), out = anim ? url : cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88), mime = anim ? 'image/gif' : png ? 'image/png' : 'image/jpeg';
    toast(anim ? '움직이는 GIF를 올리는 중…' : '이미지를 올리는 중…');
    const j = await APP.api('uploadFile', { name: '학급보드_' + Date.now() + (anim ? '.gif' : png ? '.png' : '.jpg'), mime, data: out.split(',')[1] });
    B.imgs[j.fileId] = out;
    const qr = qrLink(await readQRImg(img));
    const nit = { id: uid(), type: 'image', fileId: j.fileId, w: Math.min(260, cv.width), qrChecked: 1 };
    if (qr) nit.link = qr;
    pushUndo(); B.data.items.push(nit);
    save(); render(); toast(qr ? 'QR 코드를 읽어 링크를 걸었어요' : '이미지를 붙였어요');
  } catch (e) { toast(errMsg(e), true); }
}

/* ---------- 설정 ---------- */
function settings(startTab) {
  const d = B.data, c = JSON.parse(JSON.stringify(d.cfg)), evs = d.events.map((e) => ({ ...e }));
  const curB = B.index.boards.find((b) => b.id === B.index.cur);
  const nameIn = h('input', { value: curB ? curB.name : '', style: 'flex:1;margin:0;width:auto', maxlength: 20 });
  const box = h('div');
  let tab = startTab === 'events' ? 'events' : 'basic';
  let editEv = null;   // 연필을 눌러 고치는 중인 일정
  const draw = () => {
    const boards = APP.S.boards;
    const E = editEv;
    const dateIn = h('input', { type: 'date', value: E ? E.date : ymd(new Date()) }), textIn = h('input', { placeholder: '일정 내용 (예: 현장체험학습)', style: 'flex:1;min-width:160px', value: E ? E.text : '' });
    const per = new Set(E ? E.periods : []), notice = { v: E ? !!E.notice : false };
    const tabs = h('div', { class: 'tabs', style: 'margin-bottom:6px' }, [['basic', '기본 설정'], ['events', `일정 (${evs.length})`]].map(([k, n]) => h('button', { class: 'tab sm' + (tab === k ? ' active' : ''), onclick: () => { tab = k; draw(); } }, n)));
    if (tab === 'events') return box.replaceChildren(tabs,
      h('div', { class: 'opt-title' }, E ? '일정 고치기' : '일정 추가'),
      h('div', { class: 'bd-evform' },
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, dateIn, textIn),
        h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap;margin-top:6px' }, PERIODS.map((p) => h('label', { class: 'bd-per' }, h('input', { type: 'checkbox', checked: per.has(p), onchange: (e) => { e.target.checked ? per.add(p) : per.delete(p); } }), `${p}교시`)),
          h('label', { class: 'bd-per notice' }, h('input', { type: 'checkbox', checked: notice.v, onchange: (e) => { notice.v = e.target.checked; } }), '📌 공지'),
          h('button', { class: 'sm primary', onclick: () => {
            if (!dateIn.value) return toast('날짜를 고르세요', true); if (!textIn.value.trim()) return toast('일정 내용을 적어 주세요', true);
            const v = { date: dateIn.value, periods: [...per].sort((a, b) => a - b), text: textIn.value.trim().slice(0, 100), notice: notice.v };
            if (E) Object.assign(E, v); else evs.push({ id: uid(), ...v });
            editEv = null; draw();
          } }, E ? '고치기' : '추가'),
          E ? h('button', { class: 'sm', onclick: () => { editEv = null; draw(); } }, '취소') : null)),
      h('div', { class: 'opt-title' }, `추가된 일정 ${evs.length}개`),
      h('div', { class: 'bd-evlist' }, evs.length ? evs.slice().sort((a, b) => a.date.localeCompare(b.date)).map((e) => h('div', { class: 'list-item' + (e.date < ymd(new Date()) ? ' past' : '') + (e === E ? ' editing' : '') },
        h('span', null, (e.notice ? '📌 ' : '') + mdw(e.date) + (e.periods.length ? ` · ${e.periods.join(',')}교시` : '') + ' · ' + e.text),
        h('div', { class: 'row', style: 'gap:2px;flex:none' },
          h('button', { class: 'sm ghost has-ic ic-only', 'data-noic': '1', title: '이 일정 고치기', onclick: () => { editEv = e; draw(); } }, APP.icon('pencil'), '고치기'),
          h('button', { class: 'sm ghost', title: '지우기', onclick: () => { if (editEv === e) editEv = null; evs.splice(evs.indexOf(e), 1); draw(); } }, '✕')))) : h('div', { class: 'muted' }, '등록한 일정이 없어요.')));
    box.replaceChildren(tabs,
      h('div', { class: 'opt-title' }, '보드 이름'),
      h('div', { class: 'row', style: 'gap:6px;justify-content:flex-start' }, nameIn,
        B.index.boards.length > 1 ? h('button', { class: 'sm danger', onclick: () => { ov.remove(); removeBoard(); } }, '이 보드 삭제') : null),
      h('div', { class: 'opt-title' }, '불러올 내용'),
      h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: c.showSubmit, onchange: (e) => { c.showSubmit = e.target.checked; draw(); } }), h('span', null, '제출확인판')),
      c.showSubmit ? h('div', { class: 'bd-sublist' }, boards.length ? boards.map((b) => h('label', { class: 'opt sm' }, h('input', { type: 'checkbox', checked: c.submitIds.includes(b.id), onchange: (e) => { c.submitIds = e.target.checked ? [...c.submitIds, b.id] : c.submitIds.filter((x) => x !== b.id); } }), h('span', null, b.title || '제목 없는 제출판'))) : h('div', { class: 'muted' }, '제출판이 없어요.')) : '',
      h('label', { class: 'opt' }, h('input', { type: 'checkbox', checked: c.showEvents, onchange: (e) => { c.showEvents = e.target.checked; } }), h('span', null, '다가오는 일정 (오늘부터 1주일, 공지는 날짜 전까지 항상)')));
  };
  draw();
  const close = () => ov.remove();
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal sub-cfg bd-cfg' }, h('h3', null, '학급보드판 설정'), box,
    h('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' }, h('button', { onclick: close }, '취소'),
      h('button', { class: 'primary', onclick: () => {
        pushUndo(); d.cfg = c; d.events = evs; syncWidgets(); save();
        if (curB && nameIn.value.trim() && nameIn.value.trim() !== curB.name) { curB.name = nameIn.value.trim().slice(0, 20); saveIndex(); }
        close(); render();
      } }, '적용'))));
  document.body.append(ov);
}

/* ---------- 패널 ---------- */
let CTX = null;
function render() {
  if (!B.panel || !B.panel.isConnected || !B.data) return;
  syncWidgets();
  const d = B.data;
  B.inner.replaceChildren(...d.items.map((it) => itemEl(it, CTX)), ...(d.items.length ? [] : [h('div', { class: 'bd-empty muted' }, d.locked ? '보드가 비어 있어요.' : '"+ 글상자"나 "+ 이미지"를 눌러 보세요. 이미지는 복사해서 이 보드에 붙여넣어도(Ctrl+V) 돼요.')]));
  drawHead(); drawGroupBtns();
  requestAnimationFrame(place);
}
let headEl = null;
function drawHead() {
  const d = B.data, fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { addImage(e.target.files[0]); e.target.value = ''; } });
  const bs = B.index.boards;
  headEl.replaceChildren(bs.length > 1
      ? h('select', { class: 'bd-sel', title: '보드 고르기', onchange: (e) => switchTo(e.target.value) }, bs.map((b) => h('option', { value: b.id, selected: b.id === B.index.cur }, b.name)))
      : h('b', { class: 'bd-name' }, '학급보드판'),
    ...(d.locked ? [] : [h('button', { class: 'sm', onclick: addText }, '+ 글상자'), h('button', { class: 'sm', onclick: () => fileIn.click() }, '+ 이미지'), fileIn, grpBtns = h('span', { class: 'bd-grp' })]),
    h('div', { style: 'flex:1' }),
    ...(d.locked ? [newWin(), fitBtn()] : [h('button', { class: 'sm', onclick: settings }, '설정'), newWin(), fitBtn(), h('button', { class: 'sm', title: '열에 맞춰 다시 정렬', onclick: () => { pushUndo(); d.layouts = {}; save(); render(); } }, '자동정렬'),
      h('button', { class: 'sm', title: '빈 보드를 새로 만들어요 (지금 보드는 그대로 남아요)', onclick: addBoard }, '+ 보드 추가')]),
    h('button', { class: 'sm has-ic ic-only' + (d.locked ? ' primary' : ''), 'data-noic': '1', title: d.locked ? '보드 잠김 (눌러서 풀기)' : '보드 열림 — 잠그면 학생이 보드를 고칠 수 없어요', onclick: () => { d.locked = !d.locked; save(); render(); } }, APP.lockIc(d.locked)));
}
function mount(ctx) {
  CTX = ctx; B.wOpen = new Set(); B.sels = new Set(); B.multi = false; B.gbox = null;
  headEl = h('div', { class: 'bd-head' });
  toolsEl = h('div', { class: 'bt-tools', hidden: true });
  B.inner = h('div', { class: 'bd-inner' });
  B.canvas = h('div', { class: 'bd-canvas' }, B.inner);
  B.panel = h('div', { class: 'bd-panel' }, headEl, toolsEl, B.canvas);
  B.canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== B.canvas && e.target !== B.inner) return;
    select(null);
    if (e.pointerType !== 'mouse' || e.button !== 0) return;   // 손가락은 원래대로 밀어서 이동
    const C = B.canvas, sx = e.clientX, sy = e.clientY, l0 = C.scrollLeft, t0 = C.scrollTop;
    C.classList.add('panning');
    const mv = (m) => { C.scrollLeft = l0 - (m.clientX - sx); C.scrollTop = t0 - (m.clientY - sy); };
    const up = () => { C.classList.remove('panning'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  B.panel.tabIndex = -1;
  headEl.append(h('span', { class: 'muted' }, '불러오는 중…'));
  load().then(render);
  return B.panel;
}
function relayout() { if (B.data) place(); }
function refresh() { if (!B.data || !B.canvas || !B.canvas.isConnected) return; const n = B.data.items.length; syncWidgets(); if (B.data.items.length !== n) return render(); B.inner.querySelectorAll('.bi-widget').forEach((el) => { const it = B.data.items.find((x) => x.id === el.dataset.id); if (it) { el.firstChild.replaceWith(widgetBody(it, CTX)); } }); place(); }
function lockWidgets() {
  if (!B.wOpen || !B.wOpen.size) return 0;
  const n = B.wOpen.size; B.wOpen.clear(); refresh(); return n;
}
APP.classBoard = { mount, relayout, refresh, lockWidgets };

/* 메인 메뉴: 학급보드판 */
APP.pages.board = () => {
  const panel = mount({ roster: () => APP.S.roster.slice().sort((a, b) => a.num - b.num), name: (st) => APP.subDisplayName(st) });
  const wrap = h('div', { class: 'bd-page' }, panel);
  const fit = () => {
    if (!panel.isConnected) return;
    const top = panel.getBoundingClientRect().top;
    panel.style.height = Math.max(360, window.innerHeight - top - (document.fullscreenElement ? 12 : 24)) + 'px';
    relayout();
  };
  fitPanel = fit;
  requestAnimationFrame(fit);
  return wrap;
};
let fitPanel = null;
window.addEventListener('pagehide', () => { flush(); });
window.addEventListener('resize', () => { if (fitPanel) fitPanel(); });
document.addEventListener('fullscreenchange', () => { document.querySelectorAll('.bd-fs').forEach((b) => { b.title = fsTitle(); const ic = b.querySelector('svg'); if (ic) ic.replaceWith(APP.icon(document.fullscreenElement ? 'fsexit' : 'newwin')); }); setTimeout(() => { if (fitPanel) fitPanel(); }, 60); });
})();
