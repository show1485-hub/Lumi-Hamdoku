// ── 햄도쿠 (Hamdoku) — frontend ──
const KIND = 'hamdoku';
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6.5 8.5 5 4.5l4 2M17.5 8.5 19 4.5l-4 2"/><path d="M4 15c0-4.4 3.6-8 8-8s8 3.6 8 8c0 2.8-3.6 4.5-8 4.5S4 17.8 4 15z"/><circle cx="9.3" cy="13" r=".9" fill="currentColor" stroke="none"/><circle cx="14.7" cy="13" r=".9" fill="currentColor" stroke="none"/><path d="M11 15.4c.6.5 1.4.5 2 0"/></svg>';
const X_SVG = '<svg viewBox="0 0 24 24" class="hd-x"><path d="M6 6l12 12M18 6 6 18" stroke="#fff" stroke-width="4.2" stroke-linecap="round"/></svg>';
const SEED = (lost) => `<svg viewBox="0 0 20 30" class="hd-seed${lost ? ' lost' : ''}"><path d="M10 1C4 7 3 17 5 23c1 4 3 6 5 6s4-2 5-6c2-6 1-16-5-22z" fill="${lost ? '#d9776b' : '#8a7356'}" stroke="#3e2f22" stroke-width="1.6"/><path d="M10 4v23M7 8c-1 6-1 12 1 18M13 8c1 6 1 12-1 18" stroke="${lost ? '#f4c2b8' : '#efe2c6'}" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`;
const PALETTE = ['#f0958a', '#f0c95e', '#6f86d6', '#5cbf6e', '#e07ad0', '#7fc6ec', '#f2a65a', '#45bfae', '#a98be0'];
const DIFF = { easy: { ko: '쉬움', min: 1, mult: 1, perHam: 10 }, normal: { ko: '보통', min: 2, mult: 1.5, perHam: 16 }, hard: { ko: '어려움', min: 3, mult: 2, perHam: 24 } };
const MODES = { coop: { ko: '협동', d: '번갈아 한 마리씩 · 막히면 도와달라고 하기' }, vs: { ko: '대결', d: '같은 판을 누가 먼저 다 찾나' }, watch: { ko: '구경', d: '혼자 풀고 캐릭터는 옆에서 한마디' } };
const SKILL = { slow: { ko: '생초보', k: 1 }, normal: { ko: '중수', k: 0.6 }, pro: { ko: '쌉고수', k: 0.33 }, god: { ko: '신', k: 0.18 } };
const FREQ = { rare: { ko: '가끔', cd: 40, p: 0.25 }, some: { ko: '종종', cd: 20, p: 0.45 }, often: { ko: '자주', cd: 10, p: 0.75 } };

function pickText(m) {
  for (const k of ['mes', 'content', 'text', 'message', 'body', 'swipe']) { const v = m?.[k]; if (typeof v === 'string' && v.trim()) return v; }
  return '';
}

