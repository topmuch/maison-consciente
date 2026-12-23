/* Skeleton de navigation dashboard — affiché instantanément pendant
   le chargement de chaque sous-page (/dashboard/smart-shop, zones…).
   Sans ce fichier, l'écran restait figé sur la vue précédente jusqu'à
   ce que le chunk + le rendu de la page cible arrivent (sur tablette :
   une à plusieurs secondes sans AUCUN retour visuel — « les pages
   s'affichent difficilement »). Le skeleton donne un feedback
   immédiat et calme l'impression de page « morte ». */

export default function DashboardLoading() {
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center bg-[#0f0f14]">
      <div className="flex flex-col items-center gap-4" role="status" aria-label="Chargement">
        <div className="relative h-12 w-12">
          <div className="absolute inset-0 animate-spin rounded-full border-2 border-[#d4a853]/20 border-t-[#d4a853]" />
        </div>
        <div className="h-3 w-28 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 animate-pulse rounded-full bg-[#d4a853]/60" />
        </div>
        <p className="text-xs tracking-wide text-white/40">Chargement…</p>
      </div>
    </div>
  );
}
