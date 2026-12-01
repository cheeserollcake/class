/* 바로가기: 자주 가는 사이트를 카드로 모아 두기 (섹션으로 나누기, 끌어서 순서 바꾸기, QR 띄우기) */
(() => {
'use strict';
const { h, toast, errMsg } = APP;
const KEY = 'links:main';
const COLORS = ['#ffffff', '#fde68a', '#a7f3d0', '#bfdbfe', '#fbcfe8', '#ddd6fe', '#fed7aa', '#fecaca', '#99f6e4', '#e5e7eb'];
const LK = { data: null, loading: null };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const safeUrl = (u) => /^https?:\/\/[^\s<>"']+$/i.test(String(u || '').trim());
const fixUrl = (u) => { u = String(u || '').trim(); if (u && !/^[a-z]+:\/\//i.test(u)) u = 'https://' + u; return u; };

function load() {
  if (LK.data) return Promise.resolve(LK.data);
  if (!LK.loading) LK.loading = APP.kvGet([KEY]).then((o) => { LK.data = o[KEY] || { cols: 3, items: [] }; if (!Array.isArray(LK.data.items)) LK.data.items = []; return LK.data; }).finally(() => { LK.loading = null; });
  return LK.loading;
}
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => APP.kvSet(KEY, LK.data).catch((e) => toast(e.message === 'TOOBIG' ? '바로가기가 너무 많아요. 몇 개를 지워 주세요.' : errMsg(e), true)), 400);
}
APP.onClear.push(() => { LK.data = null; });

/* ---------- 카드·섹션 고치기 창 ---------- */
function editDialog(it, onDone) {
  const isSec = it.type === 'section', d = { title: it.title || '', url: it.url || '', note: it.note || '', color: it.color || '#ffffff' };
  const title = h('input', { value: d.title, maxlength: 40, placeholder: isSec ? '섹션 이름 (예: 수업 자료)' : '제목 (예: 학교 홈페이지)' });
  const url = isSec ? null : h('input', { value: d.url, maxlength: 2000, placeholder: '링크 (https://…)', inputmode: 'url' });
  const note = isSec ? null : h('input', { value: d.note, maxlength: 80, placeholder: '비고 (예: 아이디는 학교 메일)' });
  const pal = isSec ? null : h('div', { class: 'lk-pal' });
  const drawPal = () => pal && pal.replaceChildren(...COLORS.map((c) => h('button', { type: 'button', class: 'lk-sw' + (d.color === c ? ' on' : ''), style: `background:${c}`, title: '카드 색', 'data-noic': '1', onclick: () => { d.color = c; drawPal(); } })));
  drawPal();
  const err = h('div', { class: 'err' });
  const close = () => ov.remove();
  const ok = () => {
    const t = title.value.trim(); if (!t) { err.textContent = isSec ? '섹션 이름을 적어 주세요' : '제목을 적어 주세요'; title.focus(); return; }
    if (!isSec) {
      const u = fixUrl(url.value); if (!safeUrl(u)) { err.textContent = '링크 주소가 올바르지 않아요 (https://로 시작하는 주소)'; url.focus(); return; }
      Object.assign(it, { title: t, url: u, note: note.value.trim(), color: d.color });
    } else it.title = t;
    close(); onDone(it);
  };
  [title, url, note].filter(Boolean).forEach((x) => x.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') close(); }));
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal lk-dlg' },
    h('h3', null, it.id ? (isSec ? '섹션 고치기' : '바로가기 고치기') : (isSec ? '섹션 추가' : '바로가기 추가')),
    h('label', { class: 'lk-lb' }, isSec ? '섹션 이름' : '제목'), title,
    isSec ? null : h('label', { class: 'lk-lb' }, '링크'), url,
    isSec ? null : h('label', { class: 'lk-lb' }, '비고'), note,
    isSec ? null : h('label', { class: 'lk-lb' }, '카드 색'), pal,
    err,
    h('div', { class: 'row' }, h('button', { onclick: close }, '취소'), h('button', { class: 'primary', onclick: ok }, it.id ? '고치기' : '추가'))));
  document.body.append(ov); setTimeout(() => title.focus(), 0);
}

/* ---------- QR 창 ---------- */
function qrDialog(it) {
  const size = Math.min(360, innerWidth - 80);
  const cv = APP.qrCanvas ? APP.qrCanvas(it.url, size) : h('div', null, 'QR을 그릴 수 없어요');
  const close = () => ov.remove();
  const ov = h('div', { class: 'overlay', onclick: (e) => { if (e.target === ov) close(); } }, h('div', { class: 'modal lk-qr' },
    h('h3', null, it.title), h('div', { class: 'muted lk-qr-url' }, it.url), cv,
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: close }, '닫기'))));
  document.body.append(ov);
}

