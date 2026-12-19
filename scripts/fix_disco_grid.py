#!/usr/bin/env python3
"""Clean duplicated discovery grid in portal-view.tsx (lines 1212-1308)."""
from pathlib import Path

p = Path('/home/z/my-project/src/components/scan/portal-view.tsx')
lines = p.read_text().splitlines(keepends=True)

# Sanity checks on 1-indexed boundaries
assert '.map((meal) => (' in lines[1211], lines[1211][:80]
assert ').length === 0 ? null : (' in lines[1257], lines[1257][:80]
assert lines[1258].lstrip().startswith('<div className="grid grid-cols-2'), lines[1258][:80]
assert lines[1307].rstrip() == '                              )}', repr(lines[1307])
assert lines[1308].lstrip().startswith('</motion.section>'), lines[1308][:80]

clean = '''                              {(discoResults ?? discovery).length > 0 && (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 min-[1400px]:grid-cols-4">
                                  {(discoResults ?? discovery).map((meal) => (
                                    <button
                                      key={meal.id}
                                      onClick={() => setDiscoMeal(meal)}
                                      className="group overflow-hidden rounded-2xl border border-white/10 bg-black/30 text-left transition-all duration-300 hover:border-white/25 hover:shadow-lg"
                                      style={{ boxShadow: `0 0 0 0 ${accent}` }}
                                    >
                                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/40">
                                        {meal.thumbnail ? (
                                          // eslint-disable-next-line @next/next/no-img-element
                                          <img
                                            src={meal.thumbnail}
                                            alt={meal.title}
                                            loading="lazy"
                                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                          />
                                        ) : (
                                          <div
                                            className="absolute inset-0 flex items-center justify-center text-3xl"
                                            style={{ background: `linear-gradient(135deg, ${accent}33, rgba(0,0,0,0.5))` }}
                                          >
                                            🍽️
                                          </div>
                                        )}
                                        <span
                                          className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold"
                                          style={{ background: `${accent}e6`, color: '#0a0712' }}
                                        >
                                          {meal.category || 'Plat du monde'}
                                        </span>
                                      </div>
                                      <div className="p-2.5">
                                        <p className="line-clamp-2 min-h-[2.4em] text-xs font-semibold leading-snug text-white">
                                          {meal.title}
                                        </p>
                                        <p className="mt-1 flex items-center gap-1.5 text-[10px] text-white/45">
                                          {meal.area && <span>📍 {meal.area}</span>}
                                          <span
                                            className="rounded-full px-1.5 py-0.5 font-semibold"
                                            style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.65)' }}
                                          >
                                            {meal.estimatedDifficulty}
                                          </span>
                                        </p>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
'''

new = lines[:1211] + [clean] + lines[1308:]
p.write_text(''.join(new))
print('OK —', len(''.join(new).splitlines()), 'lines')
