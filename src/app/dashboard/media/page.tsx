import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Médiathèque — Maellis',
};

export default function MediaPage() {
  return <ModuleView defaultView="media" />;
}
