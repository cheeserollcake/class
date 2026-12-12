/* 로그인한 구글 계정의 드라이브에 직접 저장하는 저장소
 * - 서버(Apps Script) 없이 브라우저가 구글 시트·드라이브를 직접 사용합니다.
 * - 로그인한 계정마다 그 계정의 드라이브에 "학급관리 데이터" 스프레드시트가 하나씩 만들어져요. (계정별로 완전히 분리)
 * - 권한은 "이 앱이 만든 파일"(drive.file)만 사용해요. 드라이브의 다른 파일은 볼 수 없어요. */
(() => {
'use strict';
const APP = window.APP, CFG = window.APP_CONFIG || {};
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.file';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const SS_TITLE = '학급관리 데이터', FOLDER = '학급관리_파일', DEFAULT_PW = '000000';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets', DRIVE = 'https://www.googleapis.com/drive/v3/files', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const CID_KEY = 'classapp_client_id';
const clientId = () => CFG.CLIENT_ID || localStorage.getItem(CID_KEY) || '';

/* ---------------- 로그인 (토큰) ---------------- */
let tc = null, token = '', tokenExp = 0, email = '';
function waitGis() {
  return new Promise((res, rej) => { let n = 0; const t = () => { if (window.google && google.accounts && google.accounts.oauth2) return res(); if (++n > 100) return rej(new Error('GIS')); setTimeout(t, 150); }; t(); });
}
async function login(opts) {
  opts = opts || {};
  const cid = clientId(); if (!cid) throw new Error('NOCONFIG');
  await waitGis();
  await new Promise((res, rej) => {
    tc = google.accounts.oauth2.initTokenClient({
      client_id: cid, scope: SCOPE, hint: opts.hint || undefined,
      callback: (r) => {
        if (r.error) return rej(new Error(r.error));
        if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(r, DRIVE_SCOPE)) return rej(new Error('NOSCOPE'));
        token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in || 3600) - 90) * 1000; res();
      },
      error_callback: (e) => rej(new Error((e && e.type) || 'popup_closed'))
    });
    tc.requestAccessToken({ prompt: opts.prompt == null ? 'select_account' : opts.prompt });
  });
  const u = await (await gf('https://www.googleapis.com/oauth2/v3/userinfo')).json();
  const prev = email; email = String(u.email || '').toLowerCase();
  keepSession(); scheduleRefresh();
  return { email, changed: !!prev && prev !== email };
}
const hasToken = () => !!token && Date.now() < tokenExp;
/* 로그인 시간(최대 1시간)이 끝나기 전에 화면 없이 몰래 새 토큰을 받아 두기 → 작업 중에 로그인 창이 뜨는 일을 줄임.
   (인프라이빗·시크릿 창처럼 몰래 받기가 막힌 경우에는 만료 6분 전부터 "다시 로그인" 안내가 뜸) */
let refreshT = null, silentP = null;
function trySilent() {
  if (silentP) return silentP;
  silentP = (async () => {
    try {
      if (!email && !token) return false;
      await waitGis();
      await new Promise((res, rej) => {
        const tm = setTimeout(() => rej(new Error('timeout')), 15000);
        const t = google.accounts.oauth2.initTokenClient({ client_id: clientId(), scope: SCOPE, hint: email || undefined,
          callback: (r) => { clearTimeout(tm); if (r.error || !r.access_token) return rej(new Error(r.error || 'none')); token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in || 3600) - 90) * 1000; keepSession(); res(); },
          error_callback: (e) => { clearTimeout(tm); rej(new Error((e && e.type) || 'fail')); } });
        t.requestAccessToken({ prompt: 'none' });
      });
      return true;
    } catch (e) { return false; } finally { silentP = null; }
  })();
  return silentP;
}
function scheduleRefresh() {
  clearTimeout(refreshT); if (!token) return;
  refreshT = setTimeout(async () => {
    if (await trySilent()) { scheduleRefresh(); if (APP.authOk) APP.authOk(); return; }
    if (APP.authSoon) APP.authSoon(tokenExp - Date.now());
    refreshT = setTimeout(async function again() { if (!token && !email) return; if (await trySilent()) { scheduleRefresh(); if (APP.authOk) APP.authOk(); } else refreshT = setTimeout(again, 90 * 1000); }, 90 * 1000);
  }, Math.max(3000, tokenExp - Date.now() - 6 * 60 * 1000));
}
/* 만료가 가까운지(6분 이내) 확인하고 몰래 갱신해 봄: 'ok' 충분 / 'refreshed' 갱신함 / 'need' 직접 다시 로그인해야 함 / 'none' 로그인 전 */
async function checkToken() {
  if (!token && !email) return 'none';
  if (tokenExp - Date.now() > 6 * 60 * 1000) return 'ok';
  if (await trySilent()) { scheduleRefresh(); return 'refreshed'; }
  return 'need';
}
// 같은 브라우저의 다른 창이 새 토큰을 받았으면 이 창도 그대로 씀
window.addEventListener('storage', (e) => {
  if (e.key !== 'g_sess' || !e.newValue) return;
  try { const o = JSON.parse(e.newValue); if (o && o.t && o.x > tokenExp && (!email || o.e === email)) { token = o.t; tokenExp = o.x; if (!email) email = o.e || ''; scheduleRefresh(); if (APP.authOk) APP.authOk(); } } catch (x) { /* 무시 */ }
});
/* 로그인 유지: 구글 로그인 토큰(최대 1시간)을 이 브라우저에 보관해서
   새로고침하거나 새 창(학급보드판 "새 창으로")을 열어도 다시 로그인하지 않게 함 */
