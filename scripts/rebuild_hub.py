#!/usr/bin/env python3
"""Restructure hub maison: portail design + rail onglets images + Bienvenue chez X + tri zones."""
from pathlib import Path

p = Path('/home/z/my-project/src/components/maison/maison-hub-view.tsx')
lines = p.read_text().splitlines(keepends=True)

def find(pred, start=0):
    for i in range(start, len(lines)):
        if pred(lines[i]):
            return i
    raise SystemExit(f'MARKER NOT FOUND at/after {start}')

# ── locate markers (0-indexed) ──
i_wrapper = find(lambda l: 'mx-auto w-full max-w-[1800px] px-5 pb-32 pt-6' in l)
i_success_cmt = find(lambda l: 'MOBILE + TABLETTE (<1400px)' in l)
i_mobile_open = i_success_cmt + 1
assert 'min-[1400px]:hidden' in lines[i_mobile_open], lines[i_mobile_open]
i_hero_span = find(lambda l: l.strip() == '{householdName}', i_mobile_open)
i_mobile_map = find(lambda l: 'zones.map((zone, i) => {' in l, i_mobile_open)
i_bento_cmt = find(lambda l: 'TABLETTE : bento 2 colonnes' in l, i_mobile_map)
i_tv_hint = find(lambda l: 'OK pour ouvrir une pièce' in l, i_bento_cmt)
i_tv_end = find(lambda l: l.strip() == '</div>', i_tv_hint + 1)
assert lines[i_tv_end].strip() == '</div>', lines[i_tv_end]
i_footer = find(lambda l: 'Contrôle de la Maison' in l and 'Maellis —' in l, i_tv_end)
i_zonethumb_start = find(lambda l: 'Vignette de zone' in l)
i_zonethumb_end = find(lambda l: l.rstrip() == '  };', i_zonethumb_start)
i_chev_import = find(lambda l: 'ChevronRight,' in l)

print(f'wrapper={i_wrapper+1} success={i_success_cmt+1} hero={i_hero_span+1} map={i_mobile_map+1} bento={i_bento_cmt+1} tvend={i_tv_end+1} footer={i_footer+1} thumb={i_zonethumb_start+1}-{i_zonethumb_end+1} chev={i_chev_import+1}')

# ── 1. content wrapper: add relative z-10 (above fixed photo bg) ──
lines[i_wrapper] = lines[i_wrapper].replace(
    'className="mx-auto w-full',
    'className="relative z-10 mx-auto w-full',
)

# ── 2. remove ZoneThumb (replaced by the rail) ──
del lines[i_zonethumb_start:i_zonethumb_end + 1]
# recompute indexes after deletion (everything after thumb shifts up)
shift = i_zonethumb_end + 1 - i_zonethumb_start
i_success_cmt -= shift; i_mobile_open -= shift; i_hero_span -= shift
i_mobile_map -= shift; i_bento_cmt -= shift; i_tv_end -= shift; i_footer -= shift

# ── 3. remove ChevronRight import ──
del lines[i_chev_import]
if i_success_cmt > i_chev_import: i_success_cmt -= 1
if i_mobile_open > i_chev_import: i_mobile_open -= 1
if i_hero_span > i_chev_import: i_hero_span -= 1
if i_mobile_map > i_chev_import: i_mobile_map -= 1
if i_bento_cmt > i_chev_import: i_bento_cmt -= 1
if i_tv_end > i_chev_import: i_tv_end -= 1
if i_footer > i_chev_import: i_footer -= 1

# ── 4. mobile wrapper md:hidden + fixed photo bg insertion ──
lines[i_success_cmt] = (
    '              {/* ═══ FOND PHOTO PLEIN ÉCRAN façon PORTAIL — photo de la pièce\n'
    '                  active (change au survol/focus des onglets) — md+ uniquement ═══ */}\n'
    '              <div className="hidden md:block" aria-hidden>\n'
    '                <div className="fixed inset-0 z-0">\n'
    '                  {activePhoto ? (\n'
    '                    // eslint-disable-next-line @next/next/no-img-element\n'
    '                    <img\n'
    '                      src={activePhoto}\n'
    '                      alt=""\n'
    '                      className="h-full w-full object-cover transition-opacity duration-700"\n'
    '                    />\n'
    '                  ) : (\n'
    '                    <div\n'
    '                      className="absolute inset-0"\n'
    '                      style={{\n'
    '                        background: `linear-gradient(160deg, ${activeAccent}2e 0%, rgba(20,16,32,0.92) 55%, #0a0712 100%)`,\n'
    '                      }}\n'
    '                    >\n'
    '                      <ActiveZoneIcon\n'
    '                        className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 opacity-30 min-[1400px]:h-32 min-[1400px]:w-32"\n'
    '                        style={{ color: activeAccent }}\n'
    '                      />\n'
    '                    </div>\n'
    '                  )}\n'
    '                  {/* Voiles de lisibilité (haut + bas + teinte accent) — comme le portail */}\n'
    '                  <div\n'
    '                    className="absolute inset-0"\n'
    '                    style={{\n'
    "                      background: 'linear-gradient(180deg, rgba(10,7,18,0.55) 0%, rgba(10,7,18,0.30) 40%, rgba(10,7,18,0.94) 100%)',\n"
    '                    }}\n'
    '                  />\n'
    '                  <div\n'
    '                    className="absolute inset-0"\n'
    '                    style={{ background: `radial-gradient(1200px 800px at 50% -10%, ${activeAccent}20, transparent 60%)` }}\n'
    '                  />\n'
    '                </div>\n'
    '              </div>\n'
    '\n'
    '              {/* ═══ MOBILE (<768px) ═══ */}\n'
)
lines[i_mobile_open] = lines[i_mobile_open].replace('min-[1400px]:hidden', 'md:hidden')

