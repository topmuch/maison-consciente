import { create } from 'zustand';

export type AppView =
  | 'dashboard'
  | 'onboarding'
  | 'zones'
  | 'zone-detail'
  | 'zone-edit'
  | 'maison'
  | 'scan'
  | 'interactions'
  | 'messages'
  | 'recipes'
  | 'settings'
  | 'appearance'
  | 'members'
  | 'admin'
  | 'display'
  | 'pricing'
  | 'billing'
  | 'smart-shop'
  | 'life-hub'
  | 'panic'
  | 'media'
  | 'youtube'
  | 'radio'
  | 'infos'
  | 'agenda'
  | 'stock'
  | 'reminders'
  | 'frigo'
  | 'wizard';

interface AppState {
  currentView: AppView;
  selectedZoneId: string | null;
  sidebarOpen: boolean;
  setView: (view: AppView, zoneId?: string) => void;
  setSidebarOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentView: 'dashboard',
  selectedZoneId: null,
  sidebarOpen: false,
  setView: (view, zoneId) =>
    set({ currentView: view, selectedZoneId: zoneId || null }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
}));
