import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Menu du jour & WiFi — Maellis',
};

export default function MaisonPage() {
  return <ModuleView defaultView="maison" />;
}
