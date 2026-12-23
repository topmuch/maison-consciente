import { ModuleView } from '@/components/dashboard/module-view';

export const metadata = {
  title: 'Recettes — Maellis',
};

export default function RecipesPage() {
  return <ModuleView defaultView="recipes" />;
}