const SESS_KEY = 'g_sess';
function keepSession() { try { localStorage.setItem(SESS_KEY, JSON.stringify({ t: token, x: tokenExp, e: email })); } catch (e) { /* 저장 안 됨 */ } }
function restore() {
  try {
    const o = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
    if (o && o.t && o.x > Date.now() + 60 * 1000) { token = o.t; tokenExp = o.x; email = o.e || ''; scheduleRefresh(); return true; }
    localStorage.removeItem(SESS_KEY);
  } catch (e) { /* 없음 */ }
  return false;
}
function logout() {
  try { localStorage.removeItem(SESS_KEY); } catch (e) { /* 없음 */ }
  clearTimeout(refreshT);
  const t = token; token = ''; tokenExp = 0; email = '';
  try { if (t && window.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(t, () => {}); } catch (e) { /* 무시 */ }
}

/* ---------------- 구글 요청 ---------------- */
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function gf(url, opt) {
  opt = opt || {};
  if (!hasToken() && !(await trySilent())) throw new Error('AUTH');
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token, ...(opt.headers || {}) } });
    if (r.ok) return r;
    if (r.status === 401) {
      token = ''; tokenExp = 0;
      if (i === 0 && await trySilent()) continue;   // 몰래 새 토큰을 받으면 그대로 다시 시도
      try { localStorage.removeItem(SESS_KEY); } catch (e) { /* 없음 */ }
      throw new Error('AUTH');
    }
    if ((r.status === 429 || r.status >= 500) && i < 5) { await wait((r.status === 429 ? 3000 : 1200) * (i + 1)); continue; }   // 구글의 분당 요청 한도(429)에 걸리면 잠시 쉬었다가 다시 시도
    let msg = ''; try { msg = (await r.json()).error.message || ''; } catch (e) { /* 본문 없음 */ }
    const err = new Error(/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(msg) ? 'APIOFF' : (r.status === 404 ? 'NOTFOUND' : r.status === 403 ? 'DENIED' : '구글 서버 오류 (' + r.status + ') ' + msg.slice(0, 120)));
    err.status = r.status; throw err;
  }
}
const gj = async (url, opt) => (await gf(url, opt)).json();
const jsonOpt = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const A = (name, range) => encodeURIComponent(`'${name}'` + (range ? '!' + range : ''));

/* ---------------- 스프레드시트 준비 ---------------- */
const T = {
  roster: { name: '명렬표', headers: ['번호', '이름', '성별', '연락처', '생년월일', '특기사항', '호칭', '비고1', '비고2', '비고3', '성씨'], cols: 'K' },
  boards: { name: '제출확인', headers: ['id', '제목', '잠금', '제출번호', '생성', '확인번호', '제출시각'], cols: 'G' },
  settings: { name: '설정', headers: ['key', 'value'], cols: 'B' },
  data: { name: '데이터', headers: ['key', 'value', 'updated'], cols: 'C' },
  logs: { name: '누가기록', headers: ['id', '날짜', '내용', '등장학생', '기록시각', '사건 성격', '관계'], cols: 'G' }
};
const ROSTER_KEYS = ['num', 'name', 'gender', 'phone', 'birth', 'note', 'title', 'b1', 'b2', 'b3', 'surname'];
let ssId = '', sheetIds = {}, folderId = '', ready = null, chain = Promise.resolve();
const rows = {};   // 탭별 메모리 사본 (머리글 제외)
const enqueue = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };   // 쓰기는 순서대로 하나씩

const boldReq = (sheetId) => ({ repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } });
const freezeReq = (sheetId) => ({ updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } });
const setIds = (sheets) => { sheetIds = {}; (sheets || []).forEach((s) => { sheetIds[s.properties.title] = s.properties.sheetId; }); };

