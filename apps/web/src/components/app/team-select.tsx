'use client';
import { Select } from '@/components/ui/form';

export function TeamSelect({
  teams,
  value,
  onChange,
}: {
  teams: Array<{ id: string; name: string }>;
  value: string | null;
  onChange: (id: string) => void;
}) {
  if (teams.length <= 1)
    return teams[0] ? <span className="text-sm font-medium text-fg-2">{teams[0].name}</span> : null;
  return (
    <Select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      className="w-44"
      aria-label="팀 선택"
    >
      {teams.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </Select>
  );
}
