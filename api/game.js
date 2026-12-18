import { createClient } from '@supabase/supabase-js';

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const EXTRA = ['이승권', '김다영'];                       // 정답표에 없는 추가 후보
const ADMIN = process.env.ADMIN_PASSWORD || '5555';

const ok = (res, d) => res.status(200).json(d);
const fail = (res, m, c = 400) => res.status(c).json({ error: m });

export default async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 'POST만 가능합니다', 405);
  try {
    const { action, password, guess, me } = req.body || {};
    const { data: rows, error } = await db.from('manito_chain').select('*');
    if (error) throw error;
    const names = [...rows.map(r => r.giver), ...EXTRA].sort((a, b) => a.localeCompare(b, 'ko'));
    const { data: st } = await db.from('manito_settings').select('value').eq('key', 'revealed').maybeSingle();
    const revealed = st?.value === 'true';
    const { data: gs } = await db.from('manito_guesses').select('*');
    const answerOf = me => rows.find(r => r.receiver === me).giver;      // 나의 마니또 = 나에게 주는 사람
    const total = rows.length;

    if (action === 'admin') {
      if (password !== ADMIN) return fail(res, '관리자 비밀번호가 틀렸어요', 401);
      if (guess === 'reveal' || guess === 'hide') {
        await db.from('manito_settings').upsert({ key: 'revealed', value: String(guess === 'reveal') });
      }
      const { data: st2 } = await db.from('manito_settings').select('value').eq('key', 'revealed').maybeSingle();
      const list = rows.map(r => {
        const g = gs.find(x => x.player === r.giver)?.guess || null;
        return { player: r.giver, guess: g, answer: answerOf(r.giver), correct: g === answerOf(r.giver) };
      });
      return ok(res, { list, revealed: st2?.value === 'true' });
    }

    const players = rows.map(r => r.giver).sort((x, y) => x.localeCompare(y, 'ko'));
    if (action === 'players') return ok(res, { players });
    if (!players.includes(me)) return fail(res, '참가자 명단에 없는 이름이에요', 404);

    if (action === 'guess') {
      if (revealed) return fail(res, '이미 결과가 공개되어 수정할 수 없어요');
      if (guess === me || !names.includes(guess)) return fail(res, '선택할 수 없는 이름이에요');
      const { error: e } = await db.from('manito_guesses').upsert({ player: me, guess, updated_at: new Date().toISOString() });
      if (e) throw e;
    }

    const mine = action === 'guess' ? guess : gs.find(x => x.player === me)?.guess || null;
    const out = { me, names: names.filter(n => n !== me), guess: mine, revealed, done: gs.length + (action === 'guess' && !gs.find(x => x.player === me) ? 1 : 0), total };
    if (revealed) { out.answer = answerOf(me); out.correct = mine === out.answer; }
    return ok(res, out);
  } catch (e) {
    return fail(res, '서버 오류: ' + (e.message || e), 500);
  }
}
