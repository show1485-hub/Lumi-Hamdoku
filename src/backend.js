// 햄도쿠 (Hamdoku) — backend
// 대화방별 기록 저장(chat 변수), 캐릭터 대사 조용히 생성, 최근 게임 결과를 생성 직전에 맥락으로 주입.
const KIND = 'hamdoku';
const STATE_KEY = 'hamdoku_stats';

const freshStats = () => ({
  version: 1, level: 1, score: 0, played: 0, clears: 0, fails: 0,
  coop: { clears: 0 }, vs: { win: 0, lose: 0 }, watch: { clears: 0 },
  best: {}, last: null, inject: true,
});
function normalize(v) {
  const d = freshStats();
  if (!v || typeof v !== 'object') return d;
  return { ...d, ...v, coop: { ...d.coop, ...(v.coop || {}) }, vs: { ...d.vs, ...(v.vs || {}) }, watch: { ...d.watch, ...(v.watch || {}) }, best: { ...(v.best || {}) } };
}
const clip = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const MODE_KO = { coop: '협동', vs: '대결', watch: '구경' };
const DIFF_KO = { easy: '쉬움', normal: '보통', hard: '어려움' };
const fmtTime = (sec) => { sec = Math.max(0, Math.round(sec || 0)); return `${Math.floor(sec / 60)}분 ${sec % 60}초`; };

// ── 활성 채팅·유저 추적 ──
let lastChatId = null, lastUserId = null;
for (const ev of ['CHAT_SWITCHED', 'CHAT_CHANGED', 'MESSAGE_SENT', 'USER_MESSAGE_RENDERED', 'CHARACTER_MESSAGE_RENDERED', 'GENERATION_ENDED']) {
  try { spindle.on(ev, (p, uid) => { if (p && typeof p.chatId === 'string' && p.chatId) lastChatId = p.chatId; if (uid) lastUserId = uid; }); } catch (e) { /* optional */ }
}
async function resolveChatId(payload, uid) {
  if (payload && typeof payload.chatId === 'string' && payload.chatId) return (lastChatId = payload.chatId);
  if (lastChatId) return lastChatId;
  try { const c = await spindle.chats.getActive(uid); if (c && c.id) return (lastChatId = c.id); } catch (e) { /* ignore */ }
  try { const c = await spindle.chats.getActive(); if (c && c.id) return (lastChatId = c.id); } catch (e) { /* ignore */ }
  return null;
}
async function loadStats(chatId) {
  let raw = null;
  try { raw = await spindle.variables.chat.get(chatId, STATE_KEY); } catch (e) { raw = null; }
  try { return raw ? normalize(JSON.parse(raw)) : freshStats(); } catch (e) { return freshStats(); }
}
async function saveStats(chatId, s) { await spindle.variables.chat.set(chatId, STATE_KEY, JSON.stringify(s)); }

async function getCharacter(chatId, uid) {
  if (!chatId) return null;
  try {
    const chat = await spindle.chats.get(chatId, uid);
    if (!chat || !chat.character_id) return null;
    return await spindle.characters.get(chat.character_id, uid);
  } catch (e) { return null; }
}

function resultLine(last, name) {
  const who = name || '캐릭터';
  const base = `${last.size}×${last.size} ${DIFF_KO[last.difficulty] || ''}, ${MODE_KO[last.mode] || ''} 모드`;
  let res;
  if (last.mode === 'vs') res = last.outcome === 'win' ? `유저가 ${who}을(를) 이겼다` : last.outcome === 'lose' ? `${who}이(가) 유저를 이겼다` : '도중에 끝났다';
  else if (last.mode === 'coop') res = last.outcome === 'clear' ? `${who}와(과) 유저가 함께 다 풀었다` : '함께 풀다가 실패했다';
  else res = last.outcome === 'clear' ? `유저가 다 풀었고 ${who}은(는) 옆에서 구경했다` : `유저가 풀다가 실패했고 ${who}은(는) 옆에서 구경했다`;
  return `${base}: ${res} (${fmtTime(last.sec)}, 실수 ${last.mistakes || 0}번)`;
}
function summary(s, name) {
  const who = name || '캐릭터';
  const lines = [];
  if (s.last) lines.push('최근 판: ' + resultLine(s.last, who));
  lines.push(`통산: ${s.played}판, 대결 ${s.vs.win}승 ${s.vs.lose}패, 협동 완료 ${s.coop.clears}번, 레벨 ${s.level}`);
  return lines.join('\n');
}

