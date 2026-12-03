/* QR 코드 읽기 (사이트 안에 들어 있는 해독기 — 인터넷 도구 없이 바로 읽음)
   점(●) 모양·둥근 모서리·가운데 로고가 들어간 꾸민 QR도 읽도록, 칸 한가운데만 보고 판단하고
   가려진 부분은 오류 정정(리드-솔로몬)으로 되살림. 반듯하게 놓인 QR(화면 캡처·이미지 파일)에 맞춤 */
(() => {
'use strict';
/* ---------- GF(256) ---------- */
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a, b) => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);
const pw = (e) => EXP[((e % 255) + 255) % 255];
/* 다항식: 계수 배열, [0]이 가장 높은 차수 */
function polyEval(p, x) { let y = 0; for (const c of p) y = mul(y, x) ^ c; return y; }
/* 리드-솔로몬 오류 정정: msg(데이터+정정 바이트) 안의 틀린 바이트를 고침. 고칠 수 없으면 null */
function rsCorrect(msg, nsym) {
  const n = msg.length, S = [];
  let bad = false;
  for (let i = 0; i < nsym; i++) { const s = polyEval(msg, pw(i)); S.push(s); if (s) bad = true; }
  if (!bad) return msg;
  // 베를레캄프-매시: 오류 위치 다항식 (낮은 차수부터)
  let C = [1], Bp = [1], L = 0, m = 1, b = 1;
  for (let k = 0; k < nsym; k++) {
    let d = S[k]; for (let i = 1; i <= L; i++) d ^= mul(C[i] || 0, S[k - i]);
    if (d === 0) { m++; continue; }
    const T = C.slice(), coef = div(d, b);
    const need = Bp.length + m; while (C.length < need) C.push(0);
    for (let i = 0; i < Bp.length; i++) C[i + m] ^= mul(coef, Bp[i]);
    if (2 * L <= k) { L = k + 1 - L; Bp = T; b = d; m = 1; } else m++;
  }
  while (C.length > 1 && C[C.length - 1] === 0) C.pop();
  if (C.length - 1 !== L || L * 2 > nsym) return null;
  // 오류 자리 찾기 (치엔 탐색): 자리 j(낮은 차수 기준)의 X = α^j
  const pos = [];
  for (let j = 0; j < n; j++) { const xi = pw(-j); let v = 0; for (let i = C.length - 1; i >= 0; i--) v = mul(v, xi) ^ C[i]; if (v === 0) pos.push(j); }
  if (pos.length !== L) return null;
  // 포니: 오류 값 (b=0 생성 다항식)
  const Om = []; for (let i = 0; i < nsym; i++) { let v = 0; for (let j = 0; j <= i; j++) v ^= mul(S[j], C[i - j] || 0); Om.push(v); }
  const out = msg.slice();
  for (const j of pos) {
    const X = pw(j), Xi = pw(-j);
    let om = 0; for (let i = Om.length - 1; i >= 0; i--) om = mul(om, Xi) ^ Om[i];
    let dl = 0; for (let i = 1; i < C.length; i += 2) dl ^= mul(C[i], pw(-j * (i - 1)));
    if (!dl) return null;
    const e = mul(X, div(om, dl));
    out[n - 1 - j] ^= e;
  }
  for (let i = 0; i < nsym; i++) if (polyEval(out, pw(i))) return null;
  return out;
}

/* ---------- QR 표 (버전별 오류 정정 블록) — L, M, Q, H ---------- */
const ECC = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]];
const NBLK = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]];
const rawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const na = Math.floor(v / 7) + 2; r -= (25 * na - 10) * na - 55; if (v >= 7) r -= 36; } return r; };
function alignPos(v) {
  if (v === 1) return [];
  const na = Math.floor(v / 7) + 2, size = v * 4 + 17, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2;
  const r = [6]; for (let p = size - 7; r.length < na; p -= step) r.splice(1, 0, p); return r;
}
/* 형식 정보 15비트: (정정 수준, 마스크) 32가지 */
const FORMATS = [];
for (let d = 0; d < 32; d++) { let rem = d; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537); FORMATS.push({ bits: ((d << 10) | rem) ^ 0x5412, ecl: [1, 0, 3, 2][d >> 3], mask: d & 7 }); }
const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];

