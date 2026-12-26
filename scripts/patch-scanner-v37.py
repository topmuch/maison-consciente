# ═════════════════════════════════════════════════════════════════
# PATCH V37 — remplace le bloc scanner de mobile-v2.tsx (v36)
# par un décodage à la RÉSOLUTION NATIVE de la caméra.
# ═════════════════════════════════════════════════════════════════
NEW_EFFECT = r'''
  /* ══ CAMÉRA + SCANNER v37 — DÉCODAGE À LA RÉSOLUTION NATIVE ══
     HISTORIQUE DU BUG « OUVERTURE DE LA CAMÉRA » (v36, corrigé) :
     instanciation avant montage DOM, promesses sans plafond, retours
     silencieux → watchdogs complets (waitForRegion, plafonds 12/8/6 s,
     2 essais, libération forcée des pistes).
     CAUSE RACINE v37 « le scanner ne fonctionne plus » (décodage qui
     ne se produit JAMAIS alors que la caméra s'ouvre) : html5-qrcode
     plafonne son canvas de décodage à la taille CSS de l'élément
     ([&_video]:!w-full ≈ 350 px). Un code-barres EAN-13 tenu à distance
     normale (35-60 % de la frame) n'a plus que ≈1 px par module dans ce
     canvas → ZXing renvoie NotFoundException en boucle, sans jamais
     décoder. PREUVE Playwright : la MÊME frame vidéo décodée via
     scanFile (1:1) est reconnue instantanément, mais jamais via la
     boucle interne de html5-qrcode (canvas réduit).
     CORRECTION : caméra ouverte en NATIF (getUserMedia, mêmes watchdogs)
     et décodage 1:1 à la résolution VIDÉO native (640-1280 px) :
     1. BarcodeDetector (API native Chrome/Android, quasi instantané) ;
     2. repli ZXing via scanFileV2 sur une instance cachée (Safari/iOS,
        sans BarcodeDetector) — throttlé ~3 fps, canvas toBlob PNG.
     Toute la frame est scannée (le cadre visuel reste indicatif). ── */
  useEffect(() => {
    if (screen !== 'scanner' || scanMode !== 'scan') return;
    let disposed = false;
    let intervalId: number | null = null;
    let detector: { detect: (src: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>> } | null = null;
    let zxing: { scanFileV2: (f: File, b: boolean) => Promise<{ decodedText: string }> } | null = null;
    let zxingBroken = false;
    let zxingBusy = false;
    let lastZxingAt = 0;
    let decodeCount = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const myGen = ++camGenRef.current;
    setCamStatus('starting');
    setCamError('');
    setTorchOn(false);

    /* Plafonne une promesse — sans cela, getUserMedia/play peuvent
       rester suspendus indéfiniment (permission en attente…) */
    const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('CAM_TIMEOUT')), ms);
        p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
      });

    /* Attend que l'écran scanner soit monté dans le DOM — AnimatePresence
       mode="wait" retarde le montage (~0,28 s d'animation de sortie). */
    const waitForRegion = async (): Promise<HTMLElement> => {
      const deadline = Date.now() + 5000;
      while (!disposed) {
        const el = document.getElementById('shop-scan-region');
        if (el) return el;
        if (Date.now() > deadline) throw new Error('SCAN_REGION_TIMEOUT');
        await new Promise((r) => setTimeout(r, 120));
      }
      throw new Error('disposed');
    };

    /* Libération FORCÉE : pistes MediaStream arrêtées directement + DOM
       purgé — plus de caméra verrouillée par une instance zombie. */
    const cleanupCamera = (): void => {
      if (intervalId !== null) { clearInterval(intervalId); intervalId = null; }
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch { /* pas de flux */ }
      streamRef.current = null;
      const region = document.getElementById('shop-scan-region');
      if (region) region.innerHTML = '';
    };

    /* Messages d'erreur compréhensibles selon la vraie cause */
    const labelFor = (e: unknown): string => {
      const msg = e instanceof Error ? `${e.name ?? ''} ${e.message}` : String(e ?? '');
      if (/CAM_TIMEOUT/.test(msg)) return "La caméra met trop de temps à s'ouvrir — fermez les autres applications et réessayez";
      if (/SCAN_REGION_TIMEOUT/.test(msg)) return "Le scanner n'a pas pu s'initialiser sur cet écran — réessayez";
      if (/NotAllowedError|Permission/i.test(msg)) return 'Autorisation caméra refusée — autorisez la caméra pour ce site puis réessayez';
      if (/NotFoundError|DevicesNotFound|no camera|OverconstrainedError/i.test(msg)) return 'Aucune caméra détectée sur cet appareil';
      if (/NotReadableError|TrackStart|InUse|busy|CouldNotStartVideo/i.test(msg)) return 'Caméra utilisée par une autre application — fermez-la puis réessayez';
      if (/SecurityError|insecure|HTTPS|mediaDevices/i.test(msg)) return 'La caméra nécessite une connexion sécurisée (HTTPS)';
      return 'Caméra indisponible — utilisez la saisie manuelle ou une photo';
    };

    /* Ouvre la caméra en natif et affiche le flux dans #shop-scan-region */
    const openCamera = async (constraints: MediaTrackConstraints): Promise<void> => {
      const region = await waitForRegion();
      cleanupCamera();
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('SecurityError: mediaDevices indisponible (HTTPS requis)');
      }
      const stream = await withTimeout(
        navigator.mediaDevices.getUserMedia({ video: constraints, audio: false }),
        8000,
      );
      if (disposed) { stream.getTracks().forEach((t) => t.stop()); throw new Error('disposed'); }
      streamRef.current = stream;
      const video = document.createElement('video');
      video.id = 'shop-scan-video';
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      video.autoplay = true;
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.objectFit = 'cover';
      region.appendChild(video);
      video.srcObject = stream;
      /* la vidéo doit JOUER réellement (garde anti « cadre noir ») */
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          if (!video.paused && video.readyState >= 2) return resolve();
          const onPlaying = () => { video.removeEventListener('playing', onPlaying); resolve(); };
          video.addEventListener('playing', onPlaying);
          void video.play().catch((e) => { video.removeEventListener('playing', onPlaying); reject(e); });
        }),
        8000,
      );
      if (video.readyState < 2 || video.paused) {
        await video.play().catch(() => { /* certains navigateurs jouent tard */ });
      }
    };

    /* BarcodeDetector natif si disponible (Chrome/Android) */
    const initDetector = async (): Promise<void> => {
      try {
        const w = window as unknown as {
          BarcodeDetector?: { getSupportedFormats: () => Promise<string[]> } & (new (o: { formats: string[] }) => { detect: (s: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>> });
        };
        if (!w.BarcodeDetector) return;
        const supported = await w.BarcodeDetector.getSupportedFormats();
        const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix']
          .filter((f) => supported.includes(f));
        if (want.length === 0) return;
        detector = new w.BarcodeDetector({ formats: want });
      } catch { /* BarcodeDetector indisponible → repli ZXing */ }
    };

    /* Repli ZXing (Safari/iOS) : instance html5-qrcode cachée, jamais
       démarrée — scanFileV2 décode l'image PNG native 1:1. */
    const ensureZxing = async (): Promise<void> => {
      if (zxing || zxingBroken) return;
      try {
        const mod = await loadScannerModule();
        const hidden = document.createElement('div');
        hidden.id = 'shop-scan-zxing-hidden';
        hidden.style.display = 'none';
        document.body.appendChild(hidden);
        zxing = new mod.Html5Qrcode(hidden.id, { verbose: false }) as unknown as { scanFileV2: (f: File, b: boolean) => Promise<{ decodedText: string }> };
      } catch { zxingBroken = true; }
    };

    /* Boucle de décodage 1:1 — la frame VIDÉO entière à sa résolution
       native, jamais réduite à la taille CSS de l'écran. */
    const startDecodeLoop = (): void => {
      const video = document.getElementById('shop-scan-video') as HTMLVideoElement | null;
      if (!video) return;
      const emit = (text: string) => {
        /* garde de génération : ignore les décodages d'une session morte */
        if (camGenRef.current === myGen && !disposed) handleCodeRef.current(text);
      };
      const tick = (): void => {
        if (disposed || !streamRef.current || video.readyState < 2) return;
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;
        /* plafond 1280 px de large — au-delà, ZXing ralentit inutilement */
        const w = Math.min(vw, 1280);
        const h = Math.round((w * vh) / vw);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        try { ctx?.drawImage(video, 0, 0, w, h); } catch { return; }
        const now = Date.now();
        decodeCount += 1;
        if (process.env.NODE_ENV !== 'production' && (decodeCount === 1 || decodeCount % 120 === 0)) {
          console.debug('[Scanner] frames décodées:', decodeCount, canvas.width + '×' + canvas.height, detector ? 'BarcodeDetector' : 'ZXing');
        }
        /* voie 1 — BarcodeDetector natif */
        if (detector) {
          detector
            .detect(canvas)
            .then((codes) => { if (codes.length > 0) emit(codes[0].rawValue); })
            .catch(() => { /* frame sans code */ });
          return;
        }
        /* voie 2 — ZXing (scanFileV2) throttlé ~3 fps */
        if (zxing && !zxingBusy && now - lastZxingAt > 320) {
          lastZxingAt = now;
          zxingBusy = true;
          canvas.toBlob((blob) => {
            if (!blob || disposed) { zxingBusy = false; return; }
            const file = new File([blob], 'frame.png', { type: 'image/png' });
            zxing!.scanFileV2(file, false)
              .then((r) => emit(r.decodedText))
              .catch(() => { /* frame sans code */ })
              .finally(() => { zxingBusy = false; });
          }, 'image/png');
        }
      };
      intervalId = window.setInterval(tick, 150);
      void tick();
    };

    (async () => {
      try {
        try {
          /* 1er essai : caméra ARRIÈRE (contrainte souple) + haute
             résolution idéale — le décodage natif s'en nourrit */
          await openCamera({ facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } });
        } catch (firstErr) {
          if (disposed) return;
          /* 2e essai : caméra EXPLICITE via enumerateDevices (étiquettes
             « back / arrière / rear ») — certains appareils ne résolvent
             pas le facingMode */
          let constraints: MediaTrackConstraints = { facingMode: { exact: 'environment' } };
          try {
            const devices = await withTimeout(navigator.mediaDevices.enumerateDevices(), 6000);
            const back = devices.find(
              (d) => d.kind === 'videoinput' && /back|arriere|arrière|rear|environment|camera 2/i.test(d.label),
            );
            if (back) constraints = { deviceId: { exact: back.deviceId } };
          } catch { /* énumération impossible → facingMode strict */ }
          if (disposed) return;
          await new Promise((r) => setTimeout(r, 350)); /* laisse la caméra se libérer */
          if (disposed) return;
          await openCamera(constraints);
          void firstErr;
        }
        if (disposed || camGenRef.current !== myGen) return;
        await initDetector();
        if (!detector) await ensureZxing();
        if (disposed || camGenRef.current !== myGen) return;
        setCamStatus('running');
        startDecodeLoop();
      } catch (e) {
        /* AUCUN retour silencieux : tout échec → message précis +
           bouton « Réessayer » (garde de génération anti-écrasement) */
        if (disposed || camGenRef.current !== myGen) return;
        cleanupCamera();
        setCamError(labelFor(e));
        setCamStatus('denied');
      }
    })();

    return () => {
      disposed = true;
      cleanupCamera();
    };
  }, [screen, scanMode, scanRetryKey]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as unknown as MediaTrackConstraintSet] });
      setTorchOn((v) => !v);
    } catch {
      toast.error('Torche indisponible sur cet appareil');
    }
  };
'''

OLD_START_MARKER = '  /* ── Caméra html5-qrcode (v36 — ANTI-BLOCAGE DÉFINITIF).'
OLD_END_MARKER = "  }, [screen, scanMode, scanRetryKey]);\n\n  const toggleTorch = async () => {\n    const s = scannerRef.current;\n    if (!s) return;\n    try {\n      await s.applyVideoConstraints({ advanced: [{ torch: !torchOn } as unknown as MediaTrackConstraintSet] });\n      setTorchOn((v) => !v);\n    } catch {\n      toast.error('Torche indisponible sur cet appareil');\n    }\n  };\n"

with open('src/components/smart-shop/mobile-v2.tsx', 'r', encoding='utf-8') as f:
    src = f.read()

start = src.index(OLD_START_MARKER)
end = src.index(OLD_END_MARKER) + len(OLD_END_MARKER)
patched = src[:start] + NEW_EFFECT.strip('\n') + '\n' + src[end:]
with open('src/components/smart-shop/mobile-v2.tsx', 'w', encoding='utf-8') as f:
    f.write(patched)
print('PATCH OK — effet scanner remplacé')
