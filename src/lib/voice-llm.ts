/* ═══════════════════════════════════════════════════════════════
   MAELLIS — Couche LLM pour le NLU vocal (Prompt 3)

   Chaîne de providers :
     1. OpenRouter  (clé OPENROUTER_API_KEY ou ApiConfig "openrouter")
     2. SDK interne (z-ai-web-dev-sdk — backend sandbox)
     3. null → le routeur regex + réponses d'apprentissage prennent le relais

   Sortie normalisée : { intent, action, parameters, response }
   ═══════════════════════════════════════════════════════════════ */

import { DEFAULT_ASSISTANT_NAME, getAssistantName, personalizeText } from '@/lib/assistant-name';

export interface LLMInterpretation {
  intent: string;
  action?: string;
  parameters?: Record<string, string | number>;
  response: string;
  engine: 'openrouter' | 'interne';
}

const SUPPORTED_INTENTS = [
  'play_music', 'play_playlist', 'play_movie', 'pause', 'stop', 'next', 'prev',
  'volume', 'resume', 'seek', 'shuffle', 'soundscape', 'family_status', 'family_where',
  'menu_today', 'weather', 'news', 'joke', 'quote', 'recipe', 'timer', 'help',
  'greeting', 'goodbye', 'unknown',
] as const;

const SYSTEM_PROMPT = `Tu es Maellis (Amina), un assistant domestique. Réponds UNIQUEMENT en JSON valide, sans texte autour :
{ "intent": "<un des intents listés>", "action": "<action courte>", "parameters": { ... }, "response": "<réponse vocale courte en français, ton doux>" }

Intents disponibles :
- play_music (parameters: { genre?, title?, context? })
- play_playlist (parameters: { playlistName })
- play_movie (parameters: { title? })
- pause, stop, next, prev, resume, shuffle
- volume (parameters: { level: 0-100 })
- seek (parameters: { direction: "forward"|"back"|"restart", seconds: nombre })
- soundscape (parameters: { name })  — ambiance sonore (pluie, forêt, mer)
- family_status — qui est à la maison
- family_where (parameters: { memberName }) — où est un membre ; memberName = le nom du membre tel que prononcé (1-3 mots)
- menu_today — qu'est-ce qu'on mange
- query_knowledge — toute question sur la Base de Connaissances : famille (allergies, école, téléphone, préférences d'un membre), contacts (plombier, médecin, voisin…), règles de la maison, Q/R personnalisées, préférences générales
- weather, news, joke, quote, recipe (parameters: { query? }), timer (parameters: { seconds })
- greeting, goodbye, help
- unknown — si la commande ne concerne pas la maison

Règles :
- La liste des membres avec leur présence réelle est fournie dans le contexte maison (champ "family") — pour family_status et family_where, réponds avec les VRAIES positions de ce contexte, n'invente jamais.
- Une BASE DE CONNAISSANCES (champ "connaissances") est fournie dans le contexte : famille, règles, contacts, Q/R, préférences. Pour query_knowledge, réponds STRICTEMENT avec ces données réelles — n'invente JAMAIS un nom, un numéro ou une information absente ; si l'information n'y est pas, dis « Je n'ai pas cette information, le propriétaire peut l'ajouter dans la Base de Connaissances ».
- Si la commande est ambigüe, demande une clarification courte dans "response" avec intent "unknown".
- "response" doit être une phrase courte (1-2 phrases) prête à être lue à voix haute.
- N'invente pas d'intent hors de la liste.`;

interface OpenRouterChoice {
  message?: { content?: string };
}

async function callOpenRouter(
  text: string,
  context: Record<string, unknown>,
  systemPrompt: string
): Promise<LLMInterpretation | null> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return null;
  const model = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3-8b-instruct:free';

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://maellis.app',
        'X-Title': 'Maellis Voice',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 220,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `Contexte de la maison : ${JSON.stringify(context)}\nCommande : "${text}"`,
          },
        ],
      }),
      signal: controller.signal,
    });

    clearTimeout(timeout);
    if (!res.ok) return null;

    const data = (await res.json()) as { choices?: OpenRouterChoice[] };
    const content = data.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as Partial<LLMInterpretation> & {
      parameters?: Record<string, string | number>;
    };
    if (!parsed.intent || !SUPPORTED_INTENTS.includes(parsed.intent as never)) return null;

    return {
      intent: parsed.intent,
      action: parsed.action,
      parameters: parsed.parameters ?? {},
      response: (parsed.response || '').slice(0, 300) || 'Entendu !',
      engine: 'openrouter',
    };
  } catch {
    // OpenRouter indisponible → provider suivant
    return null;
  }
}

async function callInternalSDK(
  text: string,
  context: Record<string, unknown>,
  systemPrompt: string
): Promise<LLMInterpretation | null> {
  try {
    const ZAI = (await import('z-ai-web-dev-sdk')).default;
    const zai = await ZAI.create();

    const completion = await zai.chat.completions.create({
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Contexte de la maison : ${JSON.stringify(context)}\nCommande : "${text}"`,
        },
      ],
      thinking: { type: 'disabled' },
    });

    const content = completion.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as Partial<LLMInterpretation> & {
      parameters?: Record<string, string | number>;
    };
    if (!parsed.intent || !SUPPORTED_INTENTS.includes(parsed.intent as never)) return null;

    return {
      intent: parsed.intent,
      action: parsed.action,
      parameters: parsed.parameters ?? {},
      response: (parsed.response || '').slice(0, 300) || 'Entendu !',
      engine: 'interne',
    };
  } catch {
    return null;
  }
}

/**
 * Prompt système personnalisé : le nom de l'assistant du foyer (ex. « Amina »)
 * remplace la marque codée en dur, dans le prompt ET dans les réponses vocales.
 */
async function buildSystemPrompt(context: Record<string, unknown>): Promise<string> {
  let name = '';
  if (typeof context.assistantName === 'string' && context.assistantName.trim()) {
    name = context.assistantName.trim();
  } else if (typeof context.householdId === 'string' && context.householdId) {
    name = await getAssistantName(context.householdId);
  }
  return personalizeText(SYSTEM_PROMPT, name || DEFAULT_ASSISTANT_NAME);
}

/**
 * Interprétation libre d'une commande vocale par LLM.
 * Retourne null si aucun provider n'est disponible ou si le résultat est inexploitable.
 * Le contexte peut contenir householdId ou assistantName pour personnaliser l'identité.
 */
export async function interpretWithLLM(
  text: string,
  context: Record<string, unknown> = {}
): Promise<LLMInterpretation | null> {
  const systemPrompt = await buildSystemPrompt(context);

  // 1. OpenRouter (si clé configurée)
  const viaOpenRouter = await callOpenRouter(text, context, systemPrompt);
  if (viaOpenRouter) return viaOpenRouter;

  // 2. SDK interne
  const viaInternal = await callInternalSDK(text, context, systemPrompt);
  if (viaInternal) return viaInternal;

  return null;
}

/** Indique si le LLM libre est activable (au moins un provider configuré). */
export function isLLMConfigured(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}
