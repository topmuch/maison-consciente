#!/usr/bin/env python3
"""Splice settings page: remove moved-out module cards, dedupe SETTINGS_LINKS."""
from pathlib import Path

p = Path('/home/z/my-project/maison-consciente/src/app/dashboard/settings/page.tsx')
lines = p.read_text().splitlines(keepends=True)

# 1-indexed boundaries (verified by reading the file)
KEEP_HEAD = lines[:60]          # 1-60 : header + imports + interfaces + SETTINGS_LINKS (Module maison + Voix)
EXTRA_LINKS = lines[420:441]    # 421-441 : entrées Santé / Connaissances / Activités
KEEP_TAIL = lines[443:]         # 444-end : fadeUp + SettingsPage

out = []
out.extend(KEEP_HEAD)
out.append('\n')  # close the Voix entry
out.extend(EXTRA_LINKS)
out.append('];\n\n')
# fadeUp (444) starts KEEP_TAIL; drop the two module render call-sites (547-552 old numbering)
tail = ''.join(KEEP_TAIL)
for junk in (
    '      {/* Module maison : WiFi + ville (météo exacte) */}\n'
    '      <HouseholdModulesCard />\n'
    '\n'
    '      {/* Module Menu de la semaine (QR Cuisine) */}\n'
    '      <HouseholdMenuCard />\n'
    '\n',
):
    if junk in tail:
        tail = tail.replace(junk, '')
out.append(tail)

p.write_text(''.join(out))
print('OK —', len(''.join(out).splitlines()), 'lines')
