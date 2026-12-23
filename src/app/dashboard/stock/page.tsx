import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Stock maison — Maellis',
};

export default function StockPage() {
  return <ModuleView defaultView="stock" />;
}