/* ---------- 페이지 ---------- */
APP.pages.links = () => {
  const wrap = h('div', { class: 'lk-page' });
  const tool = (ic, tip, fn, extra) => h('button', { class: 'has-ic ic-only', 'data-noic': '1', title: tip, onclick: fn }, APP.icon(ic), tip, extra || null);
  const addBtn = h('button', { class: 'primary lk-add', 'data-noic': '1', title: '카드·섹션 추가', onclick: (e) => addMenu(e.currentTarget) }, '+');
  const colBtn = h('button', { class: 'has-ic per-btn', 'data-noic': '1', onclick: () => { const D = LK.data; if (!D) return; D.cols = (D.cols % 4) + 1; save(); drawCol(); draw(); } });
  const drawCol = () => { const n = (LK.data && LK.data.cols) || 3; colBtn.replaceChildren(APP.icon('grid4'), h('b', null, String(n))); colBtn.title = `한 줄에 카드 ${n}개 (누를 때마다 1→2→3→4)`; };
  drawCol();
  APP.pageTool(addBtn); APP.pageTool(colBtn);

  function addMenu(anchor) {
    document.querySelectorAll('.lk-menu').forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect();
    const m = h('div', { class: 'lk-menu', style: `top:${r.bottom + 6}px;right:${Math.max(8, innerWidth - r.right)}px` },
      h('button', { 'data-noic': '1', onclick: () => { m.remove(); editDialog({ type: 'card' }, (it) => { it.id = uid(); LK.data.items.push(it); save(); draw(); }); } }, '🔗 바로가기 카드 추가'),
      h('button', { 'data-noic': '1', onclick: () => { m.remove(); editDialog({ type: 'section' }, (it) => { it.id = uid(); LK.data.items.push(it); save(); draw(); }); } }, '▤ 섹션 추가'));
    document.body.append(m);
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
  }

  const grid = h('div', { class: 'lk-grid' });
  function draw() {
    const D = LK.data; if (!D) return;
    grid.style.setProperty('--cols', D.cols || 3);
    if (!D.items.length) return grid.replaceChildren(h('div', { class: 'card placeholder lk-empty' }, '오른쪽 위 + 를 눌러 자주 가는 사이트를 카드로 추가해 보세요. 섹션을 만들어 나눌 수도 있어요.'));
    grid.replaceChildren(...D.items.map(itemEl));
  }
  function itemEl(it) {
    const grip = h('span', { class: 'lk-grip', title: '끌어서 옮기기' }, '⠿');
    const edit = tool('pencil', '고치기', (e) => { e.stopPropagation(); editDialog(it, () => { save(); draw(); }); });
    const del = tool('trash', '삭제', async (e) => {
      e.stopPropagation();
      if (!await uiConfirm(it.type === 'section' ? `"${it.title}" 섹션을 지울까요?\n(섹션 아래의 카드는 지워지지 않아요)` : `"${it.title}" 바로가기를 지울까요?`)) return;
      LK.data.items = LK.data.items.filter((x) => x !== it); save(); draw();
    });
    let el;
    if (it.type === 'section') {
      el = h('div', { class: 'lk-item lk-sec', 'data-id': it.id }, grip, h('h3', null, it.title), h('div', { class: 'lk-acts' }, edit, del));
    } else {
      const qr = tool('qr', 'QR 코드', (e) => { e.stopPropagation(); qrDialog(it); });
      el = h('div', { class: 'lk-item lk-card', 'data-id': it.id, style: `--lkc:${it.color || '#fff'}`, title: it.url, onclick: () => { if (safeUrl(it.url)) window.open(it.url, '_blank', 'noopener'); } },
        h('div', { class: 'lk-top' }, grip, h('div', { class: 'lk-acts' }, qr, edit, del)),
        h('div', { class: 'lk-title' }, it.title),
        it.note ? h('div', { class: 'lk-note' }, it.note) : null);
    }
    [grip].forEach((g) => { g.addEventListener('pointerdown', (e) => dragItem(e, el)); g.addEventListener('click', (e) => e.stopPropagation()); });
    return el;
  }
  /* 끌어서 순서 바꾸기 (보이는 순서대로 저장) */
  function dragItem(e, el) {
    e.preventDefault(); e.stopPropagation();
    const g = window;   // 끄는 동안 카드가 DOM에서 옮겨지므로 창 전체에서 움직임을 받음
    el.classList.add('lk-drag'); let moved = false;
    const mv = (ev) => {
      const t = document.elementFromPoint(ev.clientX, ev.clientY); const o = t && t.closest('.lk-item');
      if (!o || o === el || o.parentNode !== grid) return;
      const r = o.getBoundingClientRect(), wide = o.classList.contains('lk-sec');
      const after = wide ? ev.clientY > r.top + r.height / 2 : (ev.clientY > r.bottom - r.height * 0.25 || (ev.clientY > r.top + r.height * 0.25 && ev.clientX > r.left + r.width / 2));
      grid.insertBefore(el, after ? o.nextSibling : o); moved = true;
    };
    const up = () => {
      g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
      el.classList.remove('lk-drag');
      if (!moved) return;
      const order = [...grid.children].map((x) => x.dataset.id), by = new Map(LK.data.items.map((x) => [x.id, x]));
      LK.data.items = order.map((id) => by.get(id)).filter(Boolean); save();
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  }

  wrap.append(grid, APP.loading());
  load().then(() => { wrap.lastChild.remove(); drawCol(); draw(); }).catch((e) => wrap.replaceChildren(h('div', { class: 'card placeholder' }, errMsg(e))));
  return wrap;
};
})();
