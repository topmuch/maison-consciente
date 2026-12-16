"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Lightweight i18n Context

   Dynamic language switching with localStorage persistence.
   Supports 10 languages including RTL (Arabic).
   ═══════════════════════════════════════════════════════ */

export type Locale = "fr" | "en" | "es" | "de" | "it" | "pt" | "nl" | "pl" | "ja" | "ar";

export interface I18nDict {
  home: {
    greeting: string;
    presence: string;
    scan_prompt: string;
    dashboard: string;
    zones: string;
    scanner: string;
    history: string;
    messages: string;
    recipes: string;
    settings: string;
    tips: string;
    activity: string;
    ambiance: string;
    new_note: string;
    all_see: string;
    no_activity: string;
    no_messages: string;
    placeholder_note: string;
    last_sync: string;
    consciousness_active: string;
    occupants_detected: string;
    occupant_detected: string;
    logout: string;
    subscription_title: string;
    upgrade_cta: string;
  };
  common: {
    loading: string;
    save: string;
    close: string;
    cancel: string;
    confirm: string;
    error: string;
    success: string;
    offline: string;
    language: string;
    pricing: string;
    subscription: string;
    current_plan: string;
    manage: string;
    choose_plan: string;
    per_month: string;
    free: string;
    popular: string;
    features: string;
    unlimited: string;
    advanced_analytics: string;
    priority_support: string;
  };
}

/* ═══════════════════════════════════════════════════════
   Dictionaries — 10 languages
   ═══════════════════════════════════════════════════════ */