async function findOrCreate() {
  const key = 'classapp_ss_' + email;
  const cached = localStorage.getItem(key);
  if (cached) {
    try { const m = await gj(`${SHEETS}/${cached}?fields=spreadsheetId,sheets.properties`); ssId = cached; setIds(m.sheets); return; }
    catch (e) { if (e.message !== 'NOTFOUND' && e.message !== 'DENIED') throw e; localStorage.removeItem(key); }
  }
  const q = encodeURIComponent(`name = '${SS_TITLE}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`);
  const found = await gj(`${DRIVE}?q=${q}&fields=files(id,name)&pageSize=5&orderBy=createdTime`);
  if (found.files && found.files.length) {
    ssId = found.files[0].id; localStorage.setItem(key, ssId);
    const m = await gj(`${SHEETS}/${ssId}?fields=spreadsheetId,sheets.properties`); setIds(m.sheets); return;
  }
  const c = await gj(SHEETS, jsonOpt('POST', { properties: { title: SS_TITLE }, sheets: Object.values(T).map((t) => ({ properties: { title: t.name, gridProperties: { frozenRowCount: 1 } } })) }));
  ssId = c.spreadsheetId; localStorage.setItem(key, ssId); setIds(c.sheets);
  await gf(`${SHEETS}/${ssId}/values:batchUpdate`, jsonOpt('POST', { valueInputOption: 'RAW', data: Object.values(T).map((t) => ({ range: `'${t.name}'!A1`, values: [t.headers] })) }));
  await gf(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: Object.values(T).map((t) => boldReq(sheetIds[t.name])) }));
}
async function ensureTabs() {
  const missing = Object.values(T).filter((t) => sheetIds[t.name] == null);
  if (!missing.length) return;
  const r = await gj(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: missing.map((t) => ({ addSheet: { properties: { title: t.name, gridProperties: { frozenRowCount: 1 } } } })) }));
  r.replies.forEach((x) => { sheetIds[x.addSheet.properties.title] = x.addSheet.properties.sheetId; });
  await gf(`${SHEETS}/${ssId}/values:batchUpdate`, jsonOpt('POST', { valueInputOption: 'RAW', data: missing.map((t) => ({ range: `'${t.name}'!A1`, values: [t.headers] })) }));
  await gf(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: missing.map((t) => boldReq(sheetIds[t.name])) }));
}
async function readAll() {
  const keys = Object.keys(T), qs = keys.map((k) => 'ranges=' + A(T[k].name, `A2:${T[k].cols}`)).join('&');
  const j = await gj(`${SHEETS}/${ssId}/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE`);
  keys.forEach((k, i) => { rows[k] = ((j.valueRanges[i] && j.valueRanges[i].values) || []).map((r) => Array.from({ length: T[k].headers.length }, (_, c) => (r[c] == null ? '' : String(r[c])))); });
  lastRead = Date.now(); Object.keys(T).forEach((k) => { tabReadAt[k] = lastRead; });
}
/* 다른 창·기기에서 시트를 바꿨을 수 있으므로, 쓰기 직전에 그 탭을 시트에서 다시 읽어 와요 (줄 번호가 어긋나 엉뚱한 줄을 덮어쓰거나 지우는 일 방지) */
let lastRead = 0;
const tabReadAt = {};   // 탭을 마지막으로 시트에서 읽은(또는 내가 쓴) 시각 — 연달아 저장할 때 매번 다시 읽지 않으려고
async function readTab(k) {
  tabReadAt[k] = Date.now();
  const j = await gj(`${SHEETS}/${ssId}/values/${A(T[k].name, `A2:${T[k].cols}`)}?valueRenderOption=FORMATTED_VALUE`);
  rows[k] = (j.values || []).map((r) => Array.from({ length: T[k].headers.length }, (_, c) => (r[c] == null ? '' : String(r[c]))));
}
/* 읽을 때: 마지막으로 읽은 지 4초가 넘었으면 시트에서 다시 읽음 (오래 켜 둔 창이 옛 내용을 보여 주지 않게) */
const refreshIfOld = () => (Date.now() - lastRead > 4000 ? enqueue(async () => { if (Date.now() - lastRead > 4000) await readAll(); }) : null);
/* 예전에 만든 시트에 새 머리글(예: 누가기록 '사건 성격')을 한 번만 채워 넣기 */
async function fixHeaders() {
  const flag = 'classapp_hdr5_' + ssId;
  if (localStorage.getItem(flag)) return;
  for (const k of ['logs', 'roster', 'boards']) await gf(`${SHEETS}/${ssId}/values/${A(T[k].name, 'A1')}?valueInputOption=RAW`, jsonOpt('PUT', { values: [T[k].headers] }));
  localStorage.setItem(flag, '1');
}
function ensure(fresh) {
  if (!hasToken()) return trySilent().then((ok) => (ok ? ensure(fresh) : Promise.reject(new Error('AUTH'))));
  const first = !ready;
  if (first) ready = (async () => { await findOrCreate(); await ensureTabs(); await readAll(); await fixHeaders(); })().catch((e) => { ready = null; throw e; });
  return fresh && !first ? ready.then(() => readAll()) : ready;
}

/* ---------------- 탭 읽기/쓰기 ---------------- */
const rowNo = (i) => i + 2;
/* 같은 이름(키)의 줄이 시트에 둘 이상 생기면(창 두 개가 동시에 만들 때) 읽는 쪽과 쓰는 쪽이 서로 다른 줄을 보게 돼요.
   → 쓸 때: 첫 줄에 쓰고 나머지 중복 줄은 지움 / 지울 때: 같은 이름의 줄을 모두 지움 / 읽을 때: 가장 최근에 쓴 줄을 씀 */
