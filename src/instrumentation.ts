/* ═══════════════════════════════════════════════════════════════
   INSTRUMENTATION — démarre les services serveur au boot (Next 15+)

   - Scheduler des rappels : annonce vocale programmée (SSE +
     notification écrite), fonctionne même app fermée (rattrapage).
   ═══════════════════════════════════════════════════════════════ */

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startReminderScheduler } = await import('./lib/reminder-scheduler');
    startReminderScheduler();
    // AMINA — Centre de Notifications Vocales (Phase 2) : tick 60 s
    const { startAminaScheduler } = await import('./lib/amina-scheduler');
    startAminaScheduler();
  }
}
