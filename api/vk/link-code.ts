import { randomBytes } from 'node:crypto';
import { adminDb, hashCode } from '../../lib/vk.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const authorization = String(req.headers.authorization || '');
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Требуется авторизация' });

    const db = adminDb();
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Сессия недействительна' });

    const userId = authData.user.id;
    await db.from('vk_link_codes').update({ used_at: new Date().toISOString() })
      .eq('user_id', userId).is('used_at', null);

    const code = 'TAXI-' + randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error } = await db.from('vk_link_codes').insert({
      user_id: userId, code_hash: hashCode(code), expires_at: expiresAt
    });
    if (error) throw error;
    return res.status(200).json({ code, expiresAt });
  } catch (error: any) {
    console.error('VK link-code error:', error);
    return res.status(500).json({ error: error.message || 'Не удалось создать код' });
  }
}