async function deleteRowsAt(k, idxs) {
  const desc = idxs.slice().sort((a, b) => b - a);   // 아래 줄부터 지워야 위 줄 번호가 안 밀림
  await gf(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: desc.map((i) => ({ deleteDimension: { range: { sheetId: sheetIds[T[k].name], dimension: 'ROWS', startIndex: i + 1, endIndex: i + 2 } } })) }));
  desc.forEach((i) => rows[k].splice(i, 1));
}
const freshTab = async (k) => { if (Date.now() - (tabReadAt[k] || 0) > 4000) await readTab(k); };
const upsert = (k, keyCol, row) => enqueue(async () => {
  await freshTab(k);
  const idx = []; rows[k].forEach((r, n) => { if (r[keyCol] === row[keyCol]) idx.push(n); });
  let i = idx.length ? idx[0] : rows[k].length;
  if (!idx.length) rows[k].push(row); else rows[k][i] = row;
  await gf(`${SHEETS}/${ssId}/values/${A(T[k].name, 'A' + rowNo(i))}?valueInputOption=RAW`, jsonOpt('PUT', { values: [row] }));
  if (idx.length > 1) await deleteRowsAt(k, idx.slice(1));
});
const removeRow = (k, keyCol, key) => enqueue(async () => {
  await freshTab(k);
  const idx = []; rows[k].forEach((r, n) => { if (r[keyCol] === key) idx.push(n); });
  if (idx.length) await deleteRowsAt(k, idx);
});
/* 같은 키의 줄이 여럿이면 updated(3번째 칸)가 가장 큰 줄을 고름 */
function newestKv(filter) {
  const best = new Map();
  kvRows().forEach((r) => { if (!filter(r[0])) return; const u = Number(r[2]) || 0, b = best.get(r[0]); if (!b || u >= b.u) best.set(r[0], { u, v: r[1] }); });
  return best;
}
const replaceAll = (k, data) => enqueue(async () => {
  rows[k] = data;
  await gf(`${SHEETS}/${ssId}/values/${A(T[k].name, `A2:${T[k].cols}`)}:clear`, jsonOpt('POST', {}));
  if (data.length) await gf(`${SHEETS}/${ssId}/values/${A(T[k].name, 'A2')}?valueInputOption=RAW`, jsonOpt('PUT', { values: data }));
});
const setting = (key) => { const r = rows.settings.find((x) => x[0] === key); return r ? r[1] : null; };
const setSetting = (key, value) => upsert('settings', 0, [key, String(value)]);

/* ---------------- 구글 설문지 (교우관계 조사를 학생이 직접 응답) ----------------
   drive.file 권한으로 이 앱이 만든 설문지만 다룸. 구글 클라우드에서 "Google Forms API"를 켜야 함 */
const FORMS = 'https://forms.googleapis.com/v1/forms';
async function formsCall(fn) {
  try { return await fn(); } catch (e) {
    if (e.message === 'APIOFF') { const er = new Error('FORMSOFF'); er.project = (clientId().match(/^(\d+)-/) || [])[1] || ''; throw er; }
    throw e;
  }
}
async function formPublish(id, open) {
  return gj(`${FORMS}/${encodeURIComponent(id)}:setPublishSettings`, jsonOpt('POST', { publishSettings: { publishState: { isPublished: true, isAcceptingResponses: open } }, updateMask: 'publishState' }));
}
async function formCreate(title, desc, items) {
  const f = await gj(FORMS, jsonOpt('POST', { info: { title: String(title).slice(0, 200), documentTitle: String(title).slice(0, 200) } }));
  const opt = (arr) => arr.map((v) => ({ value: String(v) }));
  const reqs = [{ updateFormInfo: { info: { description: String(desc || '') }, updateMask: 'description' } }];
  items.forEach((it, i) => {
    let item;
    if (it.kind === 'page') item = { title: it.title, description: it.desc || '', pageBreakItem: {} };
    else if (it.kind === 'grid') item = { title: it.title, description: it.desc || '', questionGroupItem: { grid: { columns: { type: 'RADIO', options: opt(it.options) } }, questions: it.rows.map((r) => ({ required: false, rowQuestion: { title: String(r) } })) } };
    else item = { title: it.title, description: it.desc || '', questionItem: { question: { required: it.kind === 'name', choiceQuestion: { type: it.kind === 'name' ? 'DROP_DOWN' : 'CHECKBOX', options: opt(it.options) } } } };
    reqs.push({ createItem: { item, location: { index: i } } });
  });
  const up = await gj(`${FORMS}/${f.formId}:batchUpdate`, jsonOpt('POST', { requests: reqs, includeFormInResponse: false }));
  const qmap = {};
  (up.replies || []).slice(1).forEach((rp, i) => {
    const it = items[i], q = (rp.createItem || {}).questionId || [];
    if (!it || !it.key) return;
    if (it.kind === 'grid') { qmap[it.key] = {}; q.forEach((qid, k) => { qmap[it.key][qid] = String(it.rows[k]); }); } else qmap[it.key] = q[0];
  });
  try { await formPublish(f.formId, true); } catch (e) { /* 예전 방식 설문지는 만들면 바로 공개됨 */ }
  return { ok: true, id: f.formId, url: f.responderUri || `https://docs.google.com/forms/d/${f.formId}/viewform`, qmap };
}
/* 제출 현황 시트: 제출한 번호만 적어 두고 "링크가 있는 누구나 보기"로 공개 → 학생 화면이 이미 낸 이름을 막을 때 읽음 (이름·응답 내용은 없음) */
async function statusCreate(title) {
  const c = await gj(SHEETS, jsonOpt('POST', { properties: { title: title.slice(0, 100) } }));
  const id = c.spreadsheetId;
  await gf(`${SHEETS}/${id}/values/A1?valueInputOption=RAW`, jsonOpt('PUT', { values: [['-']] }));
  try { const fo = await getFolder(); await gf(`${DRIVE}/${id}?addParents=${fo}&fields=id`, jsonOpt('PATCH', {})); } catch (e) { /* 폴더 이동 실패는 무시 */ }
  await gf(`${DRIVE}/${id}/permissions`, jsonOpt('POST', { role: 'reader', type: 'anyone' }));
  return { ok: true, id };
}
async function formResponses(id) {
  const out = []; let tok = '';
  for (let i = 0; i < 20; i++) {
    const j = await gj(`${FORMS}/${encodeURIComponent(id)}/responses?pageSize=5000${tok ? '&pageToken=' + encodeURIComponent(tok) : ''}`);
    out.push(...(j.responses || [])); tok = j.nextPageToken; if (!tok) break;
  }
  return { ok: true, responses: out };
}

