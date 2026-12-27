import { adminDb, durationLabel, hashCode, mainKeyboard, renderEarningsCalendar, rub, shiftNet, sendVkMessage, sendVkPhoto } from '../../lib/vk.js';

const HELP = [
  '🤖 Дневник таксиста — команды бота',
  '',
  '🚕 Моя смена — активная смена и её показатели',
  '💰 Сегодня — доход за сегодня',
  '📅 Неделя — доход с понедельника',
  '📊 Аналитика — календарь заработка за месяц',
  '🎯 Цель — прогресс дневной, недельной и месячной целей',
  '🧾 Последняя смена — подробности последней смены',
  '❓ Помощь — список команд',
  '',
  'Для привязки аккаунта откройте приложение → Профиль → Настройки привязки VK.'
].join('\n');

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');
  const event = req.body || {};
  if (!process.env.VK_CALLBACK_SECRET || !process.env.VK_CONFIRMATION_CODE || !process.env.VK_GROUP_TOKEN) return res.status(500).send('VK is not configured');
  if (String(event.group_id) !== String(process.env.VK_GROUP_ID || '244191942')) {
    return res.status(403).send('forbidden');
  }
  if (String(event.secret || '') !== String(process.env.VK_CALLBACK_SECRET || '')) {
    return res.status(403).send('forbidden');
  }
  if (event.type === 'confirmation') {
    return res.status(200).send(process.env.VK_CONFIRMATION_CODE || '');
  }
  if (event.type !== 'message_new') return res.status(200).send('ok');

  try {
    const message = event.object?.message || event.object || {};
    const senderId = message.from_id || message.sender_id;
    const peerId = message.peer_id || senderId;
    const text = String(message.text || '').trim();
    if (!senderId || !peerId) return res.status(200).send('ok');

    const db = adminDb();
    const normalizedCommand = text.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^\//, '');
    if (normalizedCommand === 'тех включить' || normalizedCommand === 'тех выключить') {
      if (String(senderId) !== '208376817') {
        await sendVkMessage(peerId, '⛔ Эта команда доступна только разработчику.');
        return res.status(200).send('ok');
      }
      const enabled = normalizedCommand === 'тех включить';
      const { error: maintenanceError } = await db.from('app_settings').upsert({
        id: 'global',
        maintenance_mode: enabled,
        updated_at: new Date().toISOString(),
        updated_by: String(senderId)
      }, { onConflict: 'id' });
      if (maintenanceError) throw maintenanceError;
      await sendVkMessage(peerId, enabled
        ? '🛠 Технические работы включены. Приложение временно закрыто для пользователей.'
        : '✅ Технические работы завершены. Приложение снова доступно пользователям.');
      return res.status(200).send('ok');
    }

    const linkMatch = text.match(/^\/?(?:привязать|link)\s+(TAXI-[A-F0-9]{12})$/i);
    if (linkMatch) {
      const code = linkMatch[1].toUpperCase();
      const { data: link, error } = await db.from('vk_link_codes').select('id,user_id,expires_at,used_at')
        .eq('code_hash', hashCode(code)).maybeSingle();
      if (error) throw error;
      if (!link || link.used_at || new Date(link.expires_at).getTime() < Date.now()) {
        await sendVkMessage(peerId, '⚠️ Код недействителен или уже истёк. Создайте новый код в приложении.');
      } else {
        const usedAt = new Date().toISOString();
        const { data: claimed, error: claimError } = await db.from('vk_link_codes')
          .update({ used_at: usedAt }).eq('id', link.id).is('used_at', null).select('id').maybeSingle();
        if (claimError) throw claimError;
        if (!claimed) {
          await sendVkMessage(peerId, '⚠️ Этот код уже использован. Создайте новый код в приложении.');
        } else {
          const { error: profileError } = await db.from('profiles').update({
            vk_user_id: String(senderId), vk_linked_at: usedAt
          }).eq('id', link.user_id);
          if (profileError) throw profileError;
          await sendVkMessage(peerId, '✅ Аккаунт успешно привязан! Уведомления о завершении смены можно включить в приложении.', mainKeyboard);
        }
      }
      return res.status(200).send('ok');
    }

    const { data: profile, error: profileError } = await db.from('profiles')
      .select('id,time_zone').eq('vk_user_id', String(senderId)).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) {
      await sendVkMessage(peerId, 'Привет! 👋 Чтобы связать бота с дневником, открой приложение → Профиль → Настройки привязки VK и отправь сюда команду /привязать с кодом.', mainKeyboard);
      return res.status(200).send('ok');
    }

    let payloadCommand = '';
    try { const payload = typeof message.payload === 'string' ? JSON.parse(message.payload) : message.payload; payloadCommand = payload?.command || ''; } catch { payloadCommand = ''; }
    const command = payloadCommand || text.toLowerCase().replace(/^\/+/, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
    const shiftsQuery = () => db.from('shifts').select('*, expenses(*)').eq('user_id', profile.id).order('started_at', { ascending: false });
    let reply = HELP;

    if (['сегодня', 'today'].includes(command)) {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      const { data, error } = await shiftsQuery().gte('started_at', start.toISOString());
      if (error) throw error;
      const rows = data || [];
      reply = [
        '💰 Результат за сегодня',
        `🚕 Смен: ${rows.length}`,
        `📦 Заказов: ${rows.reduce((n: number, s: any) => n + Number(s.orders || 0), 0)}`,
        `💵 Чистыми: ${rub(rows.reduce((n: number, s: any) => n + shiftNet(s), 0))}`
      ].join('\n');
    } else if (['неделя', 'week'].includes(command)) {
      const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      const { data, error } = await shiftsQuery().gte('started_at', start.toISOString());
      if (error) throw error;
      const rows = data || [];
      reply = [
        '📅 Результат за неделю',
        `🚕 Смен: ${rows.length}`,
        `📦 Заказов: ${rows.reduce((n: number, s: any) => n + Number(s.orders || 0), 0)}`,
        `💵 Чистыми: ${rub(rows.reduce((n: number, s: any) => n + shiftNet(s), 0))}`
      ].join('\n');
    } else if (['аналитика', 'analytics'].includes(command)) {
      const now = new Date();
      const timeZone = String(profile.time_zone || 'UTC');
      const { data, error } = await shiftsQuery();
      if (error) throw error;
      const rows = data || [];
      const image = renderEarningsCalendar(rows, now, timeZone);
      const monthParts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(now);
      const currentYear = monthParts.find(p => p.type === 'year')?.value;
      const currentMonth = monthParts.find(p => p.type === 'month')?.value;
      const total = rows.reduce((sum: number, shift: any) => {
        const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(new Date(shift.started_at));
        return parts.find(p => p.type === 'year')?.value === currentYear && parts.find(p => p.type === 'month')?.value === currentMonth
          ? sum + shiftNet(shift) : sum;
      }, 0);
      await sendVkPhoto(peerId, image, `📊 Твой календарь заработка за ${now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric', timeZone })}.\\n💰 Итого: ${rub(total)}\\n\\nВ ячейках указаны дата и чистый доход за день.`, mainKeyboard);
      return res.status(200).send('ok');
    } else if (['цель', 'цели', 'goals', 'goal'].includes(command)) {
      const now = new Date();
      const dayStart = new Date(now); dayStart.setHours(0, 0, 0, 0);
      const weekStart = new Date(dayStart); weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const [{ data: settings, error: settingsError }, { data: allShifts, error: goalsError }] = await Promise.all([
        db.from('profiles').select('daily_goal,weekly_goal,monthly_goal').eq('id', profile.id).maybeSingle(),
        shiftsQuery()
      ]);
      if (settingsError) throw settingsError;
      if (goalsError) throw goalsError;
      const rows = allShifts || [];
      const sumFrom = (start: Date) => rows.filter((s: any) => new Date(s.started_at) >= start).reduce((sum: number, s: any) => sum + shiftNet(s), 0);
      const goals = [
        { label: 'День', value: sumFrom(dayStart), target: Number(settings?.daily_goal || 2000) },
        { label: 'Неделя', value: sumFrom(weekStart), target: Number(settings?.weekly_goal || 10000) },
        { label: 'Месяц', value: sumFrom(monthStart), target: Number(settings?.monthly_goal || 40000) }
      ];
      reply = ['🎯 ТВОИ ЦЕЛИ', '', ...goals.flatMap(g => {
        const percent = Math.max(0, Math.round(g.value / Math.max(g.target, 1) * 100));
        const filled = Math.min(10, Math.floor(percent / 10));
        const bar = '🟩'.repeat(filled) + '⬜'.repeat(10 - filled);
        const remaining = Math.max(0, g.target - g.value);
        return [` ${g.label}: ${rub(g.value)} / ${rub(g.target)}`, bar + ` ${percent}%`, remaining > 0 ? `Осталось: ${rub(remaining)}` : 'Цель выполнена! 🎉', ''];
      }), 'Продолжай в том же духе! 🚕'].join('\n');
    } else if (['последняя', 'last', 'последняя смена'].includes(command)) {
      const { data, error } = await shiftsQuery().limit(1);
      if (error) throw error;
      const s = data?.[0];
      reply = s ? [
        '🧾 Последняя смена',
        `📆 ${new Date(s.started_at).toLocaleDateString('ru-RU')}`,
        `💵 Чистыми: ${rub(shiftNet(s))}`,
        `📦 Заказов: ${Number(s.orders || 0)}`,
        `⏱ На линии: ${durationLabel(s.started_at, s.ended_at, s.paused_ms)}`,
        s.weather ? `🌦 Погода: ${s.weather}` : null,
        s.rating ? `⭐ Оценка: ${s.rating}/5` : null
      ].filter(Boolean).join('\n') : 'Пока нет сохранённых смен.';
    } else if (['статус', 'смена', 'status', 'моя смена'].includes(command)) {
      const { data, error } = await shiftsQuery().in('status', ['active', 'paused']).limit(1);
      if (error) throw error;
      const s = data?.[0];
      reply = s ? [
        s.status === 'paused' ? '⏸ Смена на паузе' : '🚕 Смена идёт',
        `🕒 Начало: ${new Date(s.started_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`,
        `📦 Заказов: ${Number(s.orders || 0)}`,
        `🚗 Пробег: ${Math.max(0, Number(s.end_odometer || s.start_odometer) - Number(s.start_odometer))} км`
      ].join('\n') : 'Сейчас активной смены нет.';
    } else if (['помощь', 'help', 'начать', 'start'].includes(command)) {
      reply = HELP;
    } else {
      reply = 'Не понял команду. Напиши /помощь, чтобы увидеть список команд.';
    }

    await sendVkMessage(peerId, reply, mainKeyboard);
  } catch (error: any) {
    console.error('VK callback error:', error);
  }
  return res.status(200).send('ok');
}
