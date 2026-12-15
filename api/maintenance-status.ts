import { adminDb } from '../../lib/vk.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const { data, error } = await adminDb()
      .from('app_settings')
      .select('maintenance_mode')
      .eq('id', 'global')
      .maybeSingle();
    if (error) throw error;
    return res.status(200).json({ maintenance: Boolean(data?.maintenance_mode) });
  } catch (error: any) {
    console.error('Maintenance status error:', error);
    return res.status(503).json({ maintenance: false, error: 'Maintenance status unavailable' });
  }
}