const dictionaries: Record<Locale, I18nDict> = {
  fr: {
    home: {
      greeting: "Bienvenue chez vous",
      presence: "Présence Active",
      scan_prompt: "Scanner un QR",
      dashboard: "Tableau de bord",
      zones: "Zones",
      scanner: "Scanner",
      history: "Historique",
      messages: "Messages",
      recipes: "Recettes",
      settings: "Paramètres",
      tips: "Conseils de la Maison",
      activity: "Activité Récente",
      ambiance: "Lancer Ambiance",
      new_note: "Nouvelle Note",
      all_see: "Tout voir",
      no_activity: "Aucune activité récente",
      no_messages: "Aucun message. La maison est silencieuse.",
      placeholder_note: "Laisser une note...",
      last_sync: "Dernière sync",
      consciousness_active: "Conscience active",
      occupants_detected: "occupants détectés",
      occupant_detected: "occupant détecté",
      logout: "Déconnexion",
      subscription_title: "Votre abonnement",
      upgrade_cta: "Passer à un plan supérieur",
    },
    common: {
      loading: "Connexion...",
      save: "Enregistrer",
      close: "Fermer",
      cancel: "Annuler",
      confirm: "Confirmer",
      error: "Erreur",
      success: "Succès",
      offline: "Hors ligne",
      language: "Langue",
      pricing: "Tarifs",
      subscription: "Abonnement",
      current_plan: "Plan actuel",
      manage: "Gérer",
      choose_plan: "Choisir ce plan",
      per_month: "/mois",
      free: "Gratuit",
      popular: "Populaire",
      features: "Fonctionnalités",
      unlimited: "Illimité",
      advanced_analytics: "Analyses avancées",
      priority_support: "Support prioritaire",
    },
  },

  en: {
    home: {
      greeting: "Welcome Home",
      presence: "Active Presence",
      scan_prompt: "Scan a QR",
      dashboard: "Dashboard",
      zones: "Zones",
      scanner: "Scanner",
      history: "History",
      messages: "Messages",
      recipes: "Recipes",
      settings: "Settings",
      tips: "Home Tips",
      activity: "Recent Activity",
      ambiance: "Launch Ambiance",
      new_note: "New Note",
      all_see: "View all",
      no_activity: "No recent activity",
      no_messages: "No messages. The house is silent.",
      placeholder_note: "Leave a note...",
      last_sync: "Last sync",
      consciousness_active: "Consciousness active",
      occupants_detected: "occupants detected",
      occupant_detected: "occupant detected",
      logout: "Log out",
      subscription_title: "Your subscription",
      upgrade_cta: "Upgrade now",
    },
    common: {
      loading: "Connecting...",
      save: "Save",
      close: "Close",
      cancel: "Cancel",
      confirm: "Confirm",
      error: "Error",
      success: "Success",
      offline: "Offline",
      language: "Language",
      pricing: "Pricing",
      subscription: "Subscription",
      current_plan: "Current plan",
      manage: "Manage",
      choose_plan: "Choose plan",
      per_month: "/month",
      free: "Free",
      popular: "Popular",
      features: "Features",
      unlimited: "Unlimited",
      advanced_analytics: "Advanced analytics",
      priority_support: "Priority support",
    },
  },

  es: {
    home: {
      greeting: "Bienvenido a casa",
      presence: "Presencia Activa",
      scan_prompt: "Escanear QR",
      dashboard: "Panel",
      zones: "Zonas",
      scanner: "Escanear",
      history: "Historial",
      messages: "Mensajes",
      recipes: "Recetas",
      settings: "Ajustes",
      tips: "Consejos del Hogar",
      activity: "Actividad Reciente",
      ambiance: "Iniciar Ambiente",
      new_note: "Nueva Nota",
      all_see: "Ver todo",
      no_activity: "Sin actividad reciente",
      no_messages: "Sin mensajes. La casa está en silencio.",
      placeholder_note: "Dejar una nota...",
      last_sync: "Última sync",
      consciousness_active: "Conciencia activa",
      occupants_detected: "ocupantes detectados",
      occupant_detected: "ocupante detectado",
      logout: "Cerrar sesión",
      subscription_title: "Tu suscripción",
      upgrade_cta: "Mejorar ahora",
    },
    common: {
      loading: "Conectando...",
      save: "Guardar",
      close: "Cerrar",
      cancel: "Cancelar",
      confirm: "Confirmar",
      error: "Error",
      success: "Éxito",
      offline: "Sin conexión",
      language: "Idioma",
      pricing: "Precios",
      subscription: "Suscripción",
      current_plan: "Plan actual",
      manage: "Gestionar",
      choose_plan: "Elegir plan",
      per_month: "/mes",
      free: "Gratis",
      popular: "Popular",
      features: "Funciones",
      unlimited: "Ilimitado",
      advanced_analytics: "Análisis avanzados",
      priority_support: "Soporte prioritario",
    },
  },

  de: {
    home: {
      greeting: "Willkommen zu Hause",
      presence: "Aktive Anwesenheit",
      scan_prompt: "QR scannen",
      dashboard: "Übersicht",
      zones: "Zonen",
      scanner: "Scanner",
      history: "Verlauf",
      messages: "Nachrichten",
      recipes: "Rezepte",
      settings: "Einstellungen",
      tips: "Haustipps",
      activity: "Letzte Aktivität",
      ambiance: "Ambiente starten",
      new_note: "Neue Notiz",
      all_see: "Alle anzeigen",
      no_activity: "Keine aktuelle Aktivität",
      no_messages: "Keine Nachrichten. Das Haus ist ruhig.",
      placeholder_note: "Notiz hinterlassen...",
      last_sync: "Letzte Sync",
      consciousness_active: "Bewusstsein aktiv",
      occupants_detected: "Bewohner erkannt",
      occupant_detected: "Bewohner erkannt",
      logout: "Abmelden",
      subscription_title: "Ihr Abonnement",
      upgrade_cta: "Jetzt upgraden",
    },
    common: {
      loading: "Verbinden...",
      save: "Speichern",
      close: "Schließen",
      cancel: "Abbrechen",
      confirm: "Bestätigen",
      error: "Fehler",
      success: "Erfolg",
      offline: "Offline",
      language: "Sprache",
      pricing: "Preise",
      subscription: "Abonnement",
      current_plan: "Aktueller Plan",
      manage: "Verwalten",
      choose_plan: "Plan wählen",
      per_month: "/Monat",
      free: "Kostenlos",
      popular: "Beliebt",
      features: "Funktionen",
      unlimited: "Unbegrenzt",
      advanced_analytics: "Erweiterte Analysen",
      priority_support: "Prioritäts-Support",
    },
  },

  it: {
    home: {
      greeting: "Benvenuto a casa",
      presence: "Presenza Attiva",
      scan_prompt: "Scansiona QR",
      dashboard: "Cruscotto",
      zones: "Zone",
      scanner: "Scanner",
      history: "Cronologia",
      messages: "Messaggi",
      recipes: "Ricette",
      settings: "Impostazioni",
      tips: "Consigli di Casa",
      activity: "Attività Recente",
      ambiance: "Avvia Ambienza",
      new_note: "Nuova Nota",
      all_see: "Vedi tutto",
      no_activity: "Nessuna attività recente",
      no_messages: "Nessun messaggio. La casa è silenziosa.",
      placeholder_note: "Lascia una nota...",
      last_sync: "Ultima sinc",
      consciousness_active: "Coscienza attiva",
      occupants_detected: "occupanti rilevati",
      occupant_detected: "occupante rilevato",
      logout: "Esci",
      subscription_title: "Il tuo abbonamento",
      upgrade_cta: "Aggiorna ora",
    },
    common: {
      loading: "Connessione...",
      save: "Salva",
      close: "Chiudi",
      cancel: "Annulla",
      confirm: "Conferma",
      error: "Errore",
      success: "Successo",
      offline: "Offline",
      language: "Lingua",
      pricing: "Prezzi",
      subscription: "Abbonamento",
      current_plan: "Piano attuale",
      manage: "Gestisci",
      choose_plan: "Scegli piano",
      per_month: "/mese",
      free: "Gratuito",
      popular: "Popolare",
      features: "Funzionalità",
      unlimited: "Illimitato",
      advanced_analytics: "Analisi avanzate",
      priority_support: "Supporto prioritario",
    },
  },

  pt: {
    home: {
      greeting: "Bem-vindo a casa",
      presence: "Presença Ativa",
      scan_prompt: "Escanear QR",
      dashboard: "Painel",
      zones: "Zonas",
      scanner: "Scanner",
      history: "Histórico",
      messages: "Mensagens",
      recipes: "Receitas",
      settings: "Configurações",
      tips: "Dicas de Casa",
      activity: "Atividade Recente",
      ambiance: "Iniciar Ambiente",
      new_note: "Nova Nota",
      all_see: "Ver tudo",
      no_activity: "Sem atividade recente",
      no_messages: "Sem mensagens. A casa está em silêncio.",
      placeholder_note: "Deixar uma nota...",
      last_sync: "Última sync",
      consciousness_active: "Consciência ativa",
      occupants_detected: "ocupantes detectados",
      occupant_detected: "ocupante detectado",
      logout: "Sair",
      subscription_title: "Sua assinatura",
      upgrade_cta: "Atualize agora",
    },
    common: {
      loading: "Conectando...",
      save: "Salvar",
      close: "Fechar",
      cancel: "Cancelar",
      confirm: "Confirmar",
      error: "Erro",
      success: "Sucesso",
      offline: "Offline",
      language: "Idioma",
      pricing: "Preços",
      subscription: "Assinatura",
      current_plan: "Plano atual",
      manage: "Gerenciar",
      choose_plan: "Escolher plano",
      per_month: "/mês",
      free: "Gratuito",
      popular: "Popular",
      features: "Funcionalidades",
      unlimited: "Ilimitado",
      advanced_analytics: "Análises avançadas",
      priority_support: "Suporte prioritário",
    },
  },

  nl: {
    home: {
      greeting: "Welkom thuis",
      presence: "Actieve Aanwezigheid",
      scan_prompt: "QR scannen",
      dashboard: "Overzicht",
      zones: "Zones",
      scanner: "Scanner",
      history: "Geschiedenis",
      messages: "Berichten",
      recipes: "Recepten",
      settings: "Instellingen",
      tips: "Houstips",
      activity: "Recente Activiteit",
      ambiance: "Sfeer starten",
      new_note: "Nieuwe Notitie",
      all_see: "Alles bekijken",
      no_activity: "Geen recente activiteit",
      no_messages: "Geen berichten. Het huis is stil.",
      placeholder_note: "Laat een notitie achter...",
      last_sync: "Laatste sync",
      consciousness_active: "Bewustzijn actief",
      occupants_detected: "bewoners gedetecteerd",
      occupant_detected: "bewoner gedetecteerd",
      logout: "Uitloggen",
      subscription_title: "Uw abonnement",
      upgrade_cta: "Nu upgraden",
    },
    common: {
      loading: "Verbinden...",
      save: "Opslaan",
      close: "Sluiten",
      cancel: "Annuleren",
      confirm: "Bevestigen",
      error: "Fout",
      success: "Succes",
      offline: "Offline",
      language: "Taal",
      pricing: "Prijzen",
      subscription: "Abonnement",
      current_plan: "Huidig plan",
      manage: "Beheer",
      choose_plan: "Kies plan",
      per_month: "/maand",
      free: "Gratis",
      popular: "Populair",
      features: "Functies",
      unlimited: "Ongelimiteerd",
      advanced_analytics: "Geavanceerde analyses",
      priority_support: "Prioriteitsondersteuning",
    },
  },

  pl: {
    home: {
      greeting: "Witaj w domu",
      presence: "Aktywna Obecność",
      scan_prompt: "Skanuj QR",
      dashboard: "Panel",
      zones: "Strefy",
      scanner: "Skaner",
      history: "Historia",
      messages: "Wiadomości",
      recipes: "Przepisy",
      settings: "Ustawienia",
      tips: "Porady Domu",
      activity: "Ostatnia Aktywność",
      ambiance: "Uruchom Ambient",
      new_note: "Nowa Notatka",
      all_see: "Zobacz wszystko",
      no_activity: "Brak ostatniej aktywności",
      no_messages: "Brak wiadomości. Dom jest cichy.",
      placeholder_note: "Zostaw notatkę...",
      last_sync: "Ostatnia sync",
      consciousness_active: "Świadomość aktywna",
      occupants_detected: "mieszkańców wykryto",
      occupant_detected: "mieszkańca wykryto",
      logout: "Wyloguj",
      subscription_title: "Twoja subskrypcja",
      upgrade_cta: "Ulepsz teraz",
    },
    common: {
      loading: "Łączenie...",
      save: "Zapisz",
      close: "Zamknij",
      cancel: "Anuluj",
      confirm: "Potwierdź",
      error: "Błąd",
      success: "Sukces",
      offline: "Offline",
      language: "Język",
      pricing: "Cennik",
      subscription: "Subskrypcja",
      current_plan: "Obecny plan",
      manage: "Zarządzaj",
      choose_plan: "Wybierz plan",
      per_month: "/miesiąc",
      free: "Bezpłatny",
      popular: "Popularny",
      features: "Funkcje",
      unlimited: "Nielimitowany",
      advanced_analytics: "Zaawansowana analityka",
      priority_support: "Priorytetowe wsparcie",
    },
  },

  ja: {
    home: {
      greeting: "おかえりなさい",
      presence: "在宅中",
      scan_prompt: "QRをスキャン",
      dashboard: "ダッシュボード",
      zones: "ゾーン",
      scanner: "スキャナー",
      history: "履歴",
      messages: "メッセージ",
      recipes: "レシピ",
      settings: "設定",
      tips: "ホームのヒント",
      activity: "最近のアクティビティ",
      ambiance: "アンビエンス再生",
      new_note: "新しいメモ",
      all_see: "すべて表示",
      no_activity: "最近のアクティビティなし",
      no_messages: "メッセージなし。家は静かです。",
      placeholder_note: "メモを残す...",
      last_sync: "最終同期",
      consciousness_active: "意識アクティブ",
      occupants_detected: "人が検出されました",
      occupant_detected: "人が検出されました",
      logout: "ログアウト",
      subscription_title: "サブスクリプション",
      upgrade_cta: "今すぐアップグレード",
    },
    common: {
      loading: "接続中...",
      save: "保存",
      close: "閉じる",
      cancel: "キャンセル",
      confirm: "確認",
      error: "エラー",
      success: "成功",
      offline: "オフライン",
      language: "言語",
      pricing: "料金",
      subscription: "サブスクリプション",
      current_plan: "現在のプラン",
      manage: "管理",
      choose_plan: "プランを選択",
      per_month: "/月",
      free: "無料",
      popular: "人気",
      features: "機能",
      unlimited: "無制限",
      advanced_analytics: "高度な分析",
      priority_support: "優先サポート",
    },
  },

  ar: {
    home: {
      greeting: "مرحباً بك في المنزل",
      presence: "الوجود النشط",
      scan_prompt: "مسح QR",
      dashboard: "لوحة التحكم",
      zones: "المناطق",
      scanner: "الماسح",
      history: "السجل",
      messages: "الرسائل",
      recipes: "الوصفات",
      settings: "الإعدادات",
      tips: "نصائح المنزل",
      activity: "النشاط الأخير",
      ambiance: "تشغيل الأجواء",
      new_note: "ملاحظة جديدة",
      all_see: "عرض الكل",
      no_activity: "لا يوجد نشاط حديث",
      no_messages: "لا توجد رسائل. المنزل هادئ.",
      placeholder_note: "اترك ملاحظة...",
      last_sync: "آخر مزامنة",
      consciousness_active: "الوعي نشط",
      occupants_detected: "تم اكتشاف أشخاص",
      occupant_detected: "تم اكتشاف شخص",
      logout: "تسجيل الخروج",
      subscription_title: "اشتراكك",
      upgrade_cta: "قم بالترقية الآن",
    },
    common: {
      loading: "جاري الاتصال...",
      save: "حفظ",
      close: "إغلاق",
      cancel: "إلغاء",
      confirm: "تأكيد",
      error: "خطأ",
      success: "نجاح",
      offline: "غير متصل",
      language: "اللغة",
      pricing: "الأسعار",
      subscription: "الاشتراك",
      current_plan: "الخطة الحالية",
      manage: "إدارة",
      choose_plan: "اختر خطة",
      per_month: "/شهر",
      free: "مجاني",
      popular: "شائع",
      features: "الميزات",
      unlimited: "غير محدود",
      advanced_analytics: "تحليلات متقدمة",
      priority_support: "دعم ذو أولوية",
    },
  },
};

