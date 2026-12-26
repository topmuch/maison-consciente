/* ═══════════════════════════════════════════════════════
   Version applicative — source unique de vérité.
   Affichée dans le footer du dashboard et exposée par
   /api/health. Constante maintenue manuellement à chaque
   bump (npm_package_version est vide en production
   standalone Next.js — il n'était donc jamais fiable).
   ═══════════════════════════════════════════════════════ */

export const APP_VERSION = '2.16.1-v38.0';
