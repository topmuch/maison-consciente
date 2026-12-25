/**
 * TÂCHE ID 2 — Génération des 4 images photoréalistes pour l'écran d'accueil
 * du module SmartShop (PWA Maellis).
 *
 * Outil : z-ai-web-dev-sdk (backend only), taille 1024x1024, sortie PNG.
 * Sortie : /home/z/my-project/public/smartshop/{courses,scanner,historique,favoris}.png
 *
 * Exécution : cd /home/z/my-project && bun run scripts/gen-smartshop-images.ts
 */

import ZAI from 'z-ai-web-dev-sdk';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const OUTPUT_DIR = '/home/z/my-project/public/smartshop';
const SIZE = '1024x1024' as const;
const MIN_BYTES = 20 * 1024; // 20 Ko

interface ImageSpec {
  filename: string;
  prompt: string;
  retryPrompt: string; // prompt légèrement reformulé pour la 2e tentative
}

const IMAGES: ImageSpec[] = [
  {
    filename: 'courses.png',
    prompt:
      'Overhead editorial photo of a woven African market shopping basket filled with fresh produce: ripe tomatoes, mangoes, okra, a bag of rice, bottle of palm oil, on a beige linen cloth, soft warm natural light, photorealistic, no text',
    retryPrompt:
      'Photorealistic overhead shot of a handwoven African market basket overflowing with fresh groceries: red tomatoes, yellow mangoes, green okra, a sack of rice, a glass bottle of golden palm oil, arranged on cream beige linen fabric, warm soft daylight, editorial food photography, high quality, detailed',
  },
  {
    filename: 'scanner.png',
    prompt:
      'Close-up photo of a hand holding a smartphone scanning a barcode on a grocery product in a bright modern supermarket aisle, shallow depth of field, warm natural light, photorealistic, no text',
    retryPrompt:
      'Photorealistic close-up of a hand holding a modern smartphone pointing its camera at a barcode on a grocery package on a supermarket shelf, blurred colorful store aisle background, shallow depth of field, soft warm natural lighting, editorial photography, high quality, detailed',
  },
  {
    filename: 'historique.png',
    prompt:
      'A long paper receipt on a light marble kitchen counter next to a small basket of fresh bread and fruit, warm morning sunlight, beige and cream tones, editorial photography, photorealistic, no text',
    retryPrompt:
      'Photorealistic still life of a long printed paper receipt lying on a light beige marble kitchen countertop beside a small woven basket with fresh bread rolls and fruit, golden morning sunlight streaming in, cream and warm beige tones, editorial food photography, high quality, detailed',
  },
  {
    filename: 'favoris.png',
    prompt:
      'Top view flat lay of pantry staples neatly arranged on a beige background: rice in a bowl, cooking oil bottle, fresh tomatoes, onions, spices in small bowls, peanuts, soft shadows, warm minimal food photography, photorealistic, no text',
    retryPrompt:
      'Photorealistic top-down flat lay of pantry essentials neatly organized on a warm beige surface: white rice in a ceramic bowl, golden cooking oil in a glass bottle, ripe red tomatoes, brown onions, colorful spices in small bowls, scattered peanuts, soft natural shadows, warm minimalist food photography, high quality, detailed',
  },
];

interface GenerationResult {
  filename: string;
  ok: boolean;
  bytes: number;
  attempts: number;
  error?: string;
}

async function generateOnce(
  zai: Awaited<ReturnType<typeof ZAI.create>>,
  prompt: string,
  outputPath: string
): Promise<number> {
  const response = await zai.images.generations.create({
    prompt,
    size: SIZE,
  });

  if (!response?.data?.[0]?.base64) {
    throw new Error('Réponse invalide de l\'API de génération d\'images (base64 manquant)');
  }

  const raw = Buffer.from(response.data[0].base64, 'base64');
  if (raw.length === 0) {
    throw new Error('Buffer d\'image vide');
  }

  // Le SDK renvoie du JPEG : on ré-encode en PNG réel avant écriture.
  const pngBuffer = await sharp(raw).png({ compressionLevel: 9 }).toBuffer();
  fs.writeFileSync(outputPath, pngBuffer);
  return pngBuffer.length;
}

async function generateImage(
  zai: Awaited<ReturnType<typeof ZAI.create>>,
  spec: ImageSpec
): Promise<GenerationResult> {
  const outputPath = path.join(OUTPUT_DIR, spec.filename);
  let lastError = '';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const prompt = attempt === 1 ? spec.prompt : spec.retryPrompt;
    try {
      console.log(`→ [${spec.filename}] tentative ${attempt}...`);
      const bytes = await generateOnce(zai, prompt, outputPath);
      if (bytes < MIN_BYTES) {
        throw new Error(`Fichier trop petit (${bytes} octets < ${MIN_BYTES})`);
      }
      console.log(`✓ [${spec.filename}] OK (${(bytes / 1024).toFixed(1)} Ko)`);
      return { filename: spec.filename, ok: true, bytes, attempts: attempt };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.error(`✗ [${spec.filename}] tentative ${attempt} échouée: ${lastError}`);
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }

  return { filename: spec.filename, ok: false, bytes: 0, attempts: 2, error: lastError };
}

async function main() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  console.log(`Génération de ${IMAGES.length} images SmartShop en ${SIZE}...`);
  const zai = await ZAI.create();

  const results: GenerationResult[] = [];
  for (const spec of IMAGES) {
    results.push(await generateImage(zai, spec));
  }

  const failures = results.filter((r) => !r.ok);
  console.log('\n--- RÉSUMÉ ---');
  for (const r of results) {
    const ko = (r.bytes / 1024).toFixed(1);
    console.log(`${r.ok ? '✓' : '✗'} ${path.join(OUTPUT_DIR, r.filename)} — ${ko} Ko (tentatives: ${r.attempts})${r.error ? ` — erreur: ${r.error}` : ''}`);
  }

  if (failures.length > 0) {
    throw new Error(`${failures.length} image(s) en échec après retry : ${failures.map((f) => f.filename).join(', ')}`);
  }
}

main().catch((error) => {
  console.error('ÉCHEC DU SCRIPT:', error);
  process.exit(1);
});
