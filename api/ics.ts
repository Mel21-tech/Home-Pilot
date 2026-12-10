import type { VercelRequest, VercelResponse } from '@vercel/node';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Lecture d'un calendrier externe (.ics) pour l'afficher dans Home Pilot
 * (matchs, vacances scolaires, agenda pro…). Le navigateur ne peut pas lire
 * directement ces liens (CORS), alors cette fonction va les chercher.
 * Sécurité :
 * - réservé aux utilisateurs connectés (jeton Supabase vérifié) ;
 * - seulement http/https (webcal converti), ports standard, jamais d'adresse
 *   interne ou privée (vérifié aussi après chaque redirection) ;
 * - 5 s maximum, 3 Mo maximum, et le contenu doit ressembler à un calendrier.
 */
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const MAX = 3 * 1024 * 1024;

function privateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    if (x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80')) return true;
    const m = x.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/); return m ? privateIp(m[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
async function safeUrl(raw: string) {
  let u: URL;
  try { u = new URL(raw.trim().replace(/^webcals?:\/\//i, 'https://')); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  if (u.port && !['80', '443'].includes(u.port)) return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
  const ips = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!ips.length || ips.some((x) => privateIp(x.address))) return null;
  return u;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Méthode non autorisée' });
  if (!SUPABASE_URL || !SUPABASE_ANON) return res.status(503).json({ error: 'Supabase non configuré côté serveur' });
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Non connecté' });
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${token}` } });
  if (!who.ok) return res.status(401).json({ error: 'Session invalide' });

  let url = await safeUrl(String(req.query.url ?? ''));
  if (!url) return res.status(400).json({ error: 'Lien invalide' });
  try {
    let r: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: { accept: 'text/calendar, text/plain;q=0.8, */*;q=0.1', 'user-agent': 'HomePilot/1.0 (+calendrier)' } });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
        const next = await safeUrl(new URL(r.headers.get('location')!, url).toString());
        if (!next) return res.status(400).json({ error: 'Redirection refusée' });
        url = next; continue;
      }
      break;
    }
    if (!r || !r.ok || !r.body) return res.status(502).json({ error: `Le calendrier a répondu ${r?.status ?? '—'}` });
    const reader = r.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX) { reader.cancel(); return res.status(413).json({ error: 'Calendrier trop volumineux' }); } chunks.push(value); }
    const text = Buffer.concat(chunks).toString('utf8');
    if (!text.includes('BEGIN:VCALENDAR')) return res.status(422).json({ error: 'Ce lien n’est pas un calendrier (.ics)' });
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=900');
    return res.status(200).send(text);
  } catch {
    return res.status(504).json({ error: 'Le calendrier ne répond pas' });
  }
}
