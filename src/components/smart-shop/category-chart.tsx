'use client';

/**
 * CategoryChart — Recharts PieChart pour Smart Shop
 * Affiche la répartition des dépenses par catégorie.
 *
 * FIX NaN% : quand toutes les tranches valent 0 (articles cochés
 * sans prix saisi), `Math.round(0/0×100)` affichait « NaN% » dans
 * la légende. Désormais les tranches nulles sont filtrées et le
 * pourcentage est protégé (total > 0), avec un état « Aucune dépense ».
 * Montants en FCFA (XOF), conformément à la règle Maellis.
 */

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

const CHART_COLORS = ['#10b981', '#fbbf24', '#3b82f6', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316', '#84cc16', '#14b8a6', '#a855f7', '#f43f5e', '#64748b'];

const CATEGORY_LABELS: Record<string, string> = {
  'légumes': 'Légumes', fruits: 'Fruits', viande: 'Viande', poisson: 'Poisson',
  'produits laitiers': 'Produits laitiers', boulangerie: 'Boulangerie', boissons: 'Boissons',
  surgelés: 'Surgelés', hygiène: 'Hygiène', nettoyage: 'Nettoyage',
  alimentaire: 'Alimentaire', condiments: 'Condiments', autre: 'Autre',
};

interface CategoryData { category: string; amountCents: number; }

interface CategoryChartProps { data: CategoryData[]; totalCents?: number; }

function CustomTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: CategoryData }> }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="glass rounded-lg px-3 py-2 border border-white/[0.08] shadow-xl">
      <p className="text-xs font-medium text-foreground">{CATEGORY_LABELS[d.category] || d.category}</p>
      <p className="text-sm font-semibold text-cyan-400">
        {`${Math.round(d.amountCents / 100).toLocaleString('fr-FR')} F`}
      </p>
    </div>
  );
}

export function CategoryChart({ data, totalCents }: CategoryChartProps) {
  // FIX NaN% : on ne garde que les tranches ayant réellement une dépense
  const realData = (data || []).filter((d) => Number.isFinite(d.amountCents) && d.amountCents > 0);
  if (realData.length === 0) {
    return (
      <div className="flex items-center justify-center h-40 text-xs text-[#64748b]">
        Aucune dépense enregistrée ce mois
      </div>
    );
  }
  const total =
    typeof totalCents === 'number' && totalCents > 0
      ? totalCents
      : realData.reduce((s, d) => s + d.amountCents, 0);
  const safeTotal = total > 0 ? total : 1;
  return (
    <div className="space-y-3">
      <ResponsiveContainer width="100%" height={180}>
        <PieChart>
          <Pie data={realData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={3} dataKey="amountCents" nameKey="category" stroke="rgba(0,0,0,0.3)" strokeWidth={2}>
            {realData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} opacity={0.85} />)}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 justify-center">
        {realData.map((d, i) => (
          <div key={d.category} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
            <span className="text-[10px] text-[#94a3b8]">
              {CATEGORY_LABELS[d.category] || d.category}{' '}
              <span className="text-[#64748b]">
                ({Math.round((d.amountCents / safeTotal) * 100)}%)
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
