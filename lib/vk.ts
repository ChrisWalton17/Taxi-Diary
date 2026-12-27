import { createClient } from '@supabase/supabase-js';
import { createHash, randomInt } from 'node:crypto';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const cyrillicFontPath = require.resolve('@fontsource/noto-sans/files/noto-sans-cyrillic-400-normal.woff');
const latinFontPath = require.resolve('@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff');
GlobalFonts.registerFromPath(cyrillicFontPath, 'TaxiNotoCyrillic');
GlobalFonts.registerFromPath(latinFontPath, 'TaxiNotoLatin');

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

function datePartsInZone(value:Date,timeZone:string){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(value);
  const get=(type:string)=>parts.find(p=>p.type===type)?.value||'00';
  return {year:Number(get('year')),month:Number(get('month')),day:Number(get('day'))};
}

export function renderEarningsCalendar(shifts: any[], now = new Date(), timeZone = 'UTC') {
  const width = 1100, height = 1160, canvas = createCanvas(width, height), ctx = canvas.getContext('2d');
  ctx.lang = 'ru';
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, '#071d19'); gradient.addColorStop(1, '#123d31');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
  const current = datePartsInZone(now, timeZone);
  const monthLabel = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone }).format(now);
  ctx.fillStyle = '#e8fff4'; ctx.font = '700 42px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.fillText('ДНЕВНИК ТАКСИСТА', 58, 76);
  ctx.fillStyle = '#8edbb5'; ctx.font = '700 26px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.fillText('КАЛЕНДАРЬ ЗАРАБОТКА', 60, 124);
  ctx.fillStyle = '#ffffff'; ctx.font = '700 40px TaxiNotoCyrillic, TaxiNotoLatin';
  ctx.fillText(monthLabel[0].toLocaleUpperCase('ru-RU') + monthLabel.slice(1), 60, 194);
  const year = current.year, month = current.month, days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = new Date(Date.UTC(year, month - 1, 1)).getUTCDay() === 0 ? 6 : new Date(Date.UTC(year, month - 1, 1)).getUTCDay() - 1;
  const totals = new Map<number, number>();
  for (const shift of shifts) {
    const started = new Date(shift.started_at || shift.startedAt);
    if (!Number.isFinite(started.getTime())) continue;
    const date = datePartsInZone(started, timeZone);
    if (date.year !== year || date.month !== month) continue;
    totals.set(date.day, (totals.get(date.day) || 0) + shiftNet(shift));
  }
  const max = Math.max(1, ...[...totals.values()].filter(v => v > 0));
  const monthTotal = [...totals.values()].reduce((a, b) => a + b, 0);
  const formatCanvasAmount = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  ctx.fillStyle = '#a6c8ba'; ctx.font = '24px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.textAlign = 'right';
  ctx.fillText('Итого за месяц', 1040, 160);
  ctx.fillStyle = '#63e6a3'; ctx.font = '700 38px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.fillText(formatCanvasAmount(monthTotal) + ' руб.', 1040, 208);
  ctx.textAlign = 'left';
  const labels = ['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'];
  const startX = 58, startY = 270, cellW = 126, cellH = 122, gap = 12;
  labels.forEach((label, i) => {
    ctx.fillStyle = '#9bb8ad'; ctx.font = '700 22px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.textAlign = 'center';
    ctx.fillText(label, startX + i * (cellW + gap) + cellW / 2, startY - 18);
  });
  for (let day = 1; day <= days; day++) {
    const index = offset + day - 1, col = index % 7, row = Math.floor(index / 7);
    const x = startX + col * (cellW + gap), y = startY + row * (cellH + gap);
    const value = totals.get(day);
    const level = value == null ? 0 : value < 0 ? -1 : value / max;
    ctx.fillStyle = level < 0 ? '#733b45' : value == null ? '#183b32' : level >= .75 ? '#168653' : level >= .5 ? '#236b4c' : level >= .25 ? '#2b5945' : '#24483b';
    ctx.beginPath(); ctx.roundRect(x, y, cellW, cellH, 20); ctx.fill();
    if (day === current.day) { ctx.strokeStyle = '#69e5a5'; ctx.lineWidth = 4; ctx.stroke(); }
    ctx.fillStyle = '#f1fff7'; ctx.font = '700 32px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.textAlign = 'center';
    ctx.fillText(String(day), x + cellW / 2, y + 46);
    ctx.fillStyle = value == null ? '#7f9d91' : '#e5fff0'; ctx.font = '700 18px TaxiNotoCyrillic, TaxiNotoLatin';
    const amount = value == null ? '—' : formatCanvasAmount(value);
    ctx.fillText(amount, x + cellW / 2, y + 84);
    if (value != null) {
      ctx.fillStyle = '#b7d5c7'; ctx.font = '14px TaxiNotoCyrillic, TaxiNotoLatin';
      ctx.fillText('руб.', x + cellW / 2, y + 106);
    }
  }
  const legendY = 1090;
  ctx.textAlign = 'left'; ctx.font = '20px TaxiNotoCyrillic, TaxiNotoLatin'; ctx.fillStyle = '#a6c8ba';
  ctx.fillText('Нет смен', 88, legendY);
  ctx.fillStyle = '#183b32'; ctx.beginPath(); ctx.roundRect(58, legendY - 20, 20, 20, 5); ctx.fill();
  ctx.fillStyle = '#a6c8ba'; ctx.fillText('Доход', 260, legendY);
  ctx.fillStyle = '#168653'; ctx.beginPath(); ctx.roundRect(230, legendY - 20, 20, 20, 5); ctx.fill();
  ctx.fillStyle = '#e8a0a8'; ctx.fillText('Убыток', 420, legendY);
  ctx.fillStyle = '#733b45'; ctx.beginPath(); ctx.roundRect(390, legendY - 20, 20, 20, 5); ctx.fill();
  ctx.fillStyle = '#a6c8ba'; ctx.font = '16px TaxiNotoCyrillic, TaxiNotoLatin';
  ctx.fillText('Суммы указаны чистым доходом за день', 58, 1135);
  return canvas.toBuffer('image/png');
}
