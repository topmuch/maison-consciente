import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Configuration guidée — Maellis',
};

export default function WizardPage() {
  return <ModuleView defaultView="wizard" />;
}
