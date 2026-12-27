import { createClient } from '@supabase/supabase-js';
import { createHash, randomInt } from 'node:crypto';
import { createCanvas } from '@napi-rs/canvas';

export function adminDb() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase server environment is not configured');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const hashCode = (code: string) => createHash('sha256').update(code.trim().toUpperCase()).digest('hex');

export async function sendVkMessage(peerId: string | number, message: string, keyboard?: unknown) {
  const token = process.env.VK_GROUP_TOKEN;
  if (!token) throw new Error('VK_GROUP_TOKEN is not configured');
  const params = new URLSearchParams({
    access_token: token,
    v: '5.199',
    peer_id: String(peerId),
    random_id: String(randomInt(1, 2147483647)),
    message
  });
  if (keyboard) params.set('keyboard', JSON.stringify(keyboard));
  const response = await fetch('https://api.vk.com/method/messages.send', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: params
  });
  const result = await response.json() as any;
  if (!response.ok || result.error) {
    throw new Error(result.error?.error_msg || 'VK message send failed');
  }
  return result.response;
}

export const mainKeyboard = {
  one_time: false,
  buttons: [
    [{ action: { type: 'text', label: '🚕 Моя смена', payload: { command: 'status' } }, color: 'primary' }],
    [
      { action: { type: 'text', label: '💰 Сегодня', payload: { command: 'today' } }, color: 'secondary' },
      { action: { type: 'text', label: '📅 Неделя', payload: { command: 'week' } }, color: 'secondary' }
    ],
    [
      { action: { type: 'text', label: '📊 Аналитика', payload: { command: 'analytics' } }, color: 'positive' },
      { action: { type: 'text', label: '🎯 Цели', payload: { command: 'goals' } }, color: 'positive' }
    ],
    [
      { action: { type: 'text', label: '🧾 Последняя смена', payload: { command: 'last' } }, color: 'secondary' },
      { action: { type: 'text', label: '❓ Помощь', payload: { command: 'help' } }, color: 'secondary' }
    ]
  ]
};

export const rub = (value: unknown) =>
  new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(Number(value) || 0) + ' ₽';

export function shiftNet(shift: any) {
  const income = Number(shift.card || 0) + Number(shift.cash || 0) +
    Number(shift.yandex_bonus || 0) + Number(shift.tips || 0);
  const fees = Number(shift.yandex_fee || 0) + Number(shift.park_fee || 0) +
    Number(shift.self_employed_tax || 0);
  const expenses = (shift.expenses || []).reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0);
  return income - fees - expenses;
}

