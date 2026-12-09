# Home Pilot — Phase 1 (fondation visuelle)

Plateforme de pilotage de la vie quotidienne à deux, avec une villa 3D interactive comme tableau de bord.

## Stack
| Rôle | Choix |
|---|---|
| Interface | React 19 + TypeScript + Vite |
| Maison 3D | Three.js + React Three Fiber + drei + post-traitement (bloom, vignette) |
| Animations | Framer Motion (+ shaders GLSL pour l'eau) |
| État | Zustand (préférences persistées par utilisateur) |
| Backend | Supabase : authentification, PostgreSQL avec RLS, stockage, fonctions serveur |
| Hors connexion | PWA (vite-plugin-pwa, service worker) |
| Hébergement | Vercel ou Netlify (le code reste sur GitHub) |

## Arborescence
```
src/
  brand/Logo.tsx          logo vectoriel (l'original est dans public/logo-original.png)
  config/zones.ts         REGISTRE DES ESPACES : zone 3D ↔ module ↔ route ↔ modèle GLB
  three/
    HouseScene.tsx        canvas, lumières, caméra, post-traitement, qualité adaptative
    Villa.tsx             architecture (dalles, murs, vitrages, pergola, terrasse)
    Zone.tsx              interactions : survol (souris) / 1er appui puis ouverture (tactile)
    Swappable.tsx         remplace un modèle procédural par un GLB professionnel
    zones/                contenus animés : Exterior (piscine, jardin), Interior, Garage
  lib/ auth.ts (Supabase ou mode local), prefs.ts (widgets et affichage par utilisateur)
  pages/ Login, Dashboard, Pages (modules, vue classique, réglages)
  components/ AppShell, Widgets, Assistant, Avatar
supabase/ schema.sql, functions/assistant
```

## Phase 2 — mise à jour de la base
Après la mise à jour du code, exécuter **une fois** `supabase/migrations/002_phase2.sql` dans Supabase (SQL Editor → New query → Run). Le script peut être relancé sans risque.
Il ajoute : le foyer partagé avec code d'invitation, la table `items` (données de tous les modules, protégées par RLS), l'historique automatique, la corbeille, le stockage des fichiers et la synchronisation en temps réel.

Pour inviter son/sa partenaire : Réglages → Maison partagée → copier le code. L'autre personne crée son compte, choisit « J'ai un code » et le saisit.

## Phases 3 et 4 — mise en service
1. **Supabase → SQL Editor** : exécuter `supabase/migrations/003_phase3_4.sql` (sauvegardes, restauration, abonnements push). Si un message parle de pg_cron : Database → Extensions → activer **pg_cron**, puis relancer le script.
2. **Vercel → Settings → Environment Variables** (type *Secret*, tous environnements) :

| Variable | Rôle | Obligatoire ? |
|---|---|---|
| `ANTHROPIC_API_KEY` | Assistant IA (console.anthropic.com → API Keys). Usage payant à la consommation. | pour l'assistant |
| `ANTHROPIC_MODEL` | Modèle utilisé (défaut : `claude-sonnet-5-5`) | non |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé **secrète** Supabase, utilisée UNIQUEMENT par la tâche serveur quotidienne. Jamais de préfixe `VITE_`. | pour push / e-mail |
| `CRON_SECRET` | Mot de passe libre (ex. 32 caractères aléatoires) qui protège `/api/daily` | pour push / e-mail |
| `VITE_VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` | Clés des notifications push (`npx web-push generate-vapid-keys`) | pour push |
| `VAPID_SUBJECT` | `mailto:votre@email` | non |
| `RESEND_API_KEY` + `EMAIL_FROM` | Récapitulatifs par e-mail (resend.com) | non |

3. Redéployer (Deployments → ⋯ → Redeploy).

Notes :
- La tâche `/api/daily` tourne chaque jour à 7 h UTC (offre gratuite Vercel). Sur l'offre Pro, passer le cron à `0 * * * *` et ajouter `CRON_HOURLY=1` pour respecter l'heure choisie par chacun.
- Sur iPhone / iPad, les notifications push ne fonctionnent qu'une fois Home Pilot **installé sur l'écran d'accueil** (Safari → Partager → Sur l'écran d'accueil), iOS 16.4 minimum.
- Hors connexion : les données déjà synchronisées restent consultables ; les créations / modifications sont mises en file d'attente et envoyées au retour du réseau. Si l'autre membre a modifié le même élément entre-temps, un bouton « conflit » apparaît en haut pour choisir la version à garder.
- Tests unitaires : `npm test`.

## Lancer en local (Windows)
1. Installer **Node.js 20+** (nodejs.org, version LTS).
2. Dans le dossier du projet : `npm install` puis `npm run dev`.
3. Ouvrir http://localhost:5173.

Sans configuration, l'appli tourne en **mode local (test)** : les comptes sont stockés dans le navigateur, et ce mode n'est pas sécurisé.

## Brancher Supabase (authentification réelle + synchronisation)
1. Créer un projet sur supabase.com (offre gratuite).
2. Dans SQL Editor, exécuter `supabase/schema.sql`.
3. Dans Authentication > Providers > Email, **désactiver « Confirm email »** (pas de vérification obligatoire).
4. Dans Authentication > URL Configuration, ajouter l'URL du site (pour le lien de mot de passe oublié).
5. Copier `.env.example` en `.env` et renseigner `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (Project Settings > API).

## Publier
- **GitHub** : `git init && git add . && git commit -m "Phase 1" && git branch -M main && git remote add origin https://github.com/<toi>/home-pilot.git && git push -u origin main`
- **Vercel** : New Project > importer le dépôt GitHub > framework Vite > ajouter les 2 variables `VITE_SUPABASE_*` > Deploy. Chaque push redéploie automatiquement.
- GitHub Pages seul ne suffit pas pour le backend : c'est Supabase qui le fournit.

## Remplacer la maison par des modèles 3D professionnels
Déposer un fichier `.glb` dans `public/models/` puis renseigner `modelUrl` sur la zone dans `src/config/zones.ts` (déjà câblé pour le garage, et extensible aux autres zones via `<Swappable>`). Si le chargement échoue, le modèle procédural reprend automatiquement le relais.
Sources conseillées : Sketchfab (licence CC-BY ou achat), Poly Haven, ou une commande à un modeleur 3D. Compresser avec `npx gltf-transform optimize in.glb out.glb --compress draco`.

## État de la Phase 1
**Fonctionne** : identité et logo, page de connexion animée, inscription/connexion/déconnexion, photo de profil, villa 3D (8 espaces animés au survol et au toucher, avec navigation), parallaxe et caméra cinématique, tableau de bord avec widgets (ajouter, supprimer, déplacer, redimensionner, masquer) propre à chaque utilisateur, vue classique, réglages (thème, animations, qualité 3D, taille du texte, couleur, statut), PWA installable, respect de « réduire les animations ».

**Phase 2 (fait)** : foyer partagé + code d'invitation, calendrier (mois/semaine/agenda, récurrence, participants, présence, commentaires, réactions, historique, conflits, disponibilités, créneaux communs), tâches ménagères (attribution, récurrence, suivi, répartition), réparations & entretien, liste de courses temps réel, stocks, finances (dépenses/revenus, répartition au choix, remboursements, récurrents, budgets + alertes, épargne, prévision, graphiques, dépenses inhabituelles, confirmations), documents (dossiers, classement automatique, favoris, aperçu, versions, expirations, liens), démarches, véhicules (carnet, échéances, coûts → finances), activités (séances, objectifs, progrès), vacances (idées → voyages, photos, lieux, infos, budget), projets (étapes, sous-tâches, budget, documents, photos), objectifs, habitudes & défis, rappels, notes privées, corbeille.

**Phase 3 (fait)** : messagerie (générale, privée, par événement ; photos, documents, vocaux, réactions, mise en sourdine), assistant IA (langage naturel, actions confirmées, alertes proactives, résumés, suggestions d'automatisations), centre de notifications (à traiter, lu, archivé, filtres, recherche, priorités, préférences par membre), notifications système et push, récapitulatif e-mail, recherche globale avec questions en langage naturel, automatisations, programme du jour.

**Phase 4 (fait)** : application installable et utilisable hors connexion, file d'attente de synchronisation, détection et résolution manuelle des conflits, sauvegardes quotidiennes + manuelles, restauration sélective ou complète, changement de mot de passe, récupération par e-mail, déconnexion de tous les appareils, en-têtes de sécurité (CSP…), tests unitaires.
