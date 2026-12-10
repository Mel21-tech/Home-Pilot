import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * Assistant Home Pilot — fonction serveur (Vercel).
 * - Vérifie que l'appelant est connecté (jeton Supabase).
 * - Appelle le modèle Claude avec les données que l'utilisateur a le droit de voir
 *   (envoyées par l'application) et une liste d'outils.
 * - Ne modifie RIEN lui-même : il renvoie des « actions proposées » que
 *   l'application fait confirmer à l'utilisateur avant de les exécuter.
 * La clé ANTHROPIC_API_KEY reste côté serveur (variable Vercel, jamais VITE_…).
 */

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

const TOOLS = [
  { name: 'create_event', description: 'Créer un événement dans le calendrier commun.', input_schema: { type: 'object', properties: { title: { type: 'string' }, start: { type: 'string', description: 'AAAA-MM-JJTHH:MM, heure locale' }, end: { type: 'string', description: 'AAAA-MM-JJTHH:MM' }, all_day: { type: 'boolean' }, location: { type: 'string' }, participants: { type: 'array', items: { type: 'string' }, description: 'prénoms des membres' } }, required: ['title', 'start'] } },
  { name: 'update_event', description: 'Modifier un événement existant (par son id).', input_schema: { type: 'object', properties: { event_id: { type: 'string' }, title: { type: 'string' }, start: { type: 'string' }, end: { type: 'string' }, location: { type: 'string' } }, required: ['event_id'] } },
  { name: 'create_task', description: 'Créer une tâche.', input_schema: { type: 'object', properties: { title: { type: 'string' }, due: { type: 'string', description: 'AAAA-MM-JJ' }, assignee: { type: 'string', description: 'prénom' }, area: { type: 'string', enum: ['ménage', 'cuisine', 'courses', 'réparation', 'entretien', 'administratif', 'autre'] }, recurrence: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly', 'yearly'] } }, required: ['title'] } },
  { name: 'complete_task', description: 'Marquer une tâche comme faite.', input_schema: { type: 'object', properties: { task_id: { type: 'string' } }, required: ['task_id'] } },
  { name: 'create_reminder', description: 'Créer un rappel personnel.', input_schema: { type: 'object', properties: { title: { type: 'string' }, at: { type: 'string', description: 'AAAA-MM-JJTHH:MM' } }, required: ['title', 'at'] } },
  { name: 'add_expense', description: 'Enregistrer une dépense (saisie manuelle).', input_schema: { type: 'object', properties: { amount: { type: 'number' }, category: { type: 'string' }, description: { type: 'string' }, date: { type: 'string' }, scope: { type: 'string', enum: ['common', 'personal'] }, payer: { type: 'string', description: 'prénom' }, split_equal: { type: 'boolean' }, reimburse: { type: 'boolean' } }, required: ['amount', 'category'] } },
  { name: 'add_shopping', description: 'Ajouter des produits à la liste de courses.', input_schema: { type: 'object', properties: { items: { type: 'array', items: { type: 'string' } } }, required: ['items'] } },
  { name: 'add_trip_idea', description: 'Ajouter une destination aux idées de vacances.', input_schema: { type: 'object', properties: { destination: { type: 'string' }, budget: { type: 'number' }, notes: { type: 'string' } }, required: ['destination'] } },
  { name: 'add_outing', description: 'Ajouter une idée de sortie à faire à deux (resto, film, activité…).', input_schema: { type: 'object', properties: { title: { type: 'string' }, kind: { type: 'string', enum: ['resto', 'sortie', 'film', 'série', 'activité', 'escapade'] }, place: { type: 'string' } }, required: ['title', 'kind'] } },
  { name: 'add_wish', description: 'Ajouter une envie (idée cadeau) à la liste de l’utilisateur.', input_schema: { type: 'object', properties: { title: { type: 'string' }, price: { type: 'number' }, link: { type: 'string' } }, required: ['title'] } },
  { name: 'add_couple_date', description: 'Enregistrer une date à ne pas oublier (anniversaire, rencontre, mariage, fête), rappelée chaque année.', input_schema: { type: 'object', properties: { title: { type: 'string' }, date: { type: 'string', description: 'AAAA-MM-JJ (année d’origine si connue)' }, type: { type: 'string', enum: ['anniversaire', 'rencontre', 'mariage', 'fête', 'autre'] } }, required: ['title', 'date', 'type'] } },
  { name: 'plan_meal', description: 'Prévoir un repas (midi ou soir) avec ses ingrédients, pour le planning de la semaine.', input_schema: { type: 'object', properties: { date: { type: 'string', description: 'AAAA-MM-JJ' }, slot: { type: 'string', enum: ['midi', 'soir'] }, title: { type: 'string' }, ingredients: { type: 'array', items: { type: 'string' } } }, required: ['date', 'slot', 'title'] } },
  { name: 'add_warranty', description: 'Enregistrer un achat avec sa garantie.', input_schema: { type: 'object', properties: { name: { type: 'string' }, store: { type: 'string' }, bought: { type: 'string', description: 'AAAA-MM-JJ' }, until: { type: 'string', description: 'AAAA-MM-JJ fin de garantie' }, price: { type: 'number' } }, required: ['name'] } },
  { name: 'create_automation', description: 'Proposer une automatisation.', input_schema: { type: 'object', properties: { type: { type: 'string', enum: ['deadline_reminder', 'recurring_task', 'goal_stale', 'weekly_recap', 'expense_threshold'] }, days: { type: 'number' }, title: { type: 'string' }, freq: { type: 'string', enum: ['daily', 'weekly', 'monthly'] }, weekday: { type: 'number' }, amount: { type: 'number' } }, required: ['type'] } },
];

const SYSTEM = `Tu es « Pilote », l'assistant de Home Pilot, une application de gestion de la vie quotidienne d'un foyer.
Réponds en français, de façon concise et chaleureuse, en tutoyant l'utilisateur.
Tu reçois un instantané JSON des données que l'utilisateur a le droit de voir (date du jour incluse). Appuie-toi UNIQUEMENT dessus : n'invente aucun chiffre, aucune date, aucun événement.
Pour créer ou modifier quelque chose, utilise les outils : tes actions ne sont exécutées qu'après confirmation de l'utilisateur, donc formule-les comme des propositions.
Pour les dates relatives (« vendredi », « demain »), calcule-les à partir de la date du jour fournie. Si une information indispensable manque (heure, montant…), pose une question au lieu de deviner.
Signale les risques que tu remarques (conflits d'agenda, factures proches, tâches en retard, objectifs à l'arrêt, documents qui expirent).`;

const hits = new Map<string, number[]>();
function rateLimited(uid: string) {
  const now = Date.now();
  const l = (hits.get(uid) ?? []).filter((t) => now - t < 60_000);
  l.push(now); hits.set(uid, l);
  return l.length > 12;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' });
  // nettoie un copier-coller raté (espaces, retour à la ligne, guillemets)
  const key = process.env.ANTHROPIC_API_KEY?.trim().replace(/^['"]|['"]$/g, '');
  if (!key) return res.status(503).json({ error: 'not_configured' });
  if (!SUPABASE_URL || !SUPABASE_ANON) return res.status(503).json({ error: 'Supabase non configuré côté serveur' });

  // 1. Authentification : le jeton doit être une session Supabase valide
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Non connecté' });
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${token}` } });
  if (!who.ok) return res.status(401).json({ error: 'Session invalide' });
  const user = (await who.json()) as { id: string };
  if (rateLimited(user.id)) return res.status(429).json({ error: 'Trop de demandes, réessaie dans une minute.' });

  // 2. Appel du modèle
  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as { messages?: { role: 'user' | 'assistant'; content: string }[]; context?: unknown };
  const messages = (body.messages ?? []).slice(-12).map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
  if (!messages.length) return res.status(400).json({ error: 'Message vide' });
  const ctx = JSON.stringify(body.context ?? {}).slice(0, 60_000);

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 1200, system: `${SYSTEM}\n\nDONNÉES DU FOYER :\n${ctx}`, tools: TOOLS, messages }),
  });
  const data = (await r.json()) as { content?: { type: string; text?: string; id?: string; name?: string; input?: unknown }[]; error?: { message: string } };
  if (!r.ok) return res.status(502).json({ error: data.error?.message ?? 'Erreur du modèle' });

  const text = (data.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
  const actions = (data.content ?? []).filter((c) => c.type === 'tool_use').map((c) => ({ id: c.id, tool: c.name, input: c.input }));
  return res.status(200).json({ text, actions });
}
