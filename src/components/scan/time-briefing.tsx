'use client';

/* ═══════════════════════════════════════════════════════════════
   TIME BRIEFING — QR caméléon selon l'heure (demande du foyer)

   Le même QR du salon s'adapte au moment de la journée :
   • 07h–10h  ☀️ MATIN  — rappel des tâches du jour : RDV,
     médicaments, courses manquantes, ménage (une puce = un
     rappel, un appui ouvre le bon onglet)
   • 18h–21h  🌆 SOIR   — idées de dîner (menu du jour) +
     suggestions de films et de musique à écouter
   • 23h–07h  🌙 NUIT   — checklist nuit (fenêtres, lumières,
     clim, porte) + bruit blanc si des ambiances existent
   • 10h–18h et 21h–23h : pas de bandeau (affichage normal)

   L'heure utilisée est celle du téléphone qui scanne (heure locale
   réelle de la maison) ; recalcul automatique toutes les 15 min.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  CalendarDays,
  ChevronRight,
  Clapperboard,
  DoorClosed,
  Lightbulb,
  ListChecks,
  Moon,
  Pill,
  Radio as RadioIcon,
  ShoppingBasket,
  Snowflake,
  Sun,
  Sunset,
  Wind,
} from 'lucide-react';

export type BriefingSlot = 'matin' | 'soir' | 'nuit' | null;

/** Créneau actuel selon l'heure locale (null = affichage normal). */
function currentSlot(now: Date): BriefingSlot {
  const h = now.getHours();
  if (h >= 7 && h < 10) return 'matin';
  if (h >= 18 && h < 21) return 'soir';
  if (h >= 23 || h < 7) return 'nuit';
  return null;
}