export function setup(ctx) {
  const tab = ctx.ui.registerDrawerTab({ id: 'hamdoku', title: '햄도쿠', shortName: '햄도쿠', description: '캐릭터와 함께 하는 햄스터 찾기 퍼즐', keywords: ['hamdoku', 'hamster', 'puzzle', 'game', '햄도쿠', '햄스터', '퍼즐', '게임'], headerTitle: '햄도쿠 🐹', iconSvg: ICON });
  const removeStyle = ctx.dom.addStyle(CSS);
  const root = document.createElement('div'); root.className = 'hd'; tab.root.appendChild(root);
  const doc = root.ownerDocument || document;
  const win = doc.defaultView || window;
  const LS = win.localStorage;
  const lsGet = (k, d) => { try { const v = LS.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { LS.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const settings = Object.assign({ size: 6, difficulty: 'normal', mode: 'coop', skill: 'normal', talk: true, freq: 'some', autoX: false, connectionId: '' }, lsGet('hamdoku-settings', {}));
  const saveSettings = () => lsSet('hamdoku-settings', settings);
  const customImg = Object.assign({}, lsGet('hamdoku-imgs', {}));
  const img = (k) => customImg[k] || IMGS[k];

  // ── 백엔드 왕복 ──
  const prefix = (ctx.uuid?.v4?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
  let seq = 0; const pending = new Map();
  const offMsg = ctx.onBackendMessage((f) => {
    if (f?.type !== KIND) return;
    const p = pending.get(f.requestId); if (!p) return;
    pending.delete(f.requestId); clearTimeout(p.t); p.res(f);
  });
  const call = (action, data = {}, timeout = 90000) => new Promise((res, rej) => {
    const requestId = `${prefix}:${++seq}`;
    const t = setTimeout(() => { pending.delete(requestId); rej(new Error('응답 시간 초과')); }, timeout);
    pending.set(requestId, { res, t });
    try { ctx.sendToBackend({ type: KIND, requestId, action, chatId: chatIdNow(), ...data }); } catch (e) { clearTimeout(t); pending.delete(requestId); rej(e); }
  });

  // ── 채팅 추적 ──
  let currentChatId = null;
  const chatIdNow = () => { if (currentChatId) return currentChatId; const m = (win.location.pathname || '').match(/\/chat\/([^/?#]+)/); return m ? decodeURIComponent(m[1]) : ''; };
  let stats = null, charName = '', chatAvailable = false, loadErr = '';
  async function load() {
    try {
      const r = await call('load', {}, 20000);
      if (!r.ok) throw new Error(r.error);
      chatAvailable = !!r.chatAvailable; stats = r.stats || null; charName = r.charName || '';
      if (r.chatId) currentChatId = r.chatId;
      loadErr = '';
    } catch (e) { loadErr = e.message; }
    if (!game) render();
  }
  const evOffs = [];
  const onChat = (cid) => { const next = typeof cid === 'string' && cid ? cid : null; if (!next || next === currentChatId) return; currentChatId = next; stopGame(); stats = null; charName = ''; load(); };
  try { evOffs.push(ctx.events.on('CHAT_SWITCHED', (p) => onChat(p && p.chatId))); } catch (e) { /* optional */ }
  try { evOffs.push(ctx.events.on('CHAT_CHANGED', (p) => onChat(p && p.chatId))); } catch (e) { /* optional */ }

  // ── 게임 상태 ──
  let game = null; let view = 'home'; let timer = null;
  let speech = { text: '', who: '', loading: false, dim: false };
  let talkBusy = false, lastTalkAt = 0, lastActAt = Date.now(), idleSaid = false, flash = {};

  const nameOr = () => charName || '캐릭터';
  const fmt = (sec) => { sec = Math.max(0, Math.floor(sec)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };

  function newGame(samePuzzle) {
    stopGame();
    const n = Math.max(4, Math.min(9, Number(settings.size) || 6));
    const d = DIFF[settings.difficulty] || DIFF.normal;
    const puzzle = samePuzzle && game0 ? game0 : generatePuzzle(n, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, d.min);
    game0 = puzzle;
    const colorOrder = shuffle(PALETTE.slice(), Math.random).slice(0, n);
    game = {
      p: puzzle, n, colors: colorOrder, marks: new Array(n * n).fill(0), by: new Array(n * n).fill(''),
      seeds: 3, mistakes: 0, hints: 0, mode: settings.mode, difficulty: settings.difficulty,
      active: 0, lastTick: Date.now(), over: null, history: [], turn: 'user',
      vs: { done: 0, next: 0 }, combo: 0, cm: new Array(n * n).fill(0), cflash: {},
    };
    if (game.mode === 'vs') game.vs.next = vsInterval();
    view = 'game'; lastActAt = Date.now(); idleSaid = false;
    speech = { text: '', who: nameOr(), loading: false, dim: false };
    render();
    timer = setInterval(tick, 500);
    talk('start', `새 판 시작! ${n}×${n} ${d.ko}, ${MODES[game.mode].ko} 모드로 함께 하기로 했다.`, true);
  }
  let game0 = null;
  function stopGame() { if (timer) clearInterval(timer); timer = null; }
  const visible = () => root.isConnected && !doc.hidden && root.offsetParent !== null;

  function tick() {
    if (!game || game.over) return;
    const now = Date.now();
    const live = visible() && view === 'game';
    if (live) game.active += (now - game.lastTick) / 1000;
    game.lastTick = now;
    const t = root.querySelector('[data-hd="time"]'); if (t) t.textContent = fmt(game.active);
    if (game.mode === 'vs' && live) {
      game.vs.next -= 0.5;
      if (game.vs.next <= 0) {
        if (!charStep()) return; // 이번 단계는 ✕·실수만
        const n = game.n, k = game.vs.done, mine = userCount();
        renderVsBar();
        if (k >= n) return finish('lose');
        if (k === Math.ceil(n / 2)) talk('vsHalf', `${nameOr()}이(가) 벌써 햄스터 ${k}/${n}마리를 찾았다. 유저는 ${mine}마리.`);
        else if (k === n - 1) talk('vsLast', `${nameOr()}이(가) 마지막 한 마리만 남겼다! 유저는 ${mine}/${n}.`, true);
      }
    }
    if (live && now - lastActAt > 75000 && !idleSaid) { idleSaid = true; talk('idle', '유저가 한참 동안 아무것도 안 놓고 고민 중이다.'); }
  }
  function vsInterval() {
    const d = DIFF[game?.difficulty || settings.difficulty] || DIFF.normal;
    const base = d.perHam * (SKILL[settings.skill] || SKILL.normal).k * (0.7 + (game?.n || 6) / 20);
    return base * (0.6 + Math.random() * 0.8);
  }
  // 대결: 캐릭터 판에서 한 단계 진행. 햄스터를 놓았으면 true
  function charStep() {
    const { n, p, cm } = game;
    const target = charPick(cm);
    if (target == null) { game.vs.done = n; return true; }
    const g = p.regions[target];
    const missP = { slow: 0.22, normal: 0.12, pro: 0.04, god: 0.01 }[settings.skill] ?? 0.12;
    const wrongs = []; for (let j = 0; j < n * n; j++) if (p.regions[j] === g && j !== target && cm[j] === 0 && open(j, cm)) wrongs.push(j);
    const r = Math.random();
    if (wrongs.length && r < missP) { // 틀린 칸에 놓았다가 당황
      const j = wrongs[Math.floor(Math.random() * wrongs.length)];
      game.cflash[j] = 'sad'; renderCharBoard();
      setTimeout(() => { if (!game) return; delete game.cflash[j]; game.cm[j] = 1; renderCharBoard(); }, 900);
      game.vs.next = vsInterval() * 0.45;
      if (Math.random() < 0.5) talk('vsCharMiss', `${nameOr()}이(가) 자기 판에서 햄스터를 틀린 칸에 놓았다가 당황했다.`);
      return false;
    }
    if (wrongs.length >= 2 && r < missP + 0.45) { // 고민하며 ✕부터
      shuffle(wrongs, Math.random).slice(0, 1 + Math.floor(Math.random() * 2)).forEach((j) => { cm[j] = 1; });
      renderCharBoard(); game.vs.next = vsInterval() * 0.3;
      return false;
    }
    cm[target] = 2; autoXAround(target, cm);
    game.cflash[target] = 'happy'; setTimeout(() => { if (game) { delete game.cflash[target]; renderCharBoard(); } }, 900);
    game.vs.done++; game.vs.next = vsInterval() * 0.75;
    renderCharBoard();
    if (game.vs.done < n - 1 && game.vs.done !== Math.ceil(n / 2) && Math.random() < 0.3) talk('vsCharGood', `${nameOr()}이(가) 자기 판에서 햄스터를 하나 더 찾았다. (${nameOr()} ${game.vs.done}/${n}, 유저 ${userCount()}/${n})`);
    return true;
  }
  const userCount = () => game ? game.marks.filter((m) => m === 2).length : 0;

  // 아직 햄스터를 놓을 수 있는 칸인가 (놓인 햄스터들과 안 겹침)
  function open(i, marks = game.marks) {
    const { n, p } = game; if (marks[i] !== 0 && marks[i] !== 1) return false;
    const r = Math.floor(i / n), c = i % n;
    for (let j = 0; j < n * n; j++) {
      if (marks[j] !== 2) continue;
      const rr = Math.floor(j / n), cc = j % n;
      if (rr === r || cc === c || p.regions[j] === p.regions[i] || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) return false;
    }
    return true;
  }
  function autoXAround(i, marks = game.marks) {
    const { n, p } = game; const r = Math.floor(i / n), c = i % n;
    for (let j = 0; j < n * n; j++) {
      if (marks[j] !== 0) continue;
      const rr = Math.floor(j / n), cc = j % n;
      if (rr === r || cc === c || p.regions[j] === p.regions[i] || (Math.abs(rr - r) <= 1 && Math.abs(cc - c) <= 1)) marks[j] = 1;
    }
  }
  // 캐릭터가 둘 칸: 남은 후보가 가장 적은 구역의 정답 칸
  function charPick(marks = game.marks) {
    const { n, p } = game; let best = null, bestCnt = 99;
    for (let g = 0; g < n; g++) {
      const r = p.solution.findIndex((c, rr) => p.regions[rr * n + c] === g);
      const ans = r * n + p.solution[r];
      if (marks[ans] === 2) continue;
      let cnt = 0; for (let j = 0; j < n * n; j++) if (p.regions[j] === g && marks[j] !== 1 && open(j, marks)) cnt++;
      if (cnt < bestCnt) { bestCnt = cnt; best = ans; }
    }
    return best;
  }
  function regionOf(i) { return game.p.regions[i]; }

  function placeHamster(i, who) {
    const { n, p } = game; const r = Math.floor(i / n), c = i % n;
    if (p.solution[r] === c) {
      game.marks[i] = 2; game.by[i] = who;
      if (settings.autoX || who === 'char') autoXAround(i);
      flash[i] = 'happy'; setTimeout(() => { delete flash[i]; if (game && !game.over) renderBoard(); }, 900);
      return true;
    }
    return false;
  }

  function userTap(i) {
    if (!game || game.over || game.marks[i] === 2) return;
    if (game.mode === 'coop' && game.turn !== 'user') return;
    lastActAt = Date.now(); idleSaid = false;
    const m = game.marks[i];
    if (m === 0) { game.history.push([i, 0]); game.marks[i] = 1; renderBoard(); return; }
    // ✕ → 햄스터 시도
    game.history.push([i, 1]);
    if (placeHamster(i, 'user')) {
      game.combo++;
      const k = userCount(), n = game.n;
      const copied = game.mode === 'vs' && game.cm[i] === 2;
      if (copied) game.copies = (game.copies || 0) + 1;
      renderAll();
      if (k >= n) return finish(game.mode === 'vs' ? 'win' : 'clear');
      if (copied && (game.copies === 1 || game.copies >= 3 || Math.random() < 0.5)) talk('vsCopy', game.copies >= 3
        ? `유저가 또 ${nameOr()}의 판을 훔쳐보고 똑같은 칸에 햄스터를 놓았다. 벌써 ${game.copies}번째 컨닝이다. (유저 ${k}/${n}, ${nameOr()} ${game.vs.done}/${n})`
        : `유저가 ${nameOr()}의 판을 슬쩍 훔쳐보고, ${nameOr()}이(가) 이미 찾은 칸과 똑같은 자리에 햄스터를 놓은 것 같다. 컨닝을 눈치챘다. (유저 ${k}/${n})`, game.copies === 1 || game.copies === 3);
      else if (game.mode === 'vs' && k === game.vs.done + 1 && k >= 2 && Math.random() < 0.6) talk('vsLead', `유저가 햄스터 ${k}/${n}마리로 ${nameOr()}(${game.vs.done}마리)을(를) 앞질렀다.`);
      else if (game.combo >= 3 && game.combo % 3 === 0) talk('combo', `유저가 틀리지 않고 연속으로 ${game.combo}마리째 맞혔다. (${k}/${n})`);
      else talk('good', `유저가 햄스터 자리를 정확히 찾아 놓았다. (${k}/${n})`);
      if (game.mode === 'coop') { game.turn = 'char'; renderAll(); setTimeout(charTurn, 1100); }
    } else {
      game.seeds--; game.mistakes++; game.combo = 0;
      flash[i] = 'sad'; renderAll();
      setTimeout(() => { delete flash[i]; if (game) { game.marks[i] = 1; renderBoard(); } }, 900);
      if (game.seeds <= 0) { setTimeout(() => finish(game.mode === 'vs' ? 'lose' : 'fail'), 700); return; }
      talk('miss', `유저가 햄스터를 틀린 칸에 놓았다. 해바라기씨(목숨)가 ${game.seeds}개 남았다.`, game.seeds === 1);
    }
  }
  function charTurn() {
    if (!game || game.over || game.mode !== 'coop') return;
    const i = charPick();
    if (i == null) { game.turn = 'user'; renderAll(); return; }
    placeHamster(i, 'char');
    game.turn = 'user';
    const k = userCount(), n = game.n;
    renderAll();
    if (k >= n) return finish('clear');
    talk('charTurn', `${nameOr()}이(가) 자기 차례에 햄스터 한 마리를 찾아 놓았다. (${k}/${n}) 이제 유저 차례.`);
  }
  function hint() {
    if (!game || game.over || game.mode === 'vs') return;
    if (game.mode === 'coop' && game.turn !== 'user') return;
    const i = charPick(); if (i == null) return;
    game.hints++; lastActAt = Date.now();
    placeHamster(i, 'char');
    const k = userCount(), n = game.n; renderAll();
    if (k >= n) return finish('clear');
    talk('hint', `유저가 막혀서 도와달라고 했고, ${nameOr()}이(가) 햄스터 한 마리 자리를 알려 주었다. (${k}/${n})`, true);
  }
  function undo() {
    if (!game || game.over) return;
    while (game.history.length) {
      const [i, prev] = game.history.pop();
      if (game.marks[i] === 2) continue; // 맞힌 햄스터는 고정
      game.marks[i] = prev; break;
    }
    renderBoard();
  }
  function clearX() { if (!game || game.over) return; for (let i = 0; i < game.marks.length; i++) if (game.marks[i] === 1) game.marks[i] = 0; game.history = []; renderBoard(); }

  function finish(outcome) {
    if (!game || game.over) return;
    game.over = outcome; stopGame();
    const d = DIFF[game.difficulty] || DIFF.normal, n = game.n;
    let gain = 0;
    if (outcome === 'clear' || outcome === 'win') {
      gain = Math.round(n * n * 10 * d.mult + game.seeds * 50 + Math.max(0, n * 25 - game.active / 2) - game.hints * 30);
      if (game.mode === 'coop') gain = Math.round(gain * 0.8);
      gain = Math.max(10, gain);
      for (let i = 0; i < n * n; i++) if (game.marks[i] === 2) flash[i] = 'happy';
    }
    game.gain = gain;
    renderAll();
    const sec = Math.round(game.active);
    const desc = {
      clear: game.mode === 'coop' ? `${nameOr()}와(과) 유저가 함께 판을 다 풀었다! (${fmt(sec)}, 실수 ${game.mistakes}번)` : `유저가 판을 다 풀었다! (${fmt(sec)}, 실수 ${game.mistakes}번)`,
      fail: '해바라기씨를 다 잃어서 이번 판은 실패했다.',
      win: `대결에서 유저가 ${nameOr()}보다 먼저 햄스터를 다 찾아서 이겼다! (${fmt(sec)})` + (game.copies ? ` 그런데 그중 ${game.copies}마리는 ${nameOr()}의 판을 컨닝해서 찾았다.` : ''),
      lose: game.seeds <= 0 ? `대결 중 유저가 해바라기씨를 다 잃어서 ${nameOr()}이(가) 이겼다.` : `대결에서 ${nameOr()}이(가) 먼저 햄스터를 다 찾아서 이겼다. 유저는 ${userCount()}/${n}마리.`,
    }[outcome];
    talk('end', desc, true);
    call('record', { result: { size: n, mode: game.mode, difficulty: game.difficulty, outcome, sec, mistakes: game.mistakes, gain, charName: nameOr() } })
      .then((r) => { if (r.ok) { stats = r.stats; renderHeader(); } }).catch(() => {});
  }

  // ── 캐릭터 대사 ──
  const FALLBACK = {
    start: ['좋아, 시작해 볼까?', '이번 판도 같이 해 보자.'], good: ['오, 맞혔네.', '좋아, 그거야!'], combo: ['연속으로 맞히네?', '오늘 감 좋은데?'],
    miss: ['앗, 거기는 아니야.', '아깝다, 다시 생각해 봐.'], charTurn: ['내 차례! 여기다.', '이 녀석은 여기 있었네.'], hint: ['여기 봐 봐.', '이 칸이야, 쉿.'],
    idle: ['많이 어려워?', '천천히 해도 돼.'], vsHalf: ['나 벌써 반이나 찾았다?', '서둘러야 할걸?'], vsLast: ['한 마리만 더!', '이제 끝이 보인다.'], vsLead: ['어라, 빠르네?', '잠깐, 벌써?'], vsCharMiss: ['앗, 이게 아니었나…', '방금 건 못 본 걸로 해.'], vsCopy: ['야, 너 방금 내 판 봤지?', '어디서 베끼고 있어?'], vsCharGood: ['하나 더 찾았다~', '이 정도는 껌이지.'],
    end: ['수고했어!', '재밌었다, 한 판 더?'],
  };
  function situation() {
    if (!game) return '';
    const n = game.n;
    return `${n}×${n} ${DIFF[game.difficulty].ko}, ${MODES[game.mode].ko} 모드. 찾은 햄스터 ${userCount()}/${n}` + (game.mode === 'vs' ? `, ${nameOr()} 진행 ${game.vs.done}/${n}` : '') + `. 해바라기씨 ${game.seeds}/3, 경과 ${fmt(game.active)}.`;
  }
  function talk(kind, event, force) {
    if (!settings.talk) return;
    const f = FREQ[settings.freq] || FREQ.some;
    const now = Date.now();
    if (!force) {
      if (talkBusy || now - lastTalkAt < f.cd * 1000) return;
      if (kind !== 'idle' && Math.random() > f.p) return;
    }
    if (talkBusy && !force) return;
    lastTalkAt = now; talkBusy = true;
    const myGame = game;
    speech = { text: '', who: nameOr(), loading: true, dim: false }; renderSpeech();
    let context = [];
    try { context = (ctx.messages?.getRecent?.(8) || []).filter((m) => m && m.is_system !== true).map((m) => ({ role: m.is_user === false ? 'assistant' : 'user', text: pickText(m) })).filter((m) => m.text); } catch (e) { context = []; }
    call('line', { event, situation: situation(), context, connectionId: settings.connectionId }, 60000)
      .then((r) => {
        if (game !== myGame && myGame) return;
        if (r.ok && r.text) { if (r.charName) charName = r.charName; speech = { text: r.text, who: nameOr(), loading: false, dim: false }; }
        else throw new Error(r.error || '빈 응답');
      })
      .catch((e) => {
        const arr = FALLBACK[kind] || FALLBACK.good;
        speech = { text: arr[Math.floor(Math.random() * arr.length)], who: nameOr(), loading: false, dim: true, err: e.message };
      })
      .finally(() => { talkBusy = false; renderSpeech(); });
  }

  // ── 렌더 ──
  function render() {
    if (!root.isConnected) tab.root.appendChild(root);
    if (view === 'game' && game) return renderGameShell();
    if (view === 'settings') return renderSettings();
    renderHome();
  }
  function headerHTML() {
    const s = stats || {};
    return `<div class="hd-top">
      <button class="hd-round" data-act="${view === 'game' ? 'home' : 'noop'}" title="처음 화면" ${view === 'game' ? '' : 'style="visibility:hidden"'}>‹</button>
      <div class="hd-stat"><small>레벨</small><b>${esc(s.level || 1)}</b></div>
      <div class="hd-stat"><small>점수</small><b>${esc(s.score || 0)}</b></div>
      ${game && view === 'game' ? `<div class="hd-stat"><small>${game.difficulty === 'hard' ? '🔥 ' : ''}난이도</small><b class="sm">${DIFF[game.difficulty].ko}</b></div>` : ''}
      <button class="hd-round" data-act="settings" title="설정">⚙</button>
    </div>`;
  }
  function renderHeader() { const h = root.querySelector('.hd-top'); if (h) h.outerHTML = headerHTML(); }
  function renderHome() {
    const s = stats;
    const opt = (name, val, label, sub) => `<button class="hd-opt${settings[name] == val ? ' on' : ''}" data-set="${name}" data-val="${val}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`;
    root.innerHTML = `${headerHTML()}
      <div class="hd-title"><img src="${img('happy')}" alt=""><div><b>햄도쿠</b><small>${chatAvailable ? esc(nameOr()) + '와(과) 함께 햄스터 찾기' : '캐릭터 대화방을 열면 함께 할 수 있어요'}</small></div></div>
      ${loadErr ? `<p class="hd-err">${esc(loadErr)}</p>` : ''}
      <div class="hd-card"><div class="hd-lab">모드</div><div class="hd-opts col">${Object.entries(MODES).map(([k, m]) => opt('mode', k, m.ko, m.d)).join('')}</div></div>
      <div class="hd-card"><div class="hd-lab">판 크기</div><div class="hd-opts">${[5, 6, 7, 8, 9].map((n) => opt('size', n, `${n}×${n}`)).join('')}</div>
        <div class="hd-lab">난이도</div><div class="hd-opts">${Object.entries(DIFF).map(([k, d]) => opt('difficulty', k, d.ko)).join('')}</div>
        ${settings.mode === 'vs' ? `<div class="hd-lab">${esc(nameOr())} 실력</div><div class="hd-opts">${Object.entries(SKILL).map(([k, d]) => opt('skill', k, d.ko)).join('')}</div>` : ''}</div>
      <button class="hd-start" data-act="start">시작하기</button>
      ${rulesHTML()}
      ${s ? `<div class="hd-card hd-rec"><div class="hd-lab">이 대화방 기록</div>
        <div>${s.played}판 · 완료 ${s.clears} · 대결 ${s.vs.win}승 ${s.vs.lose}패 · 협동 ${s.coop.clears}번</div>
        ${s.last ? `<small>최근: ${s.last.size}×${s.last.size} ${DIFF[s.last.difficulty]?.ko || ''} ${MODES[s.last.mode]?.ko || ''} · ${({ clear: '완료', win: '승리', lose: '패배', fail: '실패' })[s.last.outcome] || ''} · ${fmt(s.last.sec)}</small>` : ''}</div>` : ''}`;
  }
  function rulesHTML() {
    const mini = (cells) => `<span class="hd-mini">${cells.map((c) => `<i class="${c}"></i>`).join('')}</span>`;
    return `<div class="hd-rules">
      <div>${mini(['x', 'x', 'x', 'x', 'h', 'e', 'x', 'e', 'e'])}<span>색깔당 햄스터 1마리</span></div>
      <div>${mini(['e', 'x', 'e', 'x', 'h', 'x', 'e', 'x', 'e'])}<span>행과 열마다 햄스터 1마리</span></div>
      <div>${mini(['x', 'x', 'x', 'x', 'h', 'x', 'x', 'x', 'x'])}<span>햄스터 접촉 불가</span></div>
    </div>`;
  }
  function renderGameShell() {
    const g = game;
    root.innerHTML = `${headerHTML()}
      <div class="hd-pills">
        <div class="hd-pill"><img src="${img('base')}" alt=""><b data-hd="count"></b></div>
        <div class="hd-pill seeds" data-hd="seeds"></div>
        <div class="hd-pill time">⏱ <span data-hd="time">${fmt(g.active)}</span></div>
      </div>
      ${rulesHTML()}
      <div data-hd="vs"></div>
      ${g.mode === 'vs' ? `<div class="hd-duel">
        <div class="hd-side me"><div class="hd-side-lab"><span>나</span><b data-hd="mecnt"></b></div>
          <div class="hd-board-wrap"><div class="hd-board" data-hd="board" style="--n:${g.n}"></div></div></div>
        <div class="hd-side char"><div class="hd-side-lab"><span>${esc(nameOr())}</span><b data-hd="chcnt"></b></div>
          <div class="hd-board-wrap mini"><div class="hd-board" data-hd="cboard" style="--n:${g.n}"></div></div></div>
        <div data-hd="over"></div>
      </div>` : `<div class="hd-board-wrap"><div class="hd-board" data-hd="board" style="--n:${g.n}"></div><div data-hd="over"></div></div>`}
      <div class="hd-tools">
        <button data-act="undo">↶ 되돌리기</button>
        <button data-act="clearx">✕ 지우기</button>
        ${g.mode !== 'vs' ? '<button data-act="hint">🐹 도와줘</button>' : ''}
        <button data-act="restart">↻ 새 판</button>
      </div>
      <div class="hd-speech" data-hd="speech"></div>
      <p class="hd-tip">칸을 누르면 빈칸 → ✕ → 햄스터. 빈칸에서 손가락을 끌면 ✕를 여러 개 칠 수 있어요.</p>`;
    renderAll(); renderSpeech();
  }
  function renderAll() { renderBoard(); renderCharBoard(); renderPills(); renderVsBar(); renderOver(); }
  function renderCharBoard() {
    const b = root.querySelector('[data-hd="cboard"]'); if (!b || !game) return;
    const { n, p, colors, cm, cflash } = game;
    let h = '';
    for (let i = 0; i < n * n; i++) {
      const f = cflash[i], m = cm[i];
      const inner = f === 'sad' ? `<img class="hd-ham shake" src="${img('sad')}" alt="">`
        : m === 2 ? `<img class="hd-ham${f === 'happy' ? ' pop' : ''}" src="${img(f === 'happy' || game.over === 'lose' ? 'happy' : 'base')}" alt="">` : m === 1 ? X_SVG : '';
      h += `<div class="hd-cell" style="background:${colors[p.regions[i]]}">${inner}</div>`;
    }
    b.innerHTML = h;
  }
  function renderPills() {
    if (!game) return;
    const c = root.querySelector('[data-hd="count"]'); if (c) c.textContent = `${userCount()}/${game.n}`;
    const s = root.querySelector('[data-hd="seeds"]'); if (s) s.innerHTML = [0, 1, 2].map((k) => SEED(k >= game.seeds)).join('');
  }
  function renderVsBar() {
    const el = root.querySelector('[data-hd="vs"]'); if (!el || !game) return;
    if (game.mode === 'coop') { el.innerHTML = `<div class="hd-turn${game.turn === 'char' ? ' char' : ''}">${game.turn === 'user' ? '내 차례예요' : esc(nameOr()) + ' 차례…'}</div>`; return; }
    el.innerHTML = '';
    if (game.mode !== 'vs') return;
    const n = game.n, a = root.querySelector('[data-hd="mecnt"]'), b = root.querySelector('[data-hd="chcnt"]');
    if (a) a.textContent = `${userCount()}/${n}`;
    if (b) b.textContent = `${game.vs.done}/${n}`;
  }
  function renderBoard() {
    const b = root.querySelector('[data-hd="board"]'); if (!b || !game) return;
    const { n, p, marks, colors, by } = game;
    let h = '';
    for (let i = 0; i < n * n; i++) {
      const m = marks[i], f = flash[i];
      const inner = f === 'sad' ? `<img class="hd-ham shake" src="${img('sad')}" alt="">`
        : m === 2 ? `<img class="hd-ham${f === 'happy' ? ' pop' : ''}" src="${img(f === 'happy' ? 'happy' : 'base')}" alt="">${by[i] === 'char' ? '<em>♥</em>' : ''}`
          : m === 1 ? X_SVG : '';
      h += `<div class="hd-cell" data-i="${i}" style="background:${colors[p.regions[i]]}">${inner}</div>`;
    }
    b.innerHTML = h;
  }
  function renderOver() {
    const el = root.querySelector('[data-hd="over"]'); if (!el || !game) return;
    if (!game.over) { el.innerHTML = ''; return; }
    const o = game.over, good = o === 'clear' || o === 'win';
    const title = { clear: '다 찾았어요!', win: '대결 승리!', lose: `${esc(nameOr())} 승리…`, fail: '해바라기씨를 다 잃었어요' }[o];
    el.innerHTML = `<div class="hd-over"><div class="hd-over-box"><img src="${img(good ? 'happy' : 'sad')}" alt=""><b>${title}</b>
      <small>${fmt(game.active)} · 실수 ${game.mistakes}${game.hints ? ' · 도움 ' + game.hints : ''}${good ? ` · +${game.gain}점` : ''}</small>
      <div class="hd-over-btns">${good ? '' : '<button data-act="retry">같은 판 다시</button>'}<button class="pri" data-act="restart">${good ? '다음 판' : '새 판'}</button><button data-act="home">처음으로</button></div></div></div>`;
  }
  function renderSpeech() {
    const el = root.querySelector('[data-hd="speech"]'); if (!el) return;
    if (!settings.talk) { el.innerHTML = ''; el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<div class="hd-who">${esc(speech.who || nameOr())}</div>`
      + (speech.loading ? '<div class="hd-dots"><i></i><i></i><i></i></div>'
        : `<div class="hd-say${speech.dim ? ' dim' : ''}">${speech.text ? esc(speech.text).replace(/\*([^*]+)\*/g, '<i>$1</i>') : '…'}</div>${speech.dim && speech.err ? `<small class="hd-errs" title="${esc(speech.err)}">대사 생성 실패 — 기본 대사를 보여 줬어요</small>` : ''}`);
  }
  function renderSettings() {
    const opt = (name, val, label) => `<button class="hd-opt${settings[name] == val ? ' on' : ''}" data-set="${name}" data-val="${val}">${label}</button>`;
    const imgRow = (k, label) => `<div class="hd-imgrow"><img src="${img(k)}" alt=""><span>${label}${customImg[k] ? ' (바꿈)' : ''}</span>
      <label class="hd-file">바꾸기<input type="file" accept="image/*" data-img="${k}"></label>${customImg[k] ? `<button data-resetimg="${k}">기본으로</button>` : ''}</div>`;
    root.innerHTML = `${headerHTML().replace('data-act="noop"', 'data-act="back"').replace('style="visibility:hidden"', '')}
      <div class="hd-card"><div class="hd-lab">캐릭터 대사</div><div class="hd-opts">${opt('talk', true, '켜기')}${opt('talk', false, '끄기')}</div>
        <div class="hd-lab">대사 빈도</div><div class="hd-opts">${Object.entries(FREQ).map(([k, f]) => opt('freq', k, f.ko)).join('')}</div>
        <div class="hd-lab">대사 모델</div><select class="hd-sel" data-hd="conn"><option value="">채팅과 같은 모델 (기본)</option></select>
        <small class="hd-hint">시작·힌트·끝날 때는 꼭 말하고, 그 사이엔 빈도에 맞춰 가끔 말해요. 싼 모델 연결을 골라 두면 토큰을 아낄 수 있어요.</small></div>
      <div class="hd-card"><div class="hd-lab">놓은 햄스터 주변 자동 ✕</div><div class="hd-opts">${opt('autoX', true, '켜기')}${opt('autoX', false, '끄기')}</div>
        <small class="hd-hint">캐릭터가 놓은 햄스터 주변은 항상 자동으로 ✕가 쳐져요.</small></div>
      <div class="hd-card"><div class="hd-lab">햄스터 그림</div>${imgRow('base', '기본')}${imgRow('happy', '정답')}${imgRow('sad', '오답')}</div>
      <div class="hd-card"><div class="hd-lab">채팅에 게임 기록 반영</div><div class="hd-opts">
        <button class="hd-opt${stats?.inject !== false ? ' on' : ''}" data-inject="1">켜기</button><button class="hd-opt${stats?.inject === false ? ' on' : ''}" data-inject="0">끄기</button></div>
        <small class="hd-hint">켜 두면 12시간 안에 한 판의 결과를 캐릭터가 대화 중에 기억할 수 있어요. 이 대화방에만 적용돼요.</small>
        <button class="hd-danger" data-act="resetstats">이 대화방 기록 초기화</button></div>`;
    loadConnections();
  }
  async function loadConnections() {
    const sel = root.querySelector('[data-hd="conn"]'); if (!sel) return;
    try {
      const r = await call('connections', {}, 15000); if (!r.ok) return;
      for (const c of r.connections || []) { const o = doc.createElement('option'); o.value = c.id; o.textContent = (c.name || c.model || c.id) + (c.model && c.name && !c.name.includes(c.model) ? ' — ' + c.model : ''); sel.append(o); }
      sel.value = (r.connections || []).some((c) => c.id === settings.connectionId) ? settings.connectionId : '';
    } catch (e) { /* default */ }
  }

  function resizeImage(file) {
    return new Promise((res, rej) => {
      const fr = new win.FileReader();
      fr.onload = () => {
        const im = new win.Image();
        im.onload = () => {
          const s = 160, c = doc.createElement('canvas'); c.width = c.height = s;
          const k = Math.min(s / im.width, s / im.height), w = im.width * k, h = im.height * k;
          c.getContext('2d').drawImage(im, (s - w) / 2, (s - h) / 2, w, h);
          res(c.toDataURL('image/png'));
        };
        im.onerror = () => rej(new Error('이미지를 읽을 수 없어요'));
        im.src = fr.result;
      };
      fr.onerror = () => rej(new Error('파일을 읽을 수 없어요'));
      fr.readAsDataURL(file);
    });
  }

  // ── 입력 ──
  let drag = null;
  root.addEventListener('pointerdown', (e) => {
    const cell = e.target.closest('.hd-cell[data-i]'); if (!cell || !game || game.over) return;
    const i = Number(cell.dataset.i);
    drag = { start: i, x: e.clientX, y: e.clientY, moved: false, mode: game.marks[i] === 1 ? 0 : 1, touched: new Set() };
    try { cell.releasePointerCapture?.(e.pointerId); } catch (_) { /* allow elementFromPoint */ }
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag || !game || game.over) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    if (game.mode === 'coop' && game.turn !== 'user') return;
    e.preventDefault();
    if (!drag.moved) { drag.moved = true; dragMark(drag.start); }
    const el = doc.elementFromPoint(e.clientX, e.clientY)?.closest?.('.hd-cell[data-i]');
    if (el) dragMark(Number(el.dataset.i));
  });
  function dragMark(i) {
    if (drag.touched.has(i)) return; drag.touched.add(i);
    const m = game.marks[i]; if (m === 2) return;
    if (drag.mode === 1 && m === 0) { game.history.push([i, 0]); game.marks[i] = 1; }
    else if (drag.mode === 0 && m === 1) { game.history.push([i, 1]); game.marks[i] = 0; }
    else return;
    lastActAt = Date.now();
    const el = root.querySelector(`.hd-cell[data-i="${i}"]`); if (el) el.innerHTML = game.marks[i] === 1 ? X_SVG : '';
  }
  const endDrag = () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.moved) userTap(d.start);
  };
  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', () => { drag = null; });

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) {
      let v = b.dataset.val; v = v === 'true' ? true : v === 'false' ? false : (/^\d+$/.test(v) ? Number(v) : v);
      settings[b.dataset.set] = v; saveSettings(); render(); return;
    }
    if (b.dataset.inject) { call('setInject', { value: b.dataset.inject === '1' }).then((r) => { if (r.ok) { stats = r.stats; render(); } }).catch(() => {}); return; }
    if (b.dataset.resetimg) { delete customImg[b.dataset.resetimg]; lsSet('hamdoku-imgs', customImg); render(); return; }
    const a = b.dataset.act;
    if (a === 'start') { if (!chatAvailable && !loadErr) load(); newGame(false); }
    else if (a === 'restart') newGame(false);
    else if (a === 'retry') newGame(true);
    else if (a === 'home') { stopGame(); game = null; view = 'home'; render(); }
    else if (a === 'settings') { view = view === 'settings' ? (game ? 'game' : 'home') : 'settings'; render(); }
    else if (a === 'back') { view = game ? 'game' : 'home'; render(); }
    else if (a === 'undo') undo();
    else if (a === 'clearx') clearX();
    else if (a === 'hint') hint();
    else if (a === 'resetstats') {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = '한 번 더 누르면 초기화돼요'; return; }
      call('resetStats').then((r) => { if (r.ok) { stats = r.stats; render(); } }).catch(() => {});
    }
  });
  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.matches('[data-hd="conn"]')) { settings.connectionId = t.value; saveSettings(); }
    if (t.dataset.img && t.files && t.files[0]) {
      try { customImg[t.dataset.img] = await resizeImage(t.files[0]); lsSet('hamdoku-imgs', customImg); } catch (err) { /* ignore */ }
      render();
    }
  });

  // 설정 화면에서 돌아올 때 진행 중인 판의 시간이 흐르지 않게
  const onVis = () => { if (game) game.lastTick = Date.now(); };
  doc.addEventListener('visibilitychange', onVis);

  // ── 열기: 입력창 버튼 + "!햄도쿠" 명령 ──
  const handles = [], offs = [];
  const openTab = () => { try { tab.activate && tab.activate(); } catch (e) { /* ignore */ } };
  try {
    if (typeof ctx.ui?.registerInputBarAction === 'function') {
      const action = ctx.ui.registerInputBarAction({ id: 'hamdoku-open', label: '햄도쿠', iconSvg: ICON });
      handles.push(action);
      if (typeof action.onClick === 'function') offs.push(action.onClick(openTab));
    }
  } catch (e) { /* optional */ }
  const CMDS = ['!햄도쿠', '!햄스터'];
  const draft = () => { try { const c = ctx.composer; if (c && c.getState) { const st = c.getState(); if (st && st.mounted) return st.text || ''; } } catch (e) { /* ignore */ } const ta = doc.activeElement && doc.activeElement.tagName === 'TEXTAREA' ? doc.activeElement : doc.querySelector('textarea'); return ta ? ta.value : ''; };
  const clearDraft = () => { try { const c = ctx.composer; if (c && c.getState && c.getState().mounted) { c.setText(''); return; } } catch (e) { /* ignore */ } const ta = doc.querySelector('textarea'); if (ta) { const set = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set; set.call(ta, ''); ta.dispatchEvent(new win.Event('input', { bubbles: true })); } };
  const isCmd = () => CMDS.includes(draft().trim());
  const fire = (e) => { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); clearDraft(); openTab(); };
  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target && e.target.tagName === 'TEXTAREA' && isCmd()) fire(e); };
  const onClick = (e) => { const b = e.target && e.target.closest && e.target.closest('button,[role="button"]'); if (!b || root.contains(b) || !isCmd()) return; const ta = doc.querySelector('textarea'); if (!ta) return; let box = ta.parentElement; for (let k = 0; k < 5 && box && !box.contains(b); k++) box = box.parentElement; if (box && box.contains(b)) fire(e); };
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('click', onClick, true);

  render(); load();

  return () => {
    stopGame();
    doc.removeEventListener('keydown', onKey, true); doc.removeEventListener('click', onClick, true); doc.removeEventListener('visibilitychange', onVis);
    for (const o of offs) { try { o?.(); } catch (e) { /* ignore */ } }
    for (const h of handles) { try { h?.destroy?.(); } catch (e) { /* ignore */ } }
    evOffs.forEach((u) => { try { u(); } catch (e) { /* ignore */ } });
    try { offMsg?.(); } catch (e) { /* ignore */ }
    for (const p of pending.values()) clearTimeout(p.t); pending.clear();
    try { removeStyle?.(); } catch (e) { /* ignore */ }
    try { tab.destroy(); } catch (e) { /* ignore */ }
    root.remove();
  };
}

const CSS = `
.hd{--hd-bg:#fdf0db;--hd-ink:#5a4636;--hd-soft:#fffaf1;--hd-teal:#45bfae;color:var(--hd-ink);background:var(--hd-bg);min-height:100%;padding:12px 12px 28px;box-sizing:border-box;
  font:14px/1.5 -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR",system-ui,sans-serif;max-width:560px;margin:auto;user-select:none;-webkit-user-select:none}
.hd *{box-sizing:border-box}.hd button,.hd select{font:inherit;color:inherit}
.hd-top{display:flex;align-items:center;gap:8px;margin-bottom:10px}
.hd-round{width:42px;height:42px;flex:none;border-radius:50%;border:0;background:var(--hd-soft);box-shadow:0 3px 0 #0001,0 2px 8px #0001;font-size:22px;font-weight:800;color:#8a6a4c;cursor:pointer}
.hd-stat{flex:1;text-align:center;line-height:1.1}.hd-stat small{display:block;font-size:12px;font-weight:700;color:#8a6a4c}.hd-stat b{font-size:24px;font-weight:900}.hd-stat b.sm{font-size:17px}
.hd-pills{display:flex;gap:8px;justify-content:center;margin-bottom:10px}
.hd-pill{display:flex;align-items:center;gap:7px;background:var(--hd-soft);border-radius:999px;padding:5px 14px;box-shadow:0 2px 6px #0001;font-weight:900;font-size:17px}
.hd-pill img{width:34px;height:34px}.hd-pill b{color:#5aa63c}.hd-pill.time{font-size:14px;font-weight:700}
.hd-seed{width:17px;height:25px}.hd-seed.lost{animation:hdlost .5s}
@keyframes hdlost{0%{transform:scale(1.5) rotate(-15deg)}100%{transform:none}}
.hd-rules{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;background:var(--hd-soft);border-radius:14px;padding:7px;margin-bottom:10px}
.hd-rules>div{display:flex;align-items:center;gap:6px;background:#f6ecdc;border-radius:10px;padding:6px;font-size:11.5px;font-weight:700;line-height:1.25}
.hd-mini{display:grid;grid-template-columns:repeat(3,9px);gap:1.5px;flex:none}
.hd-mini i{width:9px;height:9px;border-radius:2px;background:#d9cbb6}.hd-mini i.x{background:#b5806a}.hd-mini i.h{background:#f2a65a;border-radius:50%}
.hd-duel{position:relative;display:grid;grid-template-columns:62fr 38fr;gap:8px;align-items:start}
@media (min-width:520px){.hd-duel{grid-template-columns:1fr 1fr}}
.hd-side-lab{display:flex;justify-content:space-between;align-items:baseline;font-weight:900;font-size:13px;padding:0 4px 4px}
.hd-side-lab span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hd-side.me b{color:#5aa63c}.hd-side.char b{color:#d05fbf}
.hd-board-wrap.mini{padding:5px;border-radius:12px;pointer-events:none}.hd-board-wrap.mini .hd-board{gap:2px}.hd-board-wrap.mini .hd-cell{border-radius:4px;box-shadow:inset 0 -2px 0 #0000001a}
.hd-duel .hd-board-wrap:not(.mini){padding:6px}.hd-duel .hd-board{gap:clamp(2px,.7vw,5px)}
.hd-board-wrap{position:relative;background:var(--hd-soft);border-radius:18px;padding:8px;box-shadow:0 4px 14px #0001}
.hd-board{display:grid;grid-template-columns:repeat(var(--n),1fr);gap:clamp(3px,1vw,6px);touch-action:none}
.hd-cell{aspect-ratio:1;border-radius:clamp(5px,1.6vw,11px);display:grid;place-items:center;position:relative;cursor:pointer;overflow:hidden;box-shadow:inset 0 -3px 0 #0000001a}
.hd-cell:active{filter:brightness(1.07)}
.hd-x{width:58%;height:58%}
.hd-ham{width:94%;height:94%;object-fit:contain;pointer-events:none}
.hd-ham.pop{animation:hdpop .45s ease}.hd-ham.shake{animation:hdshake .5s}
.hd-cell em{position:absolute;right:3px;top:1px;font-style:normal;font-size:10px;color:#fff;text-shadow:0 0 2px #0006}
@keyframes hdpop{0%{transform:scale(.3)}70%{transform:scale(1.15)}100%{transform:scale(1)}}
@keyframes hdshake{0%,100%{transform:none}20%{transform:translateX(-12%)}40%{transform:translateX(10%)}60%{transform:translateX(-7%)}80%{transform:translateX(4%)}}
.hd-tools{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px;margin:10px 0}
.hd-tools button{border:0;border-radius:12px;background:var(--hd-soft);padding:9px 4px;font-weight:800;font-size:13px;box-shadow:0 2px 0 #0001;cursor:pointer}
.hd-speech{position:relative;background:#fff;border-radius:16px;padding:10px 14px 12px;box-shadow:0 3px 10px #0001;border:2px solid var(--hd-teal);min-height:64px}
.hd-who{font-size:12px;font-weight:900;color:var(--hd-teal);margin-bottom:2px}
.hd-say{font-size:14.5px;white-space:pre-wrap;user-select:text;-webkit-user-select:text}.hd-say i{color:#8a7a6c}.hd-say.dim{color:#8a7a6c}
.hd-errs{display:block;margin-top:4px;font-size:11px;color:#c06a5a}
.hd-dots{display:flex;gap:5px;padding:8px 0}.hd-dots i{width:7px;height:7px;border-radius:50%;background:var(--hd-teal);animation:hdb 1s infinite}
.hd-dots i:nth-child(2){animation-delay:.15s}.hd-dots i:nth-child(3){animation-delay:.3s}
@keyframes hdb{0%,80%,100%{opacity:.25}40%{opacity:1}}
.hd-tip,.hd-hint{display:block;font-size:11.5px;color:#9a8574;margin:8px 2px 0;line-height:1.45}
.hd-turn{text-align:center;font-weight:900;color:#fff;background:var(--hd-teal);border-radius:999px;padding:4px;margin-bottom:8px;font-size:13px}
.hd-turn.char{background:#e07ad0;animation:hdb 1.2s infinite}
.hd-vs{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:800;margin-bottom:5px}
.hd-vs span{width:64px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hd-vs div{flex:1;height:10px;border-radius:9px;background:#ead9c0;overflow:hidden}
.hd-vs i{display:block;height:100%;background:#5cbf6e;transition:width .4s}.hd-vs.char i{background:#e07ad0}.hd-vs b{width:34px;text-align:right}
.hd-over{position:absolute;inset:0;display:grid;place-items:center;background:#fdf0dbcc;border-radius:18px;animation:hdfade .3s}
@keyframes hdfade{from{opacity:0}}
.hd-over-box{background:#fff;border-radius:18px;padding:16px 18px;text-align:center;box-shadow:0 8px 24px #0002;max-width:88%}
.hd-over-box img{width:88px;height:88px}.hd-over-box b{display:block;font-size:20px;font-weight:900}.hd-over-box small{display:block;color:#8a6a4c;margin:2px 0 10px}
.hd-over-btns{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
.hd-over-btns button{border:0;border-radius:11px;padding:8px 12px;font-weight:800;background:#f3e6d2;cursor:pointer}.hd .hd-over-btns button.pri{background:var(--hd-teal);color:#fff}
.hd-title{display:flex;align-items:center;gap:10px;margin:2px 0 10px}.hd-title img{width:64px;height:64px}
.hd-title b{display:block;font-size:24px;font-weight:900}.hd-title small{color:#8a6a4c}
.hd-card{background:var(--hd-soft);border-radius:16px;padding:10px 12px 12px;margin-bottom:10px;box-shadow:0 2px 8px #0001}
.hd-lab{font-size:12px;font-weight:900;color:#8a6a4c;margin:6px 0 6px}
.hd-opts{display:flex;gap:6px;flex-wrap:wrap}.hd-opts.col{flex-direction:column}
.hd-opt{flex:1;min-width:56px;border:2px solid #ead9c0;background:#fff;border-radius:12px;padding:8px 10px;font-weight:800;cursor:pointer;text-align:center}
.hd-opts.col .hd-opt{text-align:left}.hd-opt small{display:block;font-weight:600;font-size:11.5px;color:#9a8574}
.hd-opt.on{border-color:var(--hd-teal);background:#e6f6f3}
.hd .hd-start{width:100%;border:0;border-radius:16px;background:var(--hd-teal);color:#fff;font-size:18px;font-weight:900;padding:13px;margin-bottom:10px;box-shadow:0 4px 0 #2f9384;cursor:pointer}
.hd-rec{font-size:13px}.hd-rec small{color:#9a8574}
.hd-err{color:#c06a5a;font-size:12.5px}
.hd-sel{width:100%;padding:8px;border-radius:10px;border:2px solid #ead9c0;background:#fff}
.hd-imgrow{display:flex;align-items:center;gap:8px;margin:6px 0}.hd-imgrow img{width:44px;height:44px}.hd-imgrow span{flex:1;font-weight:700}
.hd-imgrow button,.hd-file{border:0;border-radius:10px;background:#f3e6d2;padding:6px 10px;font-weight:800;font-size:12.5px;cursor:pointer}
.hd-file input{display:none}
.hd-danger{margin-top:10px;border:0;border-radius:10px;background:#f7dcd6;color:#b0503f;padding:7px 12px;font-weight:800;cursor:pointer}
`;
