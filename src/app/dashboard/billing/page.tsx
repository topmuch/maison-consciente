import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Abonnement & factures — Maellis',
};

export default function BillingPage() {
  return <ModuleView defaultView="billing" />;
}
