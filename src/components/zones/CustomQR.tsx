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
  /** Image personnalisée au centre du QR (data URL du fichier choisi par le foyer) */
  logoUrl?: string | null;
  /** URL cible personnalisée (ex. /shop pour le QR SmartShop) —
      par défaut : /scan/<qrCode> */
  customUrl?: string;
}

/* ═══════════════════════════════════════════════════════════════
   QR CODE PERSONNALISÉ — logo central personnalisé (image du foyer)
   ou logo "MC" par défaut

   IMPORTANT (scannabilité) : le QR utilise TOUJOURS le standard
   modules sombres sur fond blanc. Les QR inversés (clairs sur
   sombre) ne sont pas reconnus par une majorité d'appareils photo.
   Le logo central couvre ~15% du code — toléré par le niveau H
   (30% de correction d'erreur).
   Export PNG haute résolution (960px) prêt pour l'impression.
   ═══════════════════════════════════════════════════════════════ */

/* Logo par défaut : cercle accent + texte "MC" */
function drawMcLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  ctx.fillStyle = '#04201c';
  ctx.font = `bold ${Math.round(radius * 1.1)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MC', x, y + 1);
}

export function CustomQR({ zoneName, qrCode, size = 280, color = '#00e5d0', showExport = true, logoUrl, customUrl }: CustomQRProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const qrRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const { speak } = useVoiceResponse();

  const scanUrl = customUrl ?? (typeof window !== 'undefined'
    ? `${window.location.origin}/scan/${qrCode}`
    : `/scan/${qrCode}`);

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

      // Image centrale personnalisée ou logo "MC" (toléré par la correction d'erreur niveau H)
      const logoSize = Math.round(exportSize * 0.2);
      const logoX = canvasSize / 2;
      const logoY = canvasSize / 2;
      const logoRadius = logoSize / 2;

      // Anneau blanc autour du logo pour détacher le code
      ctx.beginPath();
      ctx.arc(logoX, logoY, logoRadius + 10, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      if (logoUrl) {
        // Vraie image du foyer : chargée puis découpée en cercle (cover)
        try {
          const logoImg = new Image();
          await new Promise<void>((resolve, reject) => {
            logoImg.onload = () => resolve();
            logoImg.onerror = () => reject(new Error('logo'));
            logoImg.src = logoUrl;
          });
          ctx.save();
          ctx.beginPath();
          ctx.arc(logoX, logoY, logoRadius, 0, Math.PI * 2);
          ctx.clip();
          const ratio = Math.max(
            (logoRadius * 2) / logoImg.width,
            (logoRadius * 2) / logoImg.height,
          );
          const w = logoImg.width * ratio;
          const h = logoImg.height * ratio;
          ctx.drawImage(logoImg, logoX - w / 2, logoY - h / 2, w, h);
          ctx.restore();
        } catch {
          drawMcLogo(ctx, logoX, logoY, logoRadius, color);
        }
      } else {
        drawMcLogo(ctx, logoX, logoY, logoRadius, color);
      }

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
  }, [qrCode, zoneName, color, logoUrl, speak]);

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

        {/* Logo central — image personnalisée du foyer ou "MC" par défaut */}
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          style={{ padding: '28px' }}
        >
          {logoUrl ? (
             
            <img
              src={logoUrl}
              alt={`Logo ${zoneName}`}
              className="rounded-full object-cover"
              style={{
                width: `${Math.round(size * 0.2)}px`,
                height: `${Math.round(size * 0.2)}px`,
                border: '4px solid #ffffff',
                boxShadow: `0 0 12px ${color}40`,
              }}
            />
          ) : (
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
          )}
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