# ── 5. hero title: « Bienvenue chez X » ──
lines[i_hero_span] = lines[i_hero_span].replace(
    '{householdName}',
    'Bienvenue chez {householdName}',
)

# ── 6. mobile tiles: sorted zones ──
lines[i_mobile_map] = lines[i_mobile_map].replace('zones.map', 'sortedZones.map')

# ── 7. replace tablet bento + TV block by the md+ portal layout ──
md_section = '''                {/* ═══ TABLETTE + TV (≥768px) : design PORTAIL — rail d'onglets avec
                    images (zones triées : Entrée → Salon → Chambre → Cuisine → Bain…)
                    + panneau « Bienvenue chez … » posé sur la photo de la pièce ═══ */}
                <div className="hidden gap-5 md:flex min-[1400px]:gap-8">
                  {/* Rail des pièces = onglets avec images */}
                  <nav
                    className="flex w-[96px] shrink-0 flex-col gap-3 min-[1400px]:w-[132px]"
                    aria-label="Pièces de la maison"
                  >
                    <p className="px-1 text-[10px] font-bold uppercase tracking-[0.22em] text-white/40 min-[1400px]:text-xs">
                      Pièces
                    </p>
                    {sortedZones.length > 0 ? (
                      sortedZones.map((zone, i) => {
                        const photo = roomPhoto(zone.name);
                        const acc = accentOf(zone);
                        const Icon = ZONE_ICONS[zone.icon.toLowerCase()] || MapPin;
                        const active = i === Math.min(activeIdx, sortedZones.length - 1);
                        return (
                          <Link
                            key={zone.id}
                            href={`/scan/${zone.qrCode}`}
                            onMouseEnter={() => setActiveIdx(i)}
                            onFocus={() => setActiveIdx(i)}
                            className={`group overflow-hidden rounded-2xl border transition-all duration-300 ${
                              active
                                ? 'scale-[1.03]'
                                : 'border-white/[0.08] hover:border-white/[0.2]'
                            }`}
                            style={
                              active
                                ? { borderColor: acc, boxShadow: `0 0 26px ${acc}55` }
                                : undefined
                            }
                          >
                            <div className="relative aspect-square w-full">
                              {photo ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={photo}
                                  alt={zone.name}
                                  loading="lazy"
                                  className="absolute inset-0 h-full w-full object-cover"
                                />
                              ) : (
                                <div
                                  className="absolute inset-0 flex items-center justify-center"
                                  style={{ background: `linear-gradient(150deg, ${acc}40, rgba(20,16,32,0.92))` }}
                                >
                                  <Icon className="h-8 w-8" style={{ color: acc }} />
                                </div>
                              )}
                              <div
                                className="absolute inset-0"
                                style={{
                                  background:
                                    'linear-gradient(180deg, rgba(10,7,18,0.05) 30%, rgba(10,7,18,0.55) 100%)',
                                }}
                              />
                              <span className="absolute left-1.5 top-1 text-[10px] font-bold tracking-[0.14em] text-white/75">
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              {zone.interactionCount > 0 && (
                                <span
                                  className="absolute right-1.5 top-1 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                                  style={{ background: CORAL, boxShadow: `0 0 12px ${CORAL}66` }}
                                >
                                  {zone.interactionCount}
                                </span>
                              )}
                            </div>
                            <p className="truncate px-1.5 py-1.5 text-center text-[11px] font-semibold text-white min-[1400px]:text-[13.5px]">
                              {zone.name}
                            </p>
                          </Link>
                        );
                      })
                    ) : (
                      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
                        <MapPin className="mx-auto mb-2 h-6 w-6 text-white/25" />
                        <p className="text-[13px] text-white/55">Aucune zone</p>
                      </div>
                    )}
                  </nav>

                  {/* Panneau « Bienvenue chez … » (glassmorphism portail) */}
                  <div className="min-w-0 flex-1">
                    <motion.div
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.08, duration: 0.45 }}
                      className="rounded-3xl border border-white/[0.10] p-7 backdrop-blur-xl min-[1400px]:p-9"
                      style={{
                        background:
                          'linear-gradient(135deg, rgba(139,92,246,0.30), rgba(34,227,192,0.16))',
                      }}
                    >
                      <h2
                        className="text-[clamp(30px,4.5vw,52px)] font-bold leading-tight tracking-[-0.02em] text-white"
                        style={{
                          fontFamily: "'Playfair Display', Georgia, serif",
                          textShadow: '0 2px 18px rgba(0,0,0,0.45)',
                        }}
                      >
                        Bienvenue chez {householdName}
                      </h2>
                      <p className="mt-3 text-lg text-white/75 min-[1400px]:text-xl">
                        {weather ? (
                          <>
                            {weather.icon} {weather.temp}°C — {weather.condition} · Tout est en
                            ordre
                          </>
                        ) : (
                          'Tout est en ordre'
                        )}
                      </p>
                      <p className="mt-2 text-sm text-white/55 min-[1400px]:text-base">
                        Touchez une pièce à gauche pour l&apos;explorer — {sortedZones.length} zone
                        {sortedZones.length > 1 ? 's' : ''}
                      </p>
                    </motion.div>

                    <div className="mt-5 grid min-[1400px]:mt-7 min-[1400px]:grid-cols-2">
                      {/* WiFi de la maison — mot de passe révélé au clic */}
                      <div>{wifi && <WifiCard accent={TEAL} wifi={wifi} delay={0.14} />}</div>

                      {/* Famille à la maison (statuts de présence réels) */}
                      {family.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.18, duration: 0.4 }}
                          className="rounded-3xl border border-white/[0.08] bg-white/[0.05] p-5 backdrop-blur-xl min-[1400px]:p-6"
                        >
                          <div className="mb-4 flex items-center gap-2">
                            <Users className="h-6 w-6" style={{ color: TEAL }} />
                            <p className="text-[16px] font-semibold text-white/85">
                              Famille à la maison
                            </p>
                            {homeCount > 0 && (
                              <span
                                className="ml-auto rounded-full px-2.5 py-0.5 text-[13px] font-bold"
                                style={{ background: 'rgba(52,211,153,0.22)', color: '#6ee7b7' }}
                              >
                                {homeCount} présent{homeCount > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-5">
                            {family.map((m) => {
                              const st = STATUS_LABELS[m.status] || STATUS_LABELS.offline;
                              return (
                                <div key={m.name} className="flex flex-col items-center gap-1">
                                  <div className="relative">
                                    <div
                                      className="flex h-14 w-14 items-center justify-center rounded-full text-lg font-bold text-white"
                                      style={{
                                        background: `linear-gradient(140deg, ${m.avatarColor}, ${m.avatarColor}88)`,
                                        boxShadow: `0 0 14px ${m.avatarColor}55`,
                                      }}
                                    >
                                      {m.name.trim().charAt(0).toUpperCase() || '?'}
                                    </div>
                                    <span
                                      className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2"
                                      style={{ background: st.color, borderColor: '#0a0712' }}
                                    />
                                  </div>
                                  <p className="mt-0.5 max-w-[86px] truncate text-[14px] font-medium text-white/90">
                                    {m.name}
                                  </p>
                                  <p className="text-[12px]" style={{ color: st.color }}>
                                    {st.label}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </div>

                    <p className="mt-6 text-sm text-white/35 min-[1400px]:text-base">
                      Utilisez les flèches ← → de la télécommande pour naviguer, OK pour ouvrir
                      une pièce
                    </p>
                  </div>
                </div>
'''

# lines to remove: from i_bento_cmt up to and including i_tv_end (bento + its close + TV block)
new_lines = lines[:i_bento_cmt] + [md_section] + lines[i_tv_end + 1:]
shift2 = (i_tv_end + 1) - i_bento_cmt
i_footer2 = i_footer - shift2 if i_footer > i_bento_cmt else i_footer - 1  # footer was after removals

# ── 8. footer text ──
new_lines[i_footer2] = new_lines[i_footer2].replace(
    'Maellis — L&apos;Assistant Intelligent · Contrôle de la Maison',
    "Maellis — L&apos;Assistant Intelligent · Bienvenue chez {householdName}",
)
if "Bienvenue chez {householdName}" not in new_lines[i_footer2]:
    new_lines[i_footer2] = '                Maellis — L&apos;Assistant Intelligent · Bienvenue chez {householdName}\n'

p.write_text(''.join(new_lines))
print('OK —', len(''.join(new_lines).splitlines()), 'lines')
