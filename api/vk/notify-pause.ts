import { adminDb, sendVkMessage } from '../../lib/vk.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const authorization = String(req.headers.authorization || '');
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Требуется авторизация' });
    const event = String(req.body?.event || '');
    if (!['pause_started', 'pause_ended'].includes(event)) return res.status(400).json({ error: 'Неизвестное событие паузы' });
    const db = adminDb();
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Сессия недействительна' });
    const { data: profile, error } = await db.from('profiles')
      .select('vk_user_id,vk_pause_notifications').eq('id', authData.user.id).maybeSingle();
    if (error) throw error;
    if (!profile?.vk_user_id || !profile.vk_pause_notifications) return res.status(200).json({ sent: false });
    await sendVkMessage(profile.vk_user_id, event === 'pause_started'
      ? '⏸ Ты поставил смену на паузу. Отдохни немного!'
      : '▶️ Пауза завершена — возвращаемся к заказам. Удачной смены!');
    return res.status(200).json({ sent: true });
  } catch (error: any) {
    console.error('VK pause notification error:', error);
    return res.status(500).json({ error: error.message || 'Не удалось отправить уведомление' });
  }
}
