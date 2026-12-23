import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Agenda — Maellis',
};

export default function AgendaPage() {
  return <ModuleView defaultView="agenda" />;
}
