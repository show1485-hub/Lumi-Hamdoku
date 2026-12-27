// ── 햄도쿠 퍼즐 엔진: N×N 색 구역, 행·열·구역마다 햄스터 1마리, 대각선 포함 인접 금지 ──
function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function shuffle(arr, rnd) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

function randomPlacement(n, rnd) {
  const p = new Array(n), used = new Array(n).fill(false);
  const go = (r) => {
    if (r === n) return true;
    for (const c of shuffle([...Array(n).keys()], rnd)) {
      if (used[c] || (r > 0 && Math.abs(p[r - 1] - c) < 2)) continue;
      used[c] = true; p[r] = c;
      if (go(r + 1)) return true;
      used[c] = false;
    }
    return false;
  };
  return go(0) ? p : null;
}

// 정답 개수 세기 (limit개 찾으면 멈춤). regions: n*n 배열(구역 번호)
function solve(n, regions, limit = 2) {
  const sols = [], col = new Array(n).fill(false), reg = new Array(n).fill(false), p = new Array(n);
  const go = (r) => {
    if (sols.length >= limit) return;
    if (r === n) { sols.push(p.slice()); return; }
    for (let c = 0; c < n; c++) {
      const g = regions[r * n + c];
      if (col[c] || reg[g] || (r > 0 && Math.abs(p[r - 1] - c) < 2)) continue;
      col[c] = reg[g] = true; p[r] = c;
      go(r + 1);
      col[c] = reg[g] = false;
    }
  };
  go(0);
  return sols;
}

function growRegions(n, p, rnd) {
  const regions = new Array(n * n).fill(-1);
  for (let r = 0; r < n; r++) regions[r * n + p[r]] = r;
  let left = n * n - n;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  // 구역마다 성장 가중치를 달리해 크기·모양이 다양하게
  const weight = Array.from({ length: n }, () => 0.35 + rnd() * 1.3);
  while (left > 0) {
    const cand = [];
    for (let i = 0; i < n * n; i++) {
      if (regions[i] !== -1) continue;
      const r = Math.floor(i / n), c = i % n;
      for (const [dr, dc] of dirs) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const g = regions[rr * n + cc];
        if (g !== -1) cand.push([i, g]);
      }
    }
    let tot = 0; for (const [, g] of cand) tot += weight[g];
    let x = rnd() * tot, pick = cand[cand.length - 1];
    for (const k of cand) { x -= weight[k[1]]; if (x <= 0) { pick = k; break; } }
    regions[pick[0]] = pick[1]; left--;
  }
  return regions;
}

// 다른 정답을 막도록 경계 칸을 이웃 구역으로 넘겨 보며 고친다
function repair(n, regions, sol, rnd) {
  for (let step = 0; step < 60; step++) {
    const sols = solve(n, regions, 2);
    if (sols.length === 1) return true;
    if (!sols.length) return false;
    const alt = sols.find((s) => s.some((c, r) => c !== sol[r])) || sols[1];
    // 다른 정답에서 정답과 다른 위치 하나를 골라, 그 칸을 이웃 구역으로 옮긴다
    const diff = shuffle(alt.map((c, r) => [r, c]).filter(([r, c]) => sol[r] !== c), rnd);
    let moved = false;
    for (const [r, c] of diff) {
      const i = r * n + c, g0 = regions[i];
      const nb = [];
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const g = regions[rr * n + cc]; if (g !== g0) nb.push(g);
      }
      for (const g of shuffle(nb, rnd)) {
        regions[i] = g;
        if (connected(n, regions, g0)) { moved = true; break; }
        regions[i] = g0;
      }
      if (moved) break;
    }
    if (!moved) return false;
  }
  return solve(n, regions, 2).length === 1;
}
function connected(n, regions, g) {
  const cells = []; for (let i = 0; i < n * n; i++) if (regions[i] === g) cells.push(i);
  if (!cells.length) return false;
  const seen = new Set([cells[0]]), st = [cells[0]];
  while (st.length) {
    const i = st.pop(), r = Math.floor(i / n), c = i % n;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const j = rr * n + cc; if (regions[j] === g && !seen.has(j)) { seen.add(j); st.push(j); }
    }
  }
  return seen.size === cells.length;
}

export function generatePuzzle(n, seed = Date.now(), minSize = 1) {
  const rnd = makeRng(seed);
  for (let tries = 0; tries < 600; tries++) {
    const need = tries < 450 ? minSize : 1; // 너무 오래 걸리면 조건을 푼다
    const p = randomPlacement(n, rnd);
    if (!p) continue;
    const regions = growRegions(n, p, rnd);
    // 정답 위치는 구역 안에 그대로 있으므로, 구역 번호를 다시 매기기 전에 확인
    if (repair(n, regions, p, rnd)) {
      const sol = solve(n, regions, 2);
      const sizes = new Array(n).fill(0); for (const g of regions) sizes[g]++;
      if (sol.length === 1 && Math.min(...sizes) >= need) return { n, regions, solution: sol[0], seed };
    }
  }
  throw new Error('퍼즐 생성 실패');
}
export { solve };
