import type { Metadata } from 'next';
import { ModulesCatalogView } from '@/components/dashboard/modules-catalog-view';

export const metadata: Metadata = {
  title: 'Tous les modules — Maellis',
};

export default function ModulesPage() {
  return <ModulesCatalogView />;
}
