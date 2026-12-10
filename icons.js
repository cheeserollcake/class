/* 버튼 아이콘 통일: 글자를 보고 알맞은 아이콘을 앞에 붙여요 (모든 페이지 공통)
   설정 = 톱니 / 내려받기 = 받침 위 아래 화살표 / 올리기 = 받침 위 위 화살표 / 양식 내려받기 = 문서+원 화살표 / 저장·보관 = 구름 위 화살표
   파일 형식이 정해진 내려받기(한글·워드·엑셀·스프레드시트·PDF·PNG)는 그 형식 아이콘 */
(() => {
'use strict';
const NS = 'http://www.w3.org/2000/svg';
const LINE = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const SVG = {
  gear: `<svg viewBox="0 0 24 24" ${LINE}><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6a.5.5 0 0 0 .1-.6l-1.9-3.3a.5.5 0 0 0-.6-.2l-2.4 1a7.3 7.3 0 0 0-1.7-1l-.4-2.5a.5.5 0 0 0-.5-.4h-3.8a.5.5 0 0 0-.5.4l-.4 2.5a7.3 7.3 0 0 0-1.7 1l-2.4-1a.5.5 0 0 0-.6.2L2.5 8.8a.5.5 0 0 0 .1.6l2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6a.5.5 0 0 0-.1.6l1.9 3.3c.1.2.4.3.6.2l2.4-1a7.3 7.3 0 0 0 1.7 1l.4 2.5c0 .2.2.4.5.4h3.8c.3 0 .5-.2.5-.4l.4-2.5a7.3 7.3 0 0 0 1.7-1l2.4 1c.2.1.5 0 .6-.2l1.9-3.3a.5.5 0 0 0-.1-.6z"/><circle cx="12" cy="12" r="3"/></svg>`,
  download: `<svg viewBox="0 0 24 24" ${LINE} stroke-width="2.4"><path d="M12 4v10"/><path d="M7.5 10l4.5 4.5 4.5-4.5"/><path d="M5 15.5v2A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-2"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" ${LINE} stroke-width="2.4"><path d="M12 14.5V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M5 15.5v2A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-2"/></svg>`,
  template: `<svg viewBox="0 0 24 24" ${LINE} stroke-width="1.8"><path d="M11 21H6.5A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3H13l5 5v3"/><path d="M13 3v5h5"/><circle cx="17" cy="17" r="4.2"/><path d="M17 19.2v-4.4M15.2 16.6l1.8-1.8 1.8 1.8"/></svg>`,
  narrow: `<svg viewBox="0 0 24 24" ${LINE}><path d="M3 12h6M6.5 9.5L9 12l-2.5 2.5M21 12h-6M17.5 9.5L15 12l2.5 2.5M12 5v14"/></svg>`,
  widen: `<svg viewBox="0 0 24 24" ${LINE}><path d="M3 12h7M5.5 9.5L3 12l2.5 2.5M21 12h-7M18.5 9.5L21 12l-2.5 2.5"/><path d="M12 5v14" stroke-dasharray="2 2.5"/></svg>`,
  grid4: `<svg viewBox="0 0 24 24" ${LINE}><rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/></svg>`,
  fsexit: `<svg viewBox="0 0 24 24" ${LINE}><path d="M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5"/><path d="M9 9L3.5 3.5M15 9l5.5-5.5M9 15l-5.5 5.5M15 15l5.5 5.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/></svg>`,
  picfit: `<svg viewBox="0 0 24 24" ${LINE}><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg>`,
  newwin: `<svg viewBox="0 0 24 24" ${LINE}><path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/></svg>`,
  qr: `<svg viewBox="0 0 24 24" ${LINE}><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 20.5h1M20.5 14v1.5"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" ${LINE}><path d="M12 20s-7.5-4.6-9.2-9.3C1.7 7.4 3.8 4.5 7 4.5c2 0 3.6 1.2 5 3 1.4-1.8 3-3 5-3 3.2 0 5.3 2.9 4.2 6.2C19.5 15.4 12 20 12 20z"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" ${LINE}><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M14.5 7.5l2 2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" ${LINE}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" ${LINE}><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/></svg>`,
  unlock: `<svg viewBox="0 0 24 24" ${LINE}><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7"/><path d="M12 14.5v2.5"/></svg>`,
  box: `<svg viewBox="0 0 24 24" ${LINE}><rect x="3" y="4" width="18" height="4.5" rx="1.2"/><path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5"/><path d="M10 12.5h4"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24" ${LINE} stroke-width="2"><path d="M7.5 18.5H7a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 17.8 8.6 4.5 4.5 0 0 1 17 18.5h-.5"/><path d="M12 20.5V12M9 14.5l3-3 3 3"/></svg>`
};
const FMT = { hwp: ['HWP', '#1f6fd1'], docx: ['DOC', '#2b579a'], xlsx: ['XLS', '#1d6f42'], gsheet: ['SHT', '#0f9d58'], pdf: ['PDF', '#e0362c'], png: ['PNG', '#8e44ad'], csv: ['CSV', '#5f6b7a'] };
const BRAND = {
  xlsx: `<svg viewBox="0 0 24 24"><rect x="7" y="3" width="15" height="18" rx="2" fill="#21a366"/><path d="M14.5 3v18M7 9h15M7 15h15" stroke="#fff" stroke-opacity=".45" stroke-width="1"/><rect x="2" y="6" width="12" height="12" rx="2" fill="#107c41"/><path d="M5.3 9.2l5.4 5.6M10.7 9.2l-5.4 5.6" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>`,
  gsheet: `<svg viewBox="0 0 24 24"><path d="M6.2 2h8.6L20 7.2V20.6c0 .8-.6 1.4-1.4 1.4H6.2c-.8 0-1.4-.6-1.4-1.4V3.4C4.8 2.6 5.4 2 6.2 2z" fill="#0f9d58"/><path d="M14.8 2v5.2H20z" fill="#87ceac"/><rect x="8" y="10.5" width="9" height="7.5" rx=".6" fill="#fff"/><path d="M8 14.2h9M12.1 10.5v7.5" stroke="#0f9d58" stroke-width="1.3"/></svg>`,
  docx: `<svg viewBox="0 0 24 24"><rect x="7" y="3" width="15" height="18" rx="2" fill="#41a5ee"/><path d="M10 8h9M10 12h9M10 16h9" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/><rect x="2" y="6" width="12" height="12" rx="2" fill="#185abd"/><path d="M4.6 9.3l1.4 5.4 2-4.2 2 4.2 1.4-5.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>`
};
const fmtSvg = (k) => { if (BRAND[k]) return BRAND[k]; const [t, c] = FMT[k]; return `<svg viewBox="0 0 24 24"><path d="M6 2.8h8.2L19 7.6V20a1.2 1.2 0 0 1-1.2 1.2H6A1.2 1.2 0 0 1 4.8 20V4A1.2 1.2 0 0 1 6 2.8z" fill="#fff" stroke="currentColor" stroke-width="1.4"/><path d="M14 2.8v4.8h5" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="1.5" y="11.2" width="17" height="7.6" rx="1.6" fill="${c}"/><text x="10" y="17.1" font-size="6.2" font-weight="800" font-family="Arial,sans-serif" text-anchor="middle" fill="#fff">${t}</text></svg>`; };
function icon(k) {
  const s = document.createElement('span'); s.className = 'ic ic-' + k; s.setAttribute('aria-hidden', 'true');
  s.innerHTML = SVG[k] || (FMT[k] ? fmtSvg(k) : '');
  return s;
}
window.APP = window.APP || {};
window.APP.icon = icon;
/* 너비 조정 버튼: "↔ 기본" 한 개. 누를 때마다 좁게 → 보통 → 넓게 → 기본 순서로 바뀜 */
window.APP.WIDTHS = ['좁게', '보통', '넓게', '기본'];
window.APP.widthCtl = (idx, n, onChange) => {
  const L = window.APP.WIDTHS, b = document.createElement('button');
  b.type = 'button'; b.className = 'wbtn'; b.dataset.noic = '1';
  b.title = '너비 조정 (누를 때마다 바뀌어요)';
  b.innerHTML = '<span class="wbtn-ar">↔</span>';
  b.append(document.createTextNode(' ' + (L[idx] || L[L.length - 1])));
  b.onclick = () => onChange((idx + 1) % n);
  return b;
};
/* 자물쇠: 잠겨 있으면 닫힌 자물쇠, 아니면 열린 자물쇠 */
window.APP.lockIc = (closed) => { const s = icon(closed ? 'lock' : 'unlock'); s.classList.add('ic-lockmark'); return s; };

const EMOJI = /^[\s⚙🗄📄📥📤💾⬇⬆📁🗂️️]+/u;
function pick(t) {
  if (/스프레드시트.*(양식|내보내기|만들기)|^(구글 )?스프레드시트$/.test(t)) return 'gsheet';
  if (/양식.*(받기|내려)|업로드 양식|양식 받기|템플릿|양식 만들기/.test(t)) return 'template';
  if (/업로드|올리기/.test(t) || (/불러오기/.test(t) && /PDF|엑셀|파일/i.test(t))) return 'upload';
  const fmtish = /\.(hwpx?|docx|xlsx|pdf|png|csv)\b|\((PNG|PDF|HWP|XLSX)\)|^(구글 )?스프레드시트$|내보내기|내려받기|다운로드|저장|파일/i.test(t);
  if (fmtish) {
    if (/hwpx?|한글/i.test(t)) return 'hwp';
    if (/docx|워드/i.test(t)) return 'docx';
    if (/스프레드시트|구글 시트/.test(t)) return 'gsheet';
    if (/xlsx|엑셀/i.test(t)) return 'xlsx';
    if (/csv/i.test(t)) return 'csv';
    if (/pdf/i.test(t)) return 'pdf';
    if (/png|이미지|그림/i.test(t)) return 'png';
  }
  if (/내보내기|내려받기|다운로드|백업/.test(t)) return 'download';
  if (/^기록하기$|^이미지 고르기$/.test(t)) return t === '기록하기' ? 'cloud' : 'upload';
  if (/^보관/.test(t) && !/삭제|안 됨|중…|했/.test(t)) return 'box';   // 보관함에 넣기 · 보관함 열기 = 상자
  if (/저장|보관/.test(t) && !/삭제|저장된|저장한|안 됨|중…|됨$|했/.test(t)) return 'cloud';
  if (/설정( 수정)?$/.test(t) && !/가져오기|기초설정/.test(t)) return 'gear';
  return null;
}
const SKIP = '.cz-foot button, .cz-foot-in button, .tab, .nav-btn, .chip, .cz-seg button, .tw-seg button, .lv, .cell, .scell, .nm-cell, .nm-pick, .cz-chip, .cz-opt, .abs-chip, .bw-cell, .cz-cchip, .side-toggle, .menu-fab, .x, .cz-live, .cz-flag, .cz-srcchip, .lv-group button, [data-noic]';
function deco(b) {
  if (b.dataset.ic || b.matches(SKIP)) return;
  const t = (b.textContent || '').replace(EMOJI, '').trim();
  if (!t || t.length > 30) { if (b.dataset.ick && !b.querySelector(':scope > .ic')) { b.dataset.ic = b.dataset.ick; b.prepend(icon(b.dataset.ick)); } return; }
  const k = pick(t) || b.dataset.ick; if (!k) return;   // 글자가 '저장 중…'처럼 바뀌어도 처음 아이콘 유지
  b.dataset.ic = k; b.dataset.ick = k;
  b.title = t; b.setAttribute('aria-label', t);   // 글자는 숨기고, 마우스를 올리면 설명이 떠요
  b.prepend(icon(k)); b.classList.add('has-ic', 'ic-only');
}
function scan(root) { if (root.nodeType !== 1) return; if (root.tagName === 'BUTTON') deco(root); root.querySelectorAll && root.querySelectorAll('button').forEach(deco); }
function start() {
  scan(document.body);
  new MutationObserver((ms) => ms.forEach((m) => {
    m.addedNodes.forEach(scan);
    if (m.type === 'childList' && m.target.nodeType === 1) {   // 버튼 글자를 통째로 바꾸면 아이콘이 지워지므로 다시 붙이기
      const b = m.target.closest('button');
      if (b && b.dataset.ick && !b.querySelector(':scope > .ic')) { delete b.dataset.ic; deco(b); }
    }
    if (m.type === 'characterData' && m.target.parentElement) {
      const b = m.target.parentElement.closest('button');
      if (b && !b.dataset.ic) deco(b);
      else if (b && b.classList.contains('ic-only')) { const t = (b.textContent || '').replace(EMOJI, '').trim(); if (t) { b.title = t; b.setAttribute('aria-label', t); } }
    }
  })).observe(document.body, { childList: true, subtree: true, characterData: true });
}
if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