/* 격자(칸마다 검은지 흰지) → 글자 */
function decodeGrid(get, size) {
  const v = (size - 17) / 4; if (v < 1 || v > 40 || v % 1) return null;
  // 형식 정보: 두 군데에서 읽어 가장 가까운 값
  let f1 = 0, f2 = 0;
  const p1 = []; for (let i = 0; i <= 5; i++) p1.push([8, i]); p1.push([8, 7], [8, 8], [7, 8]); for (let i = 9; i < 15; i++) p1.push([14 - i, 8]);
  const p2 = []; for (let i = 0; i < 8; i++) p2.push([size - 1 - i, 8]); for (let i = 8; i < 15; i++) p2.push([8, size - 15 + i]);
  p1.forEach(([x, y], i) => { if (get(x, y)) f1 |= 1 << i; }); p2.forEach(([x, y], i) => { if (get(x, y)) f2 |= 1 << i; });
  const hd = (a, b) => { let x = a ^ b, c = 0; while (x) { c += x & 1; x >>= 1; } return c; };
  let best = null, bd = 99; FORMATS.forEach((F) => { const d = Math.min(hd(F.bits, f1), hd(F.bits, f2)); if (d < bd) { bd = d; best = F; } });
  if (!best || bd > 3) return null;
  // 기능 칸(위치·타이밍·정렬·형식·버전) 표시
  const fn = Array.from({ length: size }, () => new Uint8Array(size));
  const box = (x0, y0, w, h) => { for (let y = Math.max(0, y0); y < Math.min(size, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(size, x0 + w); x++) fn[y][x] = 1; };
  box(0, 0, 9, 9); box(size - 8, 0, 8, 9); box(0, size - 8, 9, 8);
  for (let i = 0; i < size; i++) { fn[6][i] = 1; fn[i][6] = 1; }
  const ap = alignPos(v); ap.forEach((a) => ap.forEach((b) => { if ((a === 6 && b === 6) || (a === 6 && b === size - 7) || (a === size - 7 && b === 6)) return; box(a - 2, b - 2, 5, 5); }));
  if (v >= 7) { box(size - 11, 0, 3, 6); box(0, size - 11, 6, 3); }
  // 데이터 비트 (지그재그)
  const nraw = Math.floor(rawModules(v) / 8), bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if (fn[y][x] || bits.length >= nraw * 8) continue;
      bits.push((get(x, y) ? 1 : 0) ^ (MASK[best.mask](x, y) ? 1 : 0));
    }
  }
  const cw = []; for (let i = 0; i < nraw; i++) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | (bits[i * 8 + k] || 0); cw.push(b); }
  // 블록 나누기 → 오류 정정
  const ecl = best.ecl, ec = ECC[ecl][v], nb = NBLK[ecl][v], shortN = nb - (nraw % nb), shortLen = Math.floor(nraw / nb);
  const blocks = []; for (let i = 0; i < nb; i++) blocks.push([]);
  let k = 0;
  for (let i = 0; i < shortLen - ec + 1; i++) for (let j = 0; j < nb; j++) { if (i === shortLen - ec && j < shortN) continue; blocks[j].push(cw[k++]); }
  for (let i = 0; i < ec; i++) for (let j = 0; j < nb; j++) blocks[j].push(cw[k++]);
  const data = [];
  for (const bl of blocks) { const fixed = rsCorrect(bl, ec); if (!fixed) return null; data.push(...fixed.slice(0, fixed.length - ec)); }
  return parseData(data, v);
}
/* 데이터 바이트 → 글자 (숫자·영숫자·바이트(UTF-8) 모드) */
function parseData(bytes, v) {
  let p = 0; const rd = (n) => { let r = 0; for (let i = 0; i < n; i++) { const by = bytes[p >> 3]; if (by == null) throw new Error('end'); r = (r << 1) | ((by >> (7 - (p & 7))) & 1); p++; } return r; };
  const grp = v <= 9 ? 0 : v <= 26 ? 1 : 2, AN = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const out = []; let txt = '';
  const flush = () => { if (out.length) { try { txt += new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(out)); } catch (e) { txt += String.fromCharCode(...out); } out.length = 0; } };
  try {
    while (p + 4 <= bytes.length * 8) {
      const mode = rd(4);
      if (mode === 0) break;
      if (mode === 7) { const b = rd(8); if (b & 0x80) rd(b & 0x40 ? 16 : 8); continue; }   // ECI (UTF-8로 봄)
      if (mode === 1) { flush(); let n = rd([10, 12, 14][grp]); while (n >= 3) { txt += String(rd(10)).padStart(3, '0'); n -= 3; } if (n === 2) txt += String(rd(7)).padStart(2, '0'); else if (n === 1) txt += String(rd(4)); }
      else if (mode === 2) { flush(); let n = rd([9, 11, 13][grp]); while (n >= 2) { const x = rd(11); txt += AN[Math.floor(x / 45)] + AN[x % 45]; n -= 2; } if (n) txt += AN[rd(6)]; }
      else if (mode === 4) { let n = rd([8, 16, 16][grp]); while (n--) out.push(rd(8)); }
      else break;   // 한자(kanji) 등은 읽지 않음
    }
  } catch (e) { /* 끝까지 읽음 */ }
  flush();
  return txt || null;
}