/* ---------------- 비밀번호 (이 브라우저에서 확인) ---------------- */
async function sha256(s) {
  if (window.crypto && crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
  let h1 = 0x811c9dc5; for (const ch of s) { h1 ^= ch.charCodeAt(0); h1 = Math.imul(h1, 16777619) >>> 0; } return 'f' + h1.toString(16);
}
/* 비밀번호는 PBKDF2(20만 번 반복)로 바꿔서 저장 — 시트를 봐도 원래 비밀번호를 알아내기 어려움 */
const PBKDF2_N = 200000;
async function pbkdf2(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: PBKDF2_N }, k, 256);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const newSalt = () => { const a = new Uint8Array(16); crypto.getRandomValues(a); return [...a].map((x) => x.toString(16).padStart(2, '0')).join(''); };
async function storePw(pw) {
  const salt = newSalt();
  await setSetting('salt', salt); await setSetting('pwAlgo', 'pbkdf2'); await setSetting('pwHash', await pbkdf2(pw, salt));
}
/* 틀린 횟수는 브라우저에 기억 → 새로고침해도 초기화되지 않음. 5번 틀리면 5분, 그 뒤로 틀릴 때마다 2배씩 기다림 */
const LK = 'classapp_pwlock';
const lockState = () => { try { return JSON.parse(localStorage.getItem(LK) || '{}'); } catch (e) { return {}; } };
const setLockState = (o) => { try { localStorage.setItem(LK, JSON.stringify(o)); } catch (e) { /* 저장 안 됨 */ } };
let checking = false, okCache = null;
async function checkPw(pw) {
  const ls = lockState();
  if (ls.until && Date.now() < ls.until) { const e = new Error('LOCKED'); e.wait = Math.ceil((ls.until - Date.now()) / 60000); throw e; }
  const stored = setting('pwHash'), salt = setting('salt') || '', algo = setting('pwAlgo');
  if (okCache && okCache.pw === String(pw) && okCache.hash === stored) return;
  let ok;
  if (!stored) ok = String(pw) === DEFAULT_PW;
  else if (algo === 'pbkdf2') ok = (await pbkdf2(pw, salt)) === stored;
  else ok = (await sha256(salt + ':' + String(pw))) === stored;
  if (!ok) {
    const f = (ls.fails || 0) + 1, o = { fails: f };
    if (f >= 5) o.until = Date.now() + 300000 * Math.pow(2, Math.min(5, f - 5));
    setLockState(o);
    const er = new Error(f >= 5 ? 'LOCKED' : 'PW'); if (o.until) er.wait = Math.ceil((o.until - Date.now()) / 60000); throw er;
  }
  if (ls.fails) setLockState({});
  okCache = { pw: String(pw), hash: stored };
  // 예전 방식으로 저장된 비밀번호는 맞게 입력했을 때 새 방식으로 바꿔 둠
  if (stored && algo !== 'pbkdf2' && !checking) { checking = true; storePw(pw).catch(() => {}).finally(() => { checking = false; }); }
}
const weakPw = (p) => /^(.)\1+$/.test(p) || ['123456', '1234567', '12345678', '123456789', '654321', 'password', 'qwerty', '111111', '000000'].includes(String(p).toLowerCase()) || p === DEFAULT_PW;
const isDefaultPw = () => !setting('pwHash');
const isProt = (k) => !k || k.indexOf('grade:') === 0 || k.indexOf('survey:') === 0;

/* ---------------- 명렬표 / 설정 / 제출판 / 누가기록 / 데이터 ---------------- */
function readRoster(full) {
  const out = [];
  rows.roster.forEach((r) => {
    if (r[0] === '' && r[1] === '') return;
    const o = { num: Number(r[0]) || 0, name: r[1], gender: r[2], surname: r[10] || '' };
    if (full) for (let i = 3; i < ROSTER_KEYS.length; i++) o[ROSTER_KEYS[i]] = r[i];
    out.push(o);
  });
  return out;
}
const readBoards = () => rows.boards.filter((r) => r[0] !== '').map((r) => { let done = []; try { done = JSON.parse(r[3] || '[]'); } catch (e) { /* 빈 값 */ } let green = [], doneAt = {}; try { green = JSON.parse(r[5] || '[]'); } catch (e) { /* 빈 값 */ } try { doneAt = JSON.parse(r[6] || '{}'); } catch (e) { /* 빈 값 */ } return { id: r[0], title: r[1], locked: r[2] === 'Y', done, green, doneAt, created: Number(r[4]) || 0 }; });

