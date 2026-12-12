import { createClient } from '@supabase/supabase-js';
import { createHash, randomInt } from 'node:crypto';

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