// ── 서사 반영: 최근 12시간 안에 한 게임이 있으면 짧게 주입 ──
try {
  spindle.registerInterceptor(async (messages, context) => {
    try {
      const chatId = context && context.chatId;
      if (!chatId) return messages;
      const s = await loadStats(chatId);
      if (s.inject === false || !s.last || Date.now() - (s.last.at || 0) > 12 * 3600 * 1000) return messages;
      const name = s.last.charName || '캐릭터';
      const content = '[햄도쿠 — 이 대화방에서 함께 한 미니게임]\n'
        + `${name}와(과) 유저는 "햄도쿠"(햄스터를 색깔 구역·가로줄·세로줄마다 한 마리씩, 서로 붙지 않게 놓는 퍼즐)를 함께 했다.\n`
        + summary(s, name) + '\n'
        + '대화 흐름에 맞을 때만 자연스럽게 떠올리거나 언급해도 된다. 억지로 꺼내지 말고, 기록에 없는 판을 지어내지 말며, 유저의 행동·대사·감정은 대신 정하지 않는다.';
      return { messages: [{ role: 'system', content }, ...messages], breakdown: [{ messageIndex: 0, name: '햄도쿠 — 최근 게임 기록' }] };
    } catch (e) { return messages; }
  }, 61);
} catch (e) { try { spindle.log.error('[Hamdoku] interceptor 등록 실패: ' + e); } catch (_) { /* ignore */ } }