const kvRows = () => rows.data;
const seenStamp = {}; let seenSigs = null, stampReady = false;   // 다른 창의 변경을 알아채기 위한 기준값
async function importDemo(db) {
  await ensure();
  const o = { ok: true };
  if (db.pw && db.pw !== DEFAULT_PW) await storePw(db.pw);
  await replaceAll('roster', (db.roster || []).map((r) => ROSTER_KEYS.map((k) => (r[k] == null ? '' : String(r[k]).slice(0, 500)))));
  if (db.seat) await setSetting('seat', JSON.stringify(db.seat));
  for (const b of db.boards || []) await upsert('boards', 0, [String(b.id), String(b.title || ''), b.locked ? 'Y' : 'N', JSON.stringify(b.done || []), String(b.created || Date.now()), JSON.stringify(b.green || []), JSON.stringify(b.doneAt || {})]);
  await replaceAll('logs', (db.logs || []).map((l) => [String(l.id), String(l.date), String(l.content || ''), String(l.names || ''), String(l.created || Date.now()), String(l.tone || ''), JSON.stringify(l.pairs || {})]));
  const idMap = {};
  for (const [id, f] of Object.entries(db.files || {})) { try { idMap[id] = (await upload(f.data, f.mime, f.name)).fileId; } catch (e) { /* 파일 하나 실패해도 계속 */ } }
  const kv = Object.entries(db.kv || {}).map(([k, v]) => {
    let val = v.v; if (k.indexOf('role:form:') === 0) { try { const j = JSON.parse(val); if (j.fileId && idMap[j.fileId]) { j.fileId = idMap[j.fileId]; val = JSON.stringify(j); } } catch (e) { /* 그대로 */ } }
    return [k, String(val), String(v.t || Date.now())];
  });
  await replaceAll('data', kv);
  return o;
}

