#!/usr/bin/env python3
"""Génère /tmp/qr-test/ean-barcode.y4m — flux caméra factice Chromium
avec un EAN-13 STANDARD (python-barcode, decodeur-validated).

Pipeline : python-barcode → PNG → PIL (placement 640x480, NEAREST)
→ frames YUV420 raw écrites en y4m. Taille du code ≈ 205 px de large
pour tenir dans la zone de scan qrbox 250x150 du scanner SmartShop.
"""
import subprocess
import sys

import barcode
from barcode.writer import ImageWriter
from PIL import Image

EAN = '3017620422003'  # Nutella
OUT = '/tmp/qr-test/ean-barcode.y4m'
W, H, FPS, FRAMES = 640, 480, 25, 125  # 5 s


def build_frame() -> Image.Image:
    """Frame grise 640x480 avec le code-barres centré (bord blanc)."""
    bc = barcode.get('ean13', EAN, writer=ImageWriter())
    tmp = '/tmp/qr-test/_ean'
    bc.save(tmp)  # _ean.png (523x280 avec marges)
    code = Image.open(tmp + '.png').convert('L')
    # réduit le code pour qu'il tienne dans la qrbox 250 px de large
    target_w = 210
    ratio = target_w / code.width
    code = code.resize((target_w, int(code.height * ratio)), Image.NEAREST)
    frame = Image.new('L', (W, H), 230)  # fond clair
    x = (W - code.width) // 2
    y = (H - code.height) // 2
    frame.paste(code, (x, y))
    return frame


def main():
    frame = build_frame()
    with open(OUT, 'wb') as f:
        f.write(f'YUV4MPEG2 W{W} H{H} F{FPS}:1 Ip A1:1 C420jpeg\n'.encode())
        for _ in range(FRAMES):
            f.write(b'FRAME\n')
            raw = frame.tobytes()
            f.write(raw)
            f.write(bytes([128]) * (W // 2) * (H // 2))
            f.write(bytes([128]) * (W // 2) * (H // 2))
    # PNG de contrôle
    frame.save('/tmp/qr-test/ean-frame.png')
    print(f'OK {OUT} — {FRAMES} frames @ {FPS} fps — EAN {EAN}')


if __name__ == '__main__':
    sys.exit(main())
