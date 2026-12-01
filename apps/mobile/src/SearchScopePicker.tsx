import { TabRail } from './TabRail';
import { useLabels } from './ui';

export type SearchScope = 'search' | 'beans' | 'roasters' | 'recipes';
export type OpenSearchScope = (scope: SearchScope, query: string) => void;

export function SearchScopePicker({ value, onChange }: {
  value: SearchScope;
  onChange: (scope: SearchScope) => void;
}) {
  const L = useLabels();
  const scopes: { id: SearchScope; title: string }[] = [
    { id: 'search', title: L('الكل', 'All') },
    { id: 'beans', title: L('البن', 'Coffee') },
    { id: 'roasters', title: L('المحامص', 'Roasters') },
    { id: 'recipes', title: L('الوصفات', 'Recipes') },
  ];
  return (
    <TabRail testID="search-scopes" columns={4} compact variant="pills" value={value}
      items={scopes.map(({ id, title }) => ({
        id, compactLabel: title, label: L('البحث', 'Search') + ' · ' + title,
      }))}
      onChange={id => {
        const selected = scopes.find(scope => scope.id === id);
        if (selected && selected.id !== value) onChange(selected.id);
      }}
    />
  );
}