/* ---------------- 드라이브 파일 ---------------- */
async function getFolder() {
  if (folderId) return folderId;
  const q = encodeURIComponent(`name = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  const f = await gj(`${DRIVE}?q=${q}&fields=files(id)&pageSize=1`);
  folderId = f.files && f.files.length ? f.files[0].id : (await gj(`${DRIVE}?fields=id`, jsonOpt('POST', { name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }))).id;
  return folderId;
}
const b64ToBytes = (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const bytesToB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
async function upload(b64, mime, name) {
  const bytes = b64ToBytes(String(b64 || '')); if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error('TOOBIG');
  const parent = await getFolder(), bd = 'b' + Math.random().toString(36).slice(2);
  const meta = JSON.stringify({ name: String(name || 'file').slice(0, 100), parents: [parent], mimeType: mime || 'application/octet-stream' });
  const body = new Blob([`--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${bd}\r\nContent-Type: ${mime || 'application/octet-stream'}\r\n\r\n`, bytes, `\r\n--${bd}--`]);
  const j = await gj(`${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${bd}` }, body });
  return { ok: true, fileId: j.id };
}

/* ---------------- 내보내기 (새 스프레드시트) ---------------- */
async function exportSheet(title, sheets) {
  sheets = (sheets || []).slice(0, 150); const used = {}, names = sheets.map((s) => {
    let n = String(s.name || '시트').replace(/[\[\]*?:/\\]/g, ' ').trim().slice(0, 90) || '시트', b = n, k = 2; while (used[n]) n = b.slice(0, 85) + ' ' + k++; used[n] = 1; return n;
  });
  const c = await gj(SHEETS, jsonOpt('POST', { properties: { title: String(title || '학급관리 내보내기').slice(0, 100) }, sheets: names.map((n) => ({ properties: { title: n, gridProperties: { frozenRowCount: 1 } } })) }));
  const data = sheets.map((s, i) => ({ range: `'${names[i]}'!A1`, values: (s.rows || []).slice(0, 20000).map((r) => r.map((v) => (v == null ? '' : v))) })).filter((d) => d.values.length);
  if (data.length) await gf(`${SHEETS}/${c.spreadsheetId}/values:batchUpdate`, jsonOpt('POST', { valueInputOption: 'RAW', data }));
  await gf(`${SHEETS}/${c.spreadsheetId}:batchUpdate`, jsonOpt('POST', { requests: c.sheets.map((s) => boldReq(s.properties.sheetId)) }));
  return { ok: true, url: c.spreadsheetUrl };
}
async function writeTable(name, data) {
  name = String(name || '').replace(/[\\/?*[\]:]/g, '_').slice(0, 90);
  if (name.indexOf('성적_') !== 0 || !Array.isArray(data) || !data.length || data.length > 500) throw new Error('BAD');
  await enqueue(async () => {
    let id = sheetIds[name];
    if (id == null) {
      const r = await gj(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: [{ addSheet: { properties: { title: name } } }] }));
      id = sheetIds[name] = r.replies[0].addSheet.properties.sheetId;
    } else await gf(`${SHEETS}/${ssId}/values/${A(name)}:clear`, jsonOpt('POST', {}));
    await gf(`${SHEETS}/${ssId}/values/${A(name, 'A1')}?valueInputOption=RAW`, jsonOpt('PUT', { values: data.map((r) => r.map((v) => (v == null ? '' : v))) }));
    await gf(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: [boldReq(id), freezeReq(id)] }));
  });
}

/* ---------------- 데이터 지우기 (학급 기초설정 → 데이터 관리) ---------------- */
async function clearData(targets) {
  const T_ = new Set(targets), plan = APP_CLEAR(T_);
  if (T_.has('roster')) await replaceAll('roster', []);
  if (T_.has('logs')) await replaceAll('logs', []);
  // 역할 양식 파일(드라이브)
  if (plan.files) for (const r of rows.data.filter((x) => x[0].indexOf('role:form:') === 0)) {
    try { const id = JSON.parse(r[1]).fileId; if (id) await gf(`${DRIVE}/${encodeURIComponent(id)}`, jsonOpt('PATCH', { trashed: true })); } catch (e) { /* 이미 없는 파일 */ }
  }
  if (plan.prefixes.length || plan.gradeCfg) {
    const keep = rows.data.filter((r) => r[0] !== '' && !plan.prefixes.some((p) => r[0] === p || r[0].indexOf(p) === 0)).map((r) => {
      if (r[0] !== 'grade:cfg' || !plan.gradeCfg) return r;
      try { const c = JSON.parse(r[1]); if (plan.gradeCfg.perf) c.perf = { '1': [], '2': [] }; if (plan.gradeCfg.evals) c.evals = []; return [r[0], JSON.stringify(c), String(Date.now())]; } catch (e) { return r; }
    });
    await replaceAll('data', keep);
  }
  // 시트에 내보낸 성적 탭(성적_…)도 지우기
  const tabs = Object.keys(sheetIds).filter((n) => n.indexOf('성적_') === 0 && ((plan.gradeCfg && plan.gradeCfg.perf && /^성적_[12]학기_/.test(n)) || (plan.gradeCfg && plan.gradeCfg.evals && !/^성적_[12]학기_/.test(n))));
  if (tabs.length) await enqueue(async () => {
    await gf(`${SHEETS}/${ssId}:batchUpdate`, jsonOpt('POST', { requests: tabs.map((n) => ({ deleteSheet: { sheetId: sheetIds[n] } })) }));
    tabs.forEach((n) => { delete sheetIds[n]; });
  });
  return { ok: true };
}
const APP_CLEAR = (t) => window.APP.clearPlan(t);

/* ---------------- 서버 동작 (예전 Apps Script와 같은 이름) ---------------- */
async function handle(action, d) {
  if (action === 'load') {
    await ensure(true);
    let full = false; if (d.pw) { await checkPw(d.pw); full = true; }
    const seat = setting('seat');
    return { ok: true, email, roster: readRoster(full), seat: seat ? JSON.parse(seat) : null, boards: readBoards(), defaultPw: isDefaultPw() };
  }
  await ensure();
  switch (action) {
    case 'unlock': await checkPw(d.pw); return { ok: true, roster: readRoster(true), defaultPw: isDefaultPw() };
    case 'saveRoster': {
      seenSigs = null;
      await checkPw(d.pw); if (!Array.isArray(d.rows) || d.rows.length > 200) throw new Error('BAD');
      await replaceAll('roster', d.rows.map((r) => ROSTER_KEYS.map((k) => (r[k] == null ? '' : String(r[k]).slice(0, 500))))); return { ok: true };
    }
    case 'saveSeat': seenSigs = null; await checkPw(d.pw); await setSetting('seat', JSON.stringify(d.seat)); return { ok: true };
    case 'changePw': {
      await checkPw(d.pw); const np = String(d.newPw || ''); if (np.length < 6) throw new Error('SHORT');
      if (weakPw(np)) throw new Error('WEAK'); await storePw(np); return { ok: true };
    }
    case 'saveBoard': {
      seenSigs = null;
      const b = d.board; if (!b || !b.id) throw new Error('BAD');
      await upsert('boards', 0, [String(b.id), String(b.title || '').slice(0, 200), b.locked ? 'Y' : 'N', JSON.stringify(b.done || []), String(b.created || Date.now()), JSON.stringify(b.green || []), JSON.stringify(b.doneAt || {})]); return { ok: true };
    }
    case 'deleteBoard': seenSigs = null; await removeRow('boards', 0, String(d.id)); return { ok: true };
    case 'kvGet': {
      await refreshIfOld();
      const keys = (d.keys || []).map(String); if (keys.some(isProt)) await checkPw(d.pw);
      const m = {}; keys.forEach((k) => { m[k] = null; }); const want = new Set(keys); newestKv((k) => want.has(k)).forEach((b, k) => { m[k] = b.v; });
      return { ok: true, values: m };
    }
    case 'kvList': {
      await refreshIfOld();
      const p = String(d.prefix || ''); if (isProt(p)) await checkPw(d.pw);
      return { ok: true, keys: [...newestKv((k) => k.indexOf(p) === 0)].map(([k, b]) => ({ key: k, updated: b.u })) };
    }
    case 'kvSet': {
      const key = String(d.key || ''); if (isProt(key)) await checkPw(d.pw);
      if (!/^[\w:.\- 가-힣]{1,120}$/.test(key)) throw new Error('BAD');
      const v = String(d.value); if (v.length > 45000) throw new Error('TOOBIG');
      const stamp = String(Date.now());
      await upsert('data', 0, [key, v, stamp]); seenStamp[key] = Number(stamp); return { ok: true };
    }
    case 'kvDel': { const key = String(d.key || ''); if (isProt(key)) await checkPw(d.pw); await removeRow('data', 0, key); delete seenStamp[key]; return { ok: true }; }
    case 'sync': await enqueue(async () => { await readAll(); }); return { ok: true };   // 다른 창이 바꾼 내용을 시트에서 다시 읽기
    case 'stamps': {   // 다른 창·기기가 바꾼 게 있는지 가볍게 확인 (항목 이름·저장 시각과 작은 탭들의 지문만 읽음)
      const rg = (tab, r) => 'ranges=' + A(T[tab].name, r);
      const j = await gj(`${SHEETS}/${ssId}/values:batchGet?${rg('data', 'A2:A')}&${rg('data', 'C2:C')}&${rg('boards', 'A2:G')}&${rg('roster', 'A2:K')}&${rg('settings', 'A2:B')}`);
      const V = (n) => (j.valueRanges[n] && j.valueRanges[n].values) || [], ks = V(0), us = V(1), cur = {};
      ks.forEach((r, n) => { const k = r[0]; if (k == null || k === '') return; const u = Number((us[n] || [])[0]) || 0; if (!(k in cur) || u >= cur[k]) cur[k] = u; });
      const sigs = { boards: JSON.stringify(V(2)), roster: JSON.stringify(V(3)), settings: JSON.stringify(V(4)) };
      const changed = [];
      if (stampReady) {
        Object.keys(cur).forEach((k) => { if (!(k in seenStamp) || cur[k] > seenStamp[k]) changed.push(k); });
        Object.keys(seenStamp).forEach((k) => { if (!(k in cur)) changed.push(k); });
      }
      const meta = !!(stampReady && seenSigs && (seenSigs.boards !== sigs.boards || seenSigs.roster !== sigs.roster || seenSigs.settings !== sigs.settings));
      Object.keys(seenStamp).forEach((k) => { delete seenStamp[k]; }); Object.assign(seenStamp, cur); seenSigs = sigs; stampReady = true;
      return { ok: true, changed, meta };
    }
    case 'logsLoad': await checkPw(d.pw); await refreshIfOld(); return { ok: true, logs: rows.logs.filter((r) => r[0] !== '').map((r) => ({ id: r[0], date: r[1], content: r[2], names: r[3], created: Number(r[4]) || 0, tone: r[5] || '', pairs: (() => { try { return JSON.parse(r[6] || '{}'); } catch (e) { return {}; } })() })) };
    case 'logSave': {
      await checkPw(d.pw); const l = d.log; if (!l || !l.id || !/^\d{4}-\d{2}-\d{2}$/.test(String(l.date))) throw new Error('BAD');
      await upsert('logs', 0, [String(l.id), String(l.date), String(l.content || '').slice(0, 5000), String(l.names || '').slice(0, 500), String(l.created || Date.now()), String(l.tone || ''), JSON.stringify(l.pairs || {}).slice(0, 2000)]); return { ok: true };
    }
    case 'logDel': await checkPw(d.pw); await removeRow('logs', 0, String(d.id)); return { ok: true };
    case 'clearData': await checkPw(d.pw); return clearData(d.targets || []);
    case 'writeTable': await checkPw(d.pw); await writeTable(d.name, d.rows); return { ok: true };
    case 'exportSheet': return exportSheet(d.title, d.sheets);
    case 'formCreate': return formsCall(() => formCreate(d.title, d.desc, d.items));
    case 'formResponses': return formsCall(() => formResponses(String(d.id)));
    case 'formClose': return formsCall(() => formPublish(String(d.id), !!d.open));
    case 'statusCreate': return statusCreate(String(d.title || '제출 현황'));
    case 'statusWrite': await gf(`${SHEETS}/${encodeURIComponent(String(d.id))}/values/A1?valueInputOption=RAW`, jsonOpt('PUT', { values: [[String(d.text || '-').slice(0, 2000)]] })); return { ok: true };
    case 'uploadFile': return upload(d.data, d.mime, d.name);
    case 'getFile': {
      const id = encodeURIComponent(String(d.fileId));
      const meta = await gj(`${DRIVE}/${id}?fields=name,mimeType`);
      const buf = new Uint8Array(await (await gf(`${DRIVE}/${id}?alt=media`)).arrayBuffer());
      return { ok: true, data: bytesToB64(buf), mime: meta.mimeType, name: meta.name };
    }
    case 'delFile': await gf(`${DRIVE}/${encodeURIComponent(String(d.fileId))}`, jsonOpt('PATCH', { trashed: true })); return { ok: true };
    default: throw new Error('UNKNOWN');
  }
}

APP.google = {
  clientId, setClientId: (v) => localStorage.setItem(CID_KEY, String(v || '').trim()), login, logout, hasToken, restore, importDemo, checkToken, tokenLeft: () => tokenExp - Date.now(),
  api: (action, data) => handle(action, data || {}),
  email: () => email
};
})();
