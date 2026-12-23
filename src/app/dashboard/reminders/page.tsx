import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Rappels — Maellis',
};

export default function RemindersPage() {
  return <ModuleView defaultView="reminders" />;
}
