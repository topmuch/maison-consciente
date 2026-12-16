'use client';

import { useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Download, Loader2 } from 'lucide-react';
import QRCode from 'react-qr-code';
import { useVoiceResponse } from '@/hooks/useVoiceResponse';

interface CustomQRProps {
  zoneName: string;
  qrCode: string;
  size?: number;
  color?: string; // accent color (logo + bordure)
  showExport?: boolean;
}

/* ═══════════════════════════════════════════════════════════════
   QR CODE PERSONNALISÉ — avec logo "MC" central

   IMPORTANT (scannabilité) : le QR utilise TOUJOURS le standard
   modules sombres sur fond blanc. Les QR inversés (clairs sur
   sombre) ne sont pas reconnus par une majorité d'appareils photo.
   Le logo central couvre ~15% du code — toléré par le niveau H
   (30% de correction d'erreur).
   Export PNG haute résolution (960px) prêt pour l'impression.
   ═══════════════════════════════════════════════════════════════ */

export function CustomQR({ zoneName, qrCode, size = 280, color = '#00e5d0', showExport = true }: CustomQRProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const qrRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const { speak } = useVoiceResponse();

  const scanUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/scan/${qrCode}`
    : `/scan/${qrCode}`;

  const exportPNG = useCallback(async () => {
    setExporting(true);
    try {
      const qrDiv = qrRef.current;
      if (!qrDiv) return;

      const svgEl = qrDiv.querySelector('svg');
      if (!svgEl) return;

      const svgData = new XMLSerializer().serializeToString(svgEl);

      // Haute résolution pour l'impression (960px)
      const exportSize = 960;
      const quietZone = Math.round(exportSize * 0.08);
      const canvasSize = exportSize + quietZone * 2;
      const canvas = canvasRef.current;
      if (!canvas) return;

      canvas.width = canvasSize;
      canvas.height = canvasSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Fond blanc standard — indispensable pour la lecture par les téléphones
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasSize, canvasSize);

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
      });
      ctx.drawImage(img, quietZone, quietZone, exportSize, exportSize);

      // Logo central "MC" (toléré par la correction d'erreur niveau H)
      const logoSize = Math.round(exportSize * 0.2);
      const logoX = canvasSize / 2;
      const logoY = canvasSize / 2;

      // Anneau blanc autour du logo pour détacher le code
      ctx.beginPath();
      ctx.arc(logoX, logoY, logoSize / 2 + 10, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Logo accent
      ctx.beginPath();
      ctx.arc(logoX, logoY, logoSize / 2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      // Texte "MC"
      ctx.fillStyle = '#04201c';
      ctx.font = `bold ${Math.round(logoSize * 0.5)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MC', logoX, logoY + 1);

      // Download
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `qr-${qrCode}.png`;
      a.click();

      speak(`QR Code de ${zoneName} exporté avec succès`);
    } catch {
      // silent fallback
    } finally {
      setExporting(false);
    }
  }, [qrCode, zoneName, color, speak]);

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative">
        {/* QR standard : modules sombres sur fond blanc (scannable partout) */}
        <motion.div
          ref={qrRef}
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 20 }}
          className="rounded-2xl overflow-hidden shadow-lg"
          style={{ border: `3px solid ${color}` }}
        >
          <QRCode
            value={scanUrl}
            size={size}
            bgColor="#ffffff"
            fgColor="#04201c"
            level="H"
          />
        </motion.div>

        {/* Logo central */}
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ padding: '28px' }}
        >
          <div
            className="flex items-center justify-center rounded-full"
            style={{
              width: `${Math.round(size * 0.2)}px`,
              height: `${Math.round(size * 0.2)}px`,
              backgroundColor: color,
              border: '4px solid #ffffff',
              boxShadow: `0 0 12px ${color}40`,
            }}
          >
            <span
              className="font-bold"
              style={{
                color: '#04201c',
                fontSize: `${Math.round(size * 0.11)}px`,
                lineHeight: 1,
              }}
            >
              MC
            </span>
          </div>
        </div>
      </div>

      {/* Hidden canvas for export */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Zone name + URL */}
      <div className="text-center">
        <p className="text-sm font-serif font-semibold text-[#e2e8f0]">{zoneName}</p>
        <p className="mt-0.5 max-w-[220px] truncate text-[10px] text-[#64748b]">{scanUrl}</p>
      </div>

      {/* Export button */}
      {showExport && (
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={exportPNG}
          disabled={exporting}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-gold text-[#04201c] text-sm font-semibold shadow-[0_0_16px_var(--accent-primary-glow)] hover:shadow-[0_0_24px_var(--accent-primary-glow)] transition-all duration-400 disabled:opacity-50"
        >
          {exporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Télécharger PNG (impression)
        </motion.button>
      )}
    </div>
  );
}