export function durationLabel(startedAt: string, endedAt?: string | null, pausedMs = 0) {
  const start = new Date(startedAt).getTime();
  const end = endedAt ? new Date(endedAt).getTime() : Date.now();
  const seconds = Math.max(0, Math.floor((end - start - Math.max(0, Number(pausedMs) || 0)) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} ч ${minutes} мин` : `${minutes} мин`;
}


export async function sendVkPhoto(peerId: string | number, png: Buffer, caption: string, keyboard?: unknown) {
  const token = process.env.VK_GROUP_TOKEN;
  if (!token) throw new Error('VK_GROUP_TOKEN is not configured');
  const version = '5.199';
  const uploadParams = new URLSearchParams({ access_token: token, v: version, peer_id: String(peerId) });
  const uploadResponse = await fetch('https://api.vk.com/method/photos.getMessagesUploadServer?' + uploadParams.toString());
  const uploadJson = await uploadResponse.json() as any;
  if (!uploadResponse.ok || uploadJson.error) throw new Error(uploadJson.error?.error_msg || 'VK photo upload server failed');
  const form = new FormData();
  form.append('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'earnings-calendar.png');
  const uploadedResponse = await fetch(uploadJson.response.upload_url, { method: 'POST', body: form });
  const uploaded = await uploadedResponse.json() as any;
  if (!uploadedResponse.ok || uploaded.error) throw new Error(uploaded.error || 'VK photo upload failed');
  const saveParams = new URLSearchParams({
    access_token: token, v: version, server: String(uploaded.server),
    photo: String(uploaded.photo), hash: String(uploaded.hash)
  });
  const savedResponse = await fetch('https://api.vk.com/method/photos.saveMessagesPhoto', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: saveParams
  });
  const savedJson = await savedResponse.json() as any;
  if (!savedResponse.ok || savedJson.error || !Array.isArray(savedJson.response) || !savedJson.response[0]) {
    throw new Error(savedJson.error?.error_msg || 'VK could not save the calendar image');
  }
  const photo = savedJson.response[0];
  const messageParams = new URLSearchParams({
    access_token: token, v: version, peer_id: String(peerId),
    random_id: String(randomInt(1, 2147483647)), message: caption,
    attachment: `photo${photo.owner_id}_${photo.id}`
  });
  if (keyboard) messageParams.set('keyboard', JSON.stringify(keyboard));
  const sentResponse = await fetch('https://api.vk.com/method/messages.send', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: messageParams
  });
  const sentJson = await sentResponse.json() as any;
  if (!sentResponse.ok || sentJson.error) throw new Error(sentJson.error?.error_msg || 'VK calendar message failed');
  return sentJson.response;
}

export function renderEarningsCalendar(shifts: any[], now = new Date()) {
  const width = 1000, height = 1080, canvas = createCanvas(width, height), ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#071d19'); gradient.addColorStop(1, '#123d31');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#e8fff4'; ctx.font = 'bold 42px Arial'; ctx.fillText('ДНЕВНИК ТАКСИСТА', 58, 76);
  ctx.fillStyle = '#8edbb5'; ctx.font = 'bold 26px Arial'; ctx.fillText('КАЛЕНДАРЬ ЗАРАБОТКА', 60, 124);
  const monthLabel = now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 40px Arial'; ctx.fillText(monthLabel[0].toLocaleUpperCase('ru-RU') + monthLabel.slice(1), 60, 194);
  const year = now.getFullYear(), month = now.getMonth(), days = new Date(year, month + 1, 0).getDate();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const totals = new Map<number, number>();
  for (const shift of shifts) {
    const date = new Date(shift.started_at);
    if (date.getFullYear() !== year || date.getMonth() !== month) continue;
    const day = date.getDate();
    totals.set(day, (totals.get(day) || 0) + shiftNet(shift));
  }
  const max = Math.max(1, ...[...totals.values()].filter(v => v > 0));
  const monthTotal = [...totals.values()].reduce((a, b) => a + b, 0);
  ctx.fillStyle = '#a6c8ba'; ctx.font = '24px Arial'; ctx.fillText('Итого за месяц', 660, 166);
  ctx.fillStyle = '#63e6a3'; ctx.font = 'bold 34px Arial'; ctx.textAlign = 'right'; ctx.fillText(rub(monthTotal), 940, 205); ctx.textAlign = 'left';
  const labels = ['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'];
  const startX = 58, startY = 250, cellW = 122, cellH = 116, gap = 12;
  labels.forEach((label, i) => { ctx.fillStyle = '#9bb8ad'; ctx.font = 'bold 21px Arial'; ctx.textAlign = 'center'; ctx.fillText(label, startX + i * (cellW + gap) + cellW/2, startY - 18); });
  for (let day = 1; day <= days; day++) {
    const index = offset + day - 1, col = index % 7, row = Math.floor(index / 7);
    const x = startX + col * (cellW + gap), y = startY + row * (cellH + gap);
    const value = totals.get(day), level = value == null ? 0 : value < 0 ? -1 : value / max;
    ctx.fillStyle = level < 0 ? '#733b45' : level === 0 ? '#183b32' : level >= .75 ? '#168653' : level >= .5 ? '#236b4c' : level >= .25 ? '#2b5945' : '#24483b';
    ctx.beginPath(); ctx.roundRect(x, y, cellW, cellH, 20); ctx.fill();
    if (day === now.getDate()) { ctx.strokeStyle = '#69e5a5'; ctx.lineWidth = 4; ctx.stroke(); }
    ctx.fillStyle = '#f1fff7'; ctx.font = 'bold 28px Arial'; ctx.textAlign = 'center'; ctx.fillText(String(day), x + cellW/2, y + 42);
    ctx.fillStyle = value == null ? '#7f9d91' : '#e5fff0'; ctx.font = 'bold 18px Arial';
    const short = value == null ? '—' : new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
    ctx.fillText(short, x + cellW/2, y + 78);
  }
  ctx.textAlign = 'left'; ctx.fillStyle = '#a6c8ba'; ctx.font = '20px Arial';
  ctx.fillText('■ Нет смен', 62, 1010); ctx.fillStyle = '#35a66d'; ctx.fillText('■ Больше доход', 270, 1010);
  ctx.fillStyle = '#e8fff4'; ctx.font = '17px Arial'; ctx.fillText('Данные синхронизированы с приложением', 60, 1050);
  return canvas.toBuffer('image/png');
}