function hhmm(date?: string | null): string {
  if (!date) return '';
  const d = new Date(date);
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export interface TimeBriefingProps {
  accent: string;
  agenda: Array<{ title: string; date: string }>;
  health: Array<{ id: string; text: string }>;
  missingItems: string[];
  tasks: Array<{ title: string; zoneName: string; lastDoneAt: string | null; frequency: string }>;
  menuDinner: string | null;
  films: string[];
  radios: string[];
  hasSoundscapes: boolean;
  onNavigate: (tab: 'agenda' | 'sante' | 'shop' | 'menage' | 'divert' | 'famille') => void;
}

export function TimeBriefingBand(props: TimeBriefingProps) {
  const [now, setNow] = useState(() => new Date());

  /* Recalcul toutes les 15 min — le QR change tout seul de visage */
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  const slot = currentSlot(now);
  const hour = now.getHours();

  const agendaToday = useMemo(
    () =>
      props.agenda
        .filter((a) => {
          const d = new Date(a.date);
          return !isNaN(d.getTime()) && d.toDateString() === now.toDateString();
        })
        .slice(0, 2),
    [props.agenda, now],
  );

  if (!slot) return null;

  const Chip = ({
    icon,
    text,
    onClick,
    title,
  }: {
    icon: React.ReactNode;
    text: string;
    onClick?: () => void;
    title?: string;
  }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1.5 text-[12px] font-medium text-white/85 transition-colors hover:bg-white/[0.16]"
    >
      {icon}
      <span className="max-w-[240px] truncate">{text}</span>
      {onClick && <ChevronRight className="h-3 w-3 text-white/40" />}
    </button>
  );

  /* ── ☀️ MATIN : tâches du jour ── */
  if (slot === 'matin') {
    const medoc = props.health.slice(0, 2);
    const courses = props.missingItems.slice(0, 3);
    const menage = props.tasks
      .filter((t) => !t.lastDoneAt)
      .slice(0, 2);
    const total =
      agendaToday.length + medoc.length + courses.length + menage.length;

    return (
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-3 rounded-3xl border border-amber-400/25 bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-transparent p-4"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Sun className="h-4 w-4 text-amber-300" />
          <p className="text-sm font-bold text-amber-200">
            Bonjour ! {total > 0 ? `Vos ${total} rappels du jour` : 'Aucune tâche particulière aujourd\u2019hui — belle journée !'}
          </p>
        </div>
        {total > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {agendaToday.map((a, i) => (
              <Chip
                key={`rdv-${i}`}
                icon={<CalendarDays className="h-3.5 w-3.5 text-sky-300" />}
                text={`RDV : ${a.title}${hhmm(a.date) ? ` à ${hhmm(a.date)}` : ''}`}
                onClick={() => props.onNavigate('agenda')}
              />
            ))}
            {medoc.map((m) => (
              <Chip
                key={m.id}
                icon={<Pill className="h-3.5 w-3.5 text-rose-300" />}
                text={m.text}
                onClick={() => props.onNavigate('sante')}
              />
            ))}
            {courses.map((c, i) => (
              <Chip
                key={`course-${i}`}
                icon={<ShoppingBasket className="h-3.5 w-3.5 text-emerald-300" />}
                text={c}
                onClick={() => props.onNavigate('shop')}
              />
            ))}
            {menage.map((t, i) => (
              <Chip
                key={`menage-${i}`}
                icon={<ListChecks className="h-3.5 w-3.5 text-cyan-300" />}
                text={`${t.title} — ${t.zoneName}`}
                onClick={() => props.onNavigate('menage')}
              />
            ))}
          </div>
        )}
      </motion.div>
    );
  }

  /* ── 🌆 SOIR : dîner + films + musique ── */
  if (slot === 'soir') {
    return (
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-3 rounded-3xl border border-orange-400/25 bg-gradient-to-r from-orange-500/15 via-rose-500/10 to-transparent p-4"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Sunset className="h-4 w-4 text-orange-300" />
          <p className="text-sm font-bold text-orange-200">
            Ce soir
            {props.menuDinner ? (
              <>
                {' '}— au menu : <span className="text-white">{props.menuDinner}</span>
              </>
            ) : (
              ' — pensez au menu du jour'
            )}
          </p>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {props.menuDinner && (
            <Chip
              icon={<ListChecks className="h-3.5 w-3.5 text-orange-300" />}
              text="Voir le menu complet"
              onClick={() => props.onNavigate('famille')}
            />
          )}
          {props.films.slice(0, 2).map((f, i) => (
            <Chip
              key={`film-${i}`}
              icon={<Clapperboard className="h-3.5 w-3.5 text-violet-300" />}
              text={`Film suggéré : ${f}`}
              onClick={() => props.onNavigate('divert')}
            />
          ))}
          {props.radios.slice(0, 2).map((r, i) => (
            <Chip
              key={`radio-${i}`}
              icon={<RadioIcon className="h-3.5 w-3.5 text-emerald-300" />}
              text={`À écouter : ${r}`}
              onClick={() => props.onNavigate('divert')}
            />
          ))}
        </div>
      </motion.div>
    );
  }

  /* ── 🌙 NUIT : checklist nuit + bruit blanc ── */
  const nuitItems = [
    { icon: <Wind className="h-3.5 w-3.5 text-sky-300" />, text: 'Fenêtres fermées' },
    { icon: <Lightbulb className="h-3.5 w-3.5 text-amber-300" />, text: 'Lumières éteintes' },
    { icon: <Snowflake className="h-3.5 w-3.5 text-cyan-300" />, text: 'Clim éteinte' },
    { icon: <DoorClosed className="h-3.5 w-3.5 text-violet-300" />, text: 'Porte verrouillée' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-3 rounded-3xl border border-indigo-400/25 bg-gradient-to-r from-indigo-500/15 via-violet-500/10 to-transparent p-4"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Moon className="h-4 w-4 text-indigo-300" />
        <p className="text-sm font-bold text-indigo-200">
          {hour >= 23 ? 'Il est tard —' : 'Bonne nuit —'} checklist avant de dormir
        </p>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {nuitItems.map((n) => (
          <Chip key={n.text} icon={n.icon} text={n.text} />
        ))}
        {props.hasSoundscapes && (
          <Chip
            icon={<Moon className="h-3.5 w-3.5 text-indigo-300" />}
            text="Bruit blanc pour s'endormir"
            onClick={() => props.onNavigate('divert')}
          />
        )}
      </div>
    </motion.div>
  );
}