/* ═══════════════════════════════════════════════════════
   Locale metadata
   ═══════════════════════════════════════════════════════ */

export const LOCALE_LABELS: Record<Locale, string> = {
  fr: "Français",
  en: "English",
  es: "Español",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  nl: "Nederlands",
  pl: "Polski",
  ja: "日本語",
  ar: "العربية",
};

export const LOCALES: Locale[] = [
  "fr",
  "en",
  "es",
  "de",
  "it",
  "pt",
  "nl",
  "pl",
  "ja",
  "ar",
];

/* ═══════════════════════════════════════════════════════
   RTL detection
   ═══════════════════════════════════════════════════════ */

export function isRTLLocale(locale: Locale): boolean {
  return locale === "ar";
}

/* ═══════════════════════════════════════════════════════
   Auto-detection helper
   ═══════════════════════════════════════════════════════ */

function detectBrowserLocale(): Locale {
  try {
    const nav = navigator.language || "";
    const code = nav.split("-")[0]?.toLowerCase();
    if (code && (LOCALES as readonly string[]).includes(code)) {
      return code as Locale;
    }
  } catch {
    // navigator unavailable
  }
  return "fr";
}

/* ═══════════════════════════════════════════════════════
   Context
   ═══════════════════════════════════════════════════════ */

interface I18nContextType {
  locale: Locale;
  t: I18nDict;
  setLocale: (l: Locale) => void;
  isRTL: boolean;
}

const I18nContext = createContext<I18nContextType | null>(null);

const STORAGE_KEY = "mc_locale";

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as Locale | null;
      if (saved && dictionaries[saved]) return saved;
    } catch {
      // localStorage unavailable
    }
    return detectBrowserLocale();
  });

  const isRTL = isRTLLocale(locale);

  /* ── Change locale + persist ── */
  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      // localStorage unavailable
    }
  }, []);

  /* ── Sync RTL dir on <html> ── */
  useEffect(() => {
    const dir = isRTL ? "rtl" : "ltr";
    document.documentElement.dir = dir;
    document.documentElement.lang = locale;
  }, [locale, isRTL]);

  return (
    <I18nContext.Provider value={{ locale, t: dictionaries[locale], setLocale, isRTL }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextType {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}