function extractText(result) {
  if (typeof result === 'string') return result;
  return result?.text ?? result?.content ?? result?.output ?? result?.reply
    ?? result?.message?.content ?? result?.choices?.[0]?.message?.content ?? result?.choices?.[0]?.text ?? null;
}
function cleanLine(t, name) {
  t = String(t || '').trim();
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (name) t = t.replace(new RegExp('^\\s*\\**' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\**\\s*[:：]\\s*'), '');
  t = t.replace(/^["“”'']+|["“”'']+$/g, '').trim();
  return clip(t, 220);
}

const SYSTEM = (name) => [
  `너는 롤플레이 캐릭터 "${name}"이다. 지금 ${name}은(는) 유저와 함께 "햄도쿠"라는 퍼즐 미니게임을 하고 있다.`,
  '햄도쿠 규칙: N×N 판에 색깔 구역이 N개 있고, 햄스터를 색깔 구역마다·가로줄마다·세로줄마다 딱 한 마리씩 놓는다. 햄스터끼리는 대각선 포함 붙으면 안 된다. 해바라기씨 3개가 목숨이고 틀리면 하나씩 잃는다.',
  `할 일: 방금 일어난 게임 상황에 대한 ${name}의 짧은 반응 한마디를 쓴다.`,
  `- 아래 [캐릭터 설정]의 말투·성격·호칭을 그대로 지킨다. 설정이 없으면 자연스럽게.`,
  '- 한국어, 1~2문장, 80자 안팎. 필요하면 짧은 행동을 *별표*로 넣어도 된다.',
  '- 유저의 대사·행동·감정은 쓰지 않는다. 해설·메타 발언·따옴표·이름표 없이 대사만 쓴다.',
].join('\n');

spindle.onFrontendMessage(async (frame, userId, frontendSessionId) => {
  if (!frame || frame.type !== KIND || typeof frame.requestId !== 'string') return;
  const send = (extra) => {
    const msg = { type: KIND, requestId: frame.requestId, ...extra };
    try { spindle.sendToFrontend(msg, userId || undefined, frontendSessionId ? { frontendSessionId } : undefined); }
    catch (e) { try { spindle.sendToFrontend(msg); } catch (_) { /* client gone */ } }
  };
  if (userId) lastUserId = userId;
  const uid = userId || lastUserId || undefined;
  try {
    if (frame.action === 'connections') {
      const list = (await spindle.connections.list(uid)) || [];
      return send({ ok: true, connections: list.map((c) => ({ id: c.id, name: c.name, model: c.model })) });
    }
    const chatId = await resolveChatId(frame, uid);
    if (frame.action === 'load') {
      if (!chatId) return send({ ok: true, chatAvailable: false });
      const [stats, ch] = await Promise.all([loadStats(chatId), getCharacter(chatId, uid)]);
      return send({ ok: true, chatAvailable: true, chatId, stats, charName: ch?.name || '' });
    }
    if (!chatId) throw new Error('먼저 캐릭터 대화방을 열어 주세요.');

    if (frame.action === 'record') {
      const r = frame.result || {};
      const s = await loadStats(chatId);
      const size = Math.max(4, Math.min(9, Number(r.size) || 6));
      const mode = MODE_KO[r.mode] ? r.mode : 'watch';
      const outcome = String(r.outcome || '');
      s.played++;
      const won = outcome === 'clear' || outcome === 'win';
      if (won) {
        s.clears++; s.level = (s.level || 1) + 1;
        s.score += Math.max(0, Math.round(Number(r.gain) || 0));
        const key = size + '-' + (r.difficulty || 'normal');
        if (mode !== 'coop' && (!s.best[key] || r.sec < s.best[key])) s.best[key] = Math.round(r.sec);
      } else s.fails++;
      if (mode === 'vs') { if (outcome === 'win') s.vs.win++; else if (outcome === 'lose') s.vs.lose++; }
      else if (mode === 'coop' && won) s.coop.clears++;
      else if (mode === 'watch' && won) s.watch.clears++;
      s.last = { size, mode, difficulty: r.difficulty || 'normal', outcome, sec: Math.round(Number(r.sec) || 0), mistakes: Number(r.mistakes) || 0, charName: clip(r.charName || '', 40), at: Date.now() };
      await saveStats(chatId, s);
      return send({ ok: true, stats: s });
    }
    if (frame.action === 'setInject') {
      const s = await loadStats(chatId); s.inject = !!frame.value; await saveStats(chatId, s);
      return send({ ok: true, stats: s });
    }
    if (frame.action === 'resetStats') {
      const s = freshStats(); await saveStats(chatId, s);
      return send({ ok: true, stats: s });
    }
    if (frame.action === 'line') {
      const gen = spindle.generate;
      if (typeof gen?.quiet !== 'function') throw new Error('generate.quiet 를 찾을 수 없어요 (generation 권한 확인).');
      const c = await getCharacter(chatId, uid);
      const name = c?.name || '캐릭터';
      const card = [];
      if (c?.description) card.push('설명:\n' + clip(c.description, 2200));
      if (c?.personality) card.push('성격:\n' + clip(c.personality, 1000));
      if (c?.scenario) card.push('상황:\n' + clip(c.scenario, 600));
      const convo = (Array.isArray(frame.context) ? frame.context : []).slice(-6)
        .map((m) => `${m.role === 'assistant' ? name : '유저'}: ${clip(m.text, 300)}`).join('\n');
      const sys = [SYSTEM(name)];
      if (card.length) sys.push('[캐릭터 설정]\n' + card.join('\n'));
      if (convo) sys.push('[게임 직전 대화 — 분위기 참고용]\n' + convo);
      const s = await loadStats(chatId);
      sys.push('[지금까지 기록]\n' + summary(s, name));
      const user = `[게임 상황]\n${clip(frame.situation, 600)}\n\n[방금 일어난 일]\n${clip(frame.event, 400)}\n\n${name}의 반응 한마디:`;
      const request = { messages: [{ role: 'system', content: sys.join('\n\n') }, { role: 'user', content: user }], parameters: { temperature: 0.9, max_tokens: 1500 }, userId: uid };
      if (typeof frame.connectionId === 'string' && frame.connectionId) request.connection_id = frame.connectionId;
      const result = await gen.quiet(request);
      const text = cleanLine(extractText(result), name);
      if (!text) throw new Error('빈 응답');
      return send({ ok: true, text, charName: name });
    }
    throw new Error('지원하지 않는 요청입니다.');
  } catch (e) {
    const m = String(e?.message || e);
    send({ ok: false, error: m.includes('PERMISSION_DENIED') ? '권한이 필요해요. 확장 설정에서 햄도쿠 권한(generation·chats·characters·interceptor)을 허용해 주세요.' : m });
  }
});

try { spindle.log.info('Hamdoku backend ready.'); } catch (e) { /* ignore */ }
