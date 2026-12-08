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

**Pas encore développé (affiché honnêtement « Phase 2/3 »)** : contenus des modules, assistant IA, notifications, recherche, automatisations, hors-connexion des données, sauvegardes.
