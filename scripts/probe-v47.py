#!/usr/bin/env python3
"""Probe rapide — console errors + état du portail /scan/salon-v47."""
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time
import urllib.request

REPO = '/home/z/my-project/work/maison-consciente'
DB = f'{REPO}/prisma/dev-v47.db'
BASE = 'http://127.0.0.1:3100'

server = subprocess.Popen(
    ['node', f'{REPO}/.next/standalone/work/maison-consciente/server.js'],
    env=dict(os.environ, DATABASE_URL=f'file:{DB}', PORT='3100',
             HOSTNAME='127.0.0.1', NODE_ENV='production'),
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(40):
        time.sleep(0.5)
        try:
            urllib.request.urlopen(f'{BASE}/api/health', timeout=5)
            break
        except OSError:
            continue
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': 1280, 'height': 900})
        errors = []
        page.on('console', lambda m: errors.append(f'[{m.type}] {m.text[:220]}') if m.type in ('error', 'warning') else None)
        page.on('pageerror', lambda e: errors.append(f'[pageerror] {str(e)[:300]}'))
        page.goto(f'{BASE}/scan/salon-v47?slide=5', wait_until='networkidle', timeout=45000)
        time.sleep(4)
        info = page.evaluate("""() => ({
            hasSlideshow: !!document.querySelector('[data-zone-slideshow]'),
            bodyStart: document.body.innerText.slice(0, 200),
            rootChildren: document.getElementById('__next')?.children.length ?? document.body.children.length,
        })""")
        print(json.dumps(info, ensure_ascii=False, indent=1))
        print('── console/page errors ──')
        for e in errors[:12]:
            print(e)
        browser.close()
finally:
    server.send_signal(signal.SIGTERM)
