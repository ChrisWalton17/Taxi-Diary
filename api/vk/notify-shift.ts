import { adminDb, durationLabel, rub, shiftNet, sendVkMessage } from '../../lib/vk.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const authorization = String(req.headers.authorization || '');
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Требуется авторизация' });
    const shiftId = String(req.body?.shiftId || '');
    if (!shiftId) return res.status(400).json({ error: 'Не указан shiftId' });

    const db = adminDb();
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Сессия недействительна' });

    const { data: profile, error: profileError } = await db.from('profiles')
      .select('vk_user_id,vk_notifications').eq('id', authData.user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.vk_user_id || !profile.vk_notifications) return res.status(200).json({ sent: false, reason: 'notifications_disabled' });

    const { data: shift, error: shiftError } = await db.from('shifts')
      .select('*, expenses(*)').eq('id', shiftId).eq('user_id', authData.user.id).single();
    if (shiftError || !shift) throw shiftError || new Error('Смена не найдена');

    const distance = shift.end_odometer == null ? null :
      Math.max(0, Number(shift.end_odometer) - Number(shift.start_odometer));
    const message = [
      '🏁 Смена завершена!',
      '',
      `💵 Чистый доход: ${rub(shiftNet(shift))}`,
      `📦 Заказов: ${Number(shift.orders || 0)}`,
      `⏱ На линии: ${durationLabel(shift.started_at, shift.ended_at, shift.paused_ms)}`,
      distance === null ? null : `🚗 Пробег: ${distance.toLocaleString('ru-RU')} км`,
      `💳 Карта: ${rub(shift.card)}`,
      `💶 Наличные: ${rub(shift.cash)}`,
      `🎁 Бонусы: ${rub(shift.yandex_bonus)}`,
      `💸 Чаевые: ${rub(shift.tips)}`,
      `🧾 Расходы: ${rub((shift.expenses || []).reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0))}`,
      shift.weather ? `🌦 Погода: ${shift.weather}` : null,
      shift.rating ? `⭐ Оценка: ${shift.rating}/5` : null,
      '',
      'Хорошего отдыха! 🚕'
    ].filter(Boolean).join('\n');

    await sendVkMessage(profile.vk_user_id, message);
    return res.status(200).json({ sent: true });
  } catch (error: any) {
    console.error('VK notify-shift error:', error);
    return res.status(500).json({ error: error.message || 'Не удалось отправить уведомление' });
  }
}
