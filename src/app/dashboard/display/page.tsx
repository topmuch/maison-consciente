import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Tablette — Maellis',
};

export default function DisplayPage() {
  return <ModuleView defaultView="display" />;
}
