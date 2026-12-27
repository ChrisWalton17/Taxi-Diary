import { adminDb, sendVkMessage } from '../../lib/vk.js';
import { ACHIEVEMENTS, calculateAchievementStats, calculateAchievementUnlockDates } from '../../lib/achievements.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const authorization = String(req.headers.authorization || '');
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Требуется авторизация' });
    const db = adminDb();
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Сессия недействительна' });
    const timeZone = String(req.body?.timeZone || 'UTC');
    const silent = Boolean(req.body?.silent);
    const { data: shifts, error: shiftsError } = await db.from('shifts')
      .select('started_at,ended_at,status,start_odometer,end_odometer,card,cash,yandex_bonus,tips,yandex_fee,park_fee,self_employed_tax,expenses(*)')
      .eq('user_id', authData.user.id).eq('status', 'done').order('ended_at', { ascending: true });
    if (shiftsError) throw shiftsError;
    const netRows = (shifts || []).map((s: any) => ({
      ...s,
      net_income: Number(s.card || 0) + Number(s.cash || 0) + Number(s.yandex_bonus || 0) + Number(s.tips || 0)
        - Number(s.yandex_fee || 0) - Number(s.park_fee || 0) - Number(s.self_employed_tax || 0)
        - (s.expenses || []).reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0)
    }));
    const stats = calculateAchievementStats(netRows, timeZone);
    const unlockDates = calculateAchievementUnlockDates(netRows, timeZone);
    const earned = ACHIEVEMENTS.filter(item => stats[item.metric] >= item.target && Boolean(unlockDates[item.id]));
    const { data: existing, error: existingError } = await db.from('user_achievements')
      .select('achievement_id').eq('user_id', authData.user.id);
    if (existingError) throw existingError;
    const existingIds = new Set((existing || []).map((item: any) => item.achievement_id));
    const earnedIds = new Set(earned.map(item => item.id));
    const newlyEarned = earned.filter(item => !existingIds.has(item.id));
    const staleIds = [...existingIds].filter(id => !earnedIds.has(id));
    if (staleIds.length) {
      const { error: deleteError } = await db.from('user_achievements')
        .delete().eq('user_id', authData.user.id).in('achievement_id', staleIds);
      if (deleteError) throw deleteError;
    }
    if (earned.length) {
      const { error: saveError } = await db.from('user_achievements').upsert(
        earned.map(item => ({ user_id: authData.user.id, achievement_id: item.id, unlocked_at: unlockDates[item.id] })),
        { onConflict: 'user_id,achievement_id' }
      );
      if (saveError) throw saveError;
    }
    const { data: profile, error: profileError } = await db.from('profiles')
      .select('vk_user_id,vk_achievement_notifications').eq('id', authData.user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!silent && newlyEarned.length && profile?.vk_user_id && profile.vk_achievement_notifications) {
      for (const item of newlyEarned) {
        await sendVkMessage(profile.vk_user_id, [
          '🏆 НОВОЕ ДОСТИЖЕНИЕ!',
          '',
          item.icon + ' ' + item.title,
          item.description,
          '',
          '📅 Получено: ' + new Date(unlockDates[item.id]).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone }),
          '',
          'Так держать! Продолжай в том же духе 🚕'
        ].join('\n'));
      }
    }
    return res.status(200).json({ unlocked: newlyEarned.map(item => item.id), dates: unlockDates, notified: Boolean(profile?.vk_user_id && profile?.vk_achievement_notifications) });
  } catch (error: any) {
    console.error('VK achievement notification error:', error);
    return res.status(500).json({ error: error.message || 'Не удалось проверить достижения' });
  }
}