/* ---------- 그림에서 QR 찾기 ---------- */
function otsu(gray) {
  const h = new Array(256).fill(0); gray.forEach((g) => h[g]++);
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
  let sb = 0, wb = 0, best = 0, th = 128; const tot = gray.length;
  for (let t = 0; t < 256; t++) { wb += h[t]; if (!wb) continue; const wf = tot - wb; if (!wf) break; sb += t * h[t]; const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf); if (v > best) { best = v; th = t; } }
  return th;
}
/* 위치 찾기 무늬(■ 세 개): 가로로 1:1:3:1:1 비율인 곳을 찾고 세로로 확인 */
function finders(dark, W, H) {
  const cands = [];
  const ratioOk = (s) => { const t = s[0] + s[1] + s[2] + s[3] + s[4]; if (t < 7) return false; const m = t / 7, tol = m * 0.7; return Math.abs(s[0] - m) < tol && Math.abs(s[1] - m) < tol && Math.abs(s[2] - 3 * m) < 3 * tol && Math.abs(s[3] - m) < tol && Math.abs(s[4] - m) < tol; };
  const vcheck = (cx, cy, maxLen) => {
    const D = (y) => y >= 0 && y < H && dark[y * W + cx];
    if (!D(cy)) return null;
    let y = cy; while (y >= 0 && D(y)) y--; const t1 = y; while (y >= 0 && !D(y)) y--; const t2 = y; while (y >= 0 && D(y)) y--; const t3 = y;
    y = cy; while (y < H && D(y)) y++; const b1 = y; while (y < H && !D(y)) y++; const b2 = y; while (y < H && D(y)) y++; const b3 = y;
    const s = [t2 - t3, t1 - t2, b1 - t1 - 1, b2 - b1, b3 - b2];
    if (!ratioOk(s) || s.reduce((a, b) => a + b) > maxLen * 2) return null;
    return { cy: (t1 + b1) / 2, h: s.reduce((a, b) => a + b) };
  };
  // 진짜 위치 무늬인지 확인: 가운데 3칸은 검정, 2칸 바깥 고리는 흰색, 3칸 바깥 고리는 검정 (8방향)
  const at = (x, y) => { const X = Math.round(x), Y = Math.round(y); return X >= 0 && Y >= 0 && X < W && Y < H ? dark[Y * W + X] : 0; };
  const ringOk = (c) => {
    let miss = 0; const m = c.ms;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (!at(c.x + dx * m * 0.9, c.y + dy * m * 0.9)) miss++;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (at(c.x + dx * m * 2, c.y + dy * m * 2)) miss++;
    // 바깥 검은 고리 (둥근 모서리도 되게 모서리는 피해서)
    for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3], [3, 1.5], [3, -1.5], [-3, 1.5], [-3, -1.5], [1.5, 3], [-1.5, 3], [1.5, -3], [-1.5, -3]]) if (!at(c.x + dx * m, c.y + dy * m)) miss++;
    return miss <= 3;
  };
  const step = Math.max(1, Math.floor(H / 400));
  for (let y = 0; y < H; y += step) {
    const runs = []; let x = 0;
    while (x < W) { const c = dark[y * W + x]; let e = x; while (e < W && dark[y * W + e] === c) e++; runs.push([c, x, e - x]); x = e; }
    for (let i = 0; i + 4 < runs.length; i++) {
      if (!runs[i][0]) continue;
      const s = [runs[i][2], runs[i + 1][2], runs[i + 2][2], runs[i + 3][2], runs[i + 4][2]];
      if (!ratioOk(s)) continue;
      const tot = s.reduce((a, b) => a + b), cx = Math.round(runs[i + 2][1] + runs[i + 2][2] / 2);
      const vc = vcheck(cx, y, tot); if (!vc) continue;
      const c = { x: runs[i + 2][1] + runs[i + 2][2] / 2, y: vc.cy, ms: (tot + vc.h) / 14 };
      if (ringOk(c)) cands.push(c);
    }
  }
  // 가까운 후보끼리 묶기
  const cl = [];
  cands.forEach((c) => { const g = cl.find((q) => Math.hypot(q.x0 - c.x, q.y0 - c.y) < q.ms * 2.5); if (g) { g.sx += c.x; g.sy += c.y; g.sm += c.ms; g.n++; g.x = g.sx / g.n; g.y = g.sy / g.n; g.ms = g.sm / g.n; } else cl.push({ x: c.x, y: c.y, x0: c.x, y0: c.y, ms: c.ms, sx: c.x, sy: c.y, sm: c.ms, n: 1 }); });
  return cl.filter((q) => q.n >= 1).sort((a, b) => b.n - a.n);
}
function decodeImageData(d, W, H) {
  const gray = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { const a = d[i * 4 + 3] / 255; gray[i] = Math.round((d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) * a + 255 * (1 - a)); }
  const th = otsu(gray);
  for (const inv of [false, true]) {
    const dark = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) dark[i] = (gray[i] <= th) !== inv ? 1 : 0;
    const F = finders(dark, W, H).slice(0, 14);
    // 세 개 고르기: 직각을 이루는 조합
    for (let a = 0; a < F.length; a++) for (let b = a + 1; b < F.length; b++) for (let c = b + 1; c < F.length; c++) {
      const P = [F[a], F[b], F[c]];
      const ms = (P[0].ms + P[1].ms + P[2].ms) / 3;
      if (Math.max(...P.map((q) => q.ms)) > Math.min(...P.map((q) => q.ms)) * 1.6) continue;
      // 직각 꼭짓점 = 왼쪽 위
      let best = -1, bv = 1;
      for (let k = 0; k < 3; k++) { const o = P[k], p = P[(k + 1) % 3], q = P[(k + 2) % 3]; const ux = p.x - o.x, uy = p.y - o.y, vx = q.x - o.x, vy = q.y - o.y; const cos = Math.abs(ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)); if (cos < bv) { bv = cos; best = k; } }
      if (bv > 0.25) continue;
      const TL = P[best]; let TR = P[(best + 1) % 3], BL = P[(best + 2) % 3];
      if ((TR.x - TL.x) * (BL.y - TL.y) - (TR.y - TL.y) * (BL.x - TL.x) < 0) [TR, BL] = [BL, TR];
      const dist = (Math.hypot(TR.x - TL.x, TR.y - TL.y) + Math.hypot(BL.x - TL.x, BL.y - TL.y)) / 2;
      const est = Math.round(dist / ms) + 7, v0 = Math.round((est - 17) / 4);
      for (const v of [v0, v0 - 1, v0 + 1, v0 - 2, v0 + 2]) {
        if (v < 1 || v > 40) continue;
        const size = v * 4 + 17, ux = (TR.x - TL.x) / (size - 7), uy = (TR.y - TL.y) / (size - 7), vx = (BL.x - TL.x) / (size - 7), vy = (BL.y - TL.y) / (size - 7);
        const mod = Math.hypot(ux, uy), r = Math.max(0, Math.floor(mod * 0.18));
        const cache = new Int8Array(size * size).fill(-1);
        const get = (x, y) => {
          const ci = y * size + x; if (cache[ci] >= 0) return cache[ci];
          const px = TL.x + (x - 3) * ux + (y - 3) * vx, py = TL.y + (x - 3) * uy + (y - 3) * vy;
          let n = 0, dk = 0;
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = Math.round(px + dx), Y = Math.round(py + dy); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; n++; dk += dark[Y * W + X]; }
          return (cache[ci] = n && dk * 2 > n ? 1 : 0);
        };
        const t = decodeGrid(get, size); if (t) return t;
      }
    }
  }
  return null;
}
window.QRDecode = {
  fromCanvas(cv) { try { const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height); return decodeImageData(d.data, cv.width, cv.height); } catch (e) { return null; } },
  fromImageData: decodeImageData, _rs: rsCorrect
};
})();
