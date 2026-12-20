"use client";

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — useBarcodeScanner Hook
   Scan de code-barres via la caméra avec html5-qrcode.
   Lookup automatique via OpenFoodFacts API.
   ═══════════════════════════════════════════════════════ */

import { useEffect, useState, useRef, useCallback } from "react";

export interface BarcodeScanResult {
  code: string;
  productName: string | null;
  brand: string | null;
  imageUrl: string | null;
  category: string | null;
}

interface UseBarcodeScannerOptions {
  fps?: number;
  qrbox?: number;
  autoFocus?: boolean;
}

export function useBarcodeScanner(
  onScan: (result: BarcodeScanResult) => void,
  options: UseBarcodeScannerOptions = {}
) {
  const { fps = 10, qrbox = 250, autoFocus = true } = options;
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scannerRef = useRef<unknown>(null);
  const containerRef = useRef<string>("barcode-scanner-" + Math.random().toString(36).slice(2, 8));
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const startScanning = useCallback(async () => {
    setIsScanning(true);
    setError(null);

    try {
      // ── Pré-vérifications (avant html5-qrcode) pour des erreurs lisibles ──
      // 1. Contexte sécurisé : getUserMedia n'existe que sur HTTPS / localhost.
      //    Sur du HTTP simple, navigator.mediaDevices est undefined et
      //    html5-qrcode échoue avec une erreur générique.
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          window.isSecureContext
            ? "La caméra n'est pas disponible dans ce navigateur."
            : "La caméra nécessite une connexion sécurisée (HTTPS ou localhost)."
        );
      }
      // 2. Permission caméra : distingue un refus définitif d'un problème
      //    matériel, avant même de monter le scanner.
      if (navigator.permissions?.query) {
        try {
          const status = await navigator.permissions.query({ name: "camera" as PermissionName });
          if (status.state === "denied") {
            throw new Error(
              "Caméra refusée — autorisez-la dans les réglages du navigateur puis réessayez."
            );
          }
        } catch (permErr) {
          // Safari / navigateurs sans query('camera') : on continue, getUserMedia
          // déclenchera la demande de permission naturelle.
          if (permErr instanceof Error && permErr.message.includes("refusée")) throw permErr;
        }
      }

      // Dynamic import to avoid SSR issues
      const { Html5Qrcode } = await import("html5-qrcode");

      const scanner = new Html5Qrcode(containerRef.current);
      scannerRef.current = scanner;

      const config = {
        fps,
        qrbox: { width: qrbox, height: qrbox / 2 },
        aspectRatio: 1.5,
        formatsToSupport: [
          0, // QR_CODE
          2, // EAN_13
          1, // EAN_8
          3, // UPC_A
          4, // UPC_E
          6, // CODE_128
          7, // CODE_39
        ],
      };

      await scanner.start(
        { facingMode: "environment" },
        config,
        async (decodedText) => {
          // Stop scanning after first successful read
          try {
            await scanner.stop();
            scanner.clear();
          } catch {
            // Ignore cleanup errors
          }
          setIsScanning(false);

          // Lookup in OpenFoodFacts
          let productName: string | null = null;
          let brand: string | null = null;
          let imageUrl: string | null = null;
          let category: string | null = null;

          try {
            const res = await fetch(
              `https://world.openfoodfacts.org/api/v0/product/${decodedText}.json`
            );
            if (res.ok) {
              const data = await res.json();
              if (data.status === 1 && data.product) {
                productName = data.product.product_name || data.product.product_name_fr || null;
                brand = data.product.brands || null;
                imageUrl = data.product.image_small_url || data.product.image_url || null;
                category = data.product.categories_tags?.[0] || null;
              }
            }
          } catch {
            // OpenFoodFacts lookup failed — continue with just the code
          }

          onScanRef.current({
            code: decodedText,
            productName,
            brand,
            imageUrl,
            category,
          });
        },
        () => {
          // Ignore scanning errors (no QR code found in frame)
        }
      );
    } catch (err) {
      console.error("Barcode scanner error:", err);
      // html5-qrcode lève beaucoup d'erreurs « string » brutes — on les mappe
      // vers des messages compréhensibles, avec la cause réelle quand possible.
      const raw =
        err instanceof DOMException || err instanceof Error
          ? err.message
          : typeof err === "string"
            ? err
            : "";
      const lower = raw.toLowerCase();
      let message: string;
      if (lower.includes("notallowed") || lower.includes("permission") || lower.includes("denied")) {
        message =
          "Accès caméra refusé — autorisez la caméra pour ce site dans les réglages du navigateur.";
      } else if (lower.includes("notfound") || lower.includes("no camera") || lower.includes("device")) {
        message = "Aucune caméra détectée sur cet appareil.";
      } else if (lower.includes("notreadable") || lower.includes("track")) {
        message = "La caméra est déjà utilisée par une autre application.";
      } else if (raw) {
        message = raw;
      } else {
        message = "Impossible d'accéder à la caméra. Vérifiez les permissions de la caméra.";
      }
      setError(message);
      setIsScanning(false);
      // Libère toute instance partiellement démarrée pour que « Réessayer »
      // recrée un scanner propre (sinon double instance sur le même élément).
      scannerRef.current = null;
    }
  }, [fps, qrbox]);

  const stopScanning = useCallback(async () => {
    if (scannerRef.current) {
      try {
        const scanner = scannerRef.current as { stop: () => Promise<void>; clear: () => void };
        await scanner.stop();
        scanner.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setIsScanning(false);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        try {
          const scanner = scannerRef.current as { stop: () => Promise<void>; clear: () => void };
          scanner.stop().catch(() => {});
          scanner.clear();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  return {
    containerId: containerRef.current,
    isScanning,
    error,
    startScanning,
    stopScanning,
  };
}
