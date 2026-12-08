// Home Pilot — fonction serveur de l'assistant (Phase 3, squelette)
// Déploiement : supabase functions deploy assistant
// Secret     : supabase secrets set ANTHROPIC_API_KEY=sk-ant-...   (jamais dans le frontend)
//
// Le frontend appelle : supabase.functions.invoke('assistant', { body: { message } })
// La fonction vérifie l'utilisateur, appelle le modèle, et renvoie soit une réponse,
// soit une « action proposée » que l'interface fait CONFIRMER avant exécution.

import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization');
  if (!auth) return new Response('Non autorisé', { status: 401 });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('Non autorisé', { status: 401 });

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return Response.json({ error: 'Assistant non configuré (ANTHROPIC_API_KEY manquante).' }, { status: 503 });

  const { message } = await req.json();
  // TODO Phase 3 : déclarer les outils (create_event, add_expense, list_tasks…) et
  // renvoyer les appels d'outils au client sous forme d'actions à confirmer.
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 1024,
      system: 'Tu es Pilote, l’assistant de Home Pilot. Réponds en français, brièvement. Demande confirmation avant toute action importante.',
      messages: [{ role: 'user', content: String(message ?? '') }],
    }),
  });
  return Response.json(await r.json(), { status: r.status });
});
