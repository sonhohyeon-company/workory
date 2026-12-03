'use client';
import { Select } from '@/components/ui/form';
import { useProjects } from '@/lib/queries';

export function ProjectSelect({
  value,
  onChange,
  id,
  className,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  id?: string;
  className?: string;
}) {
  const { data } = useProjects();
  const active = (data ?? []).filter((p) => p.status !== 'COMPLETED' && p.status !== 'ARCHIVED');
  return (
    <Select
      id={id}
      className={className}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
      aria-label="프로젝트"
    >
      <option value="">프로젝트 미지정</option>
      {active.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
          {p.clientName ? ` · ${p.clientName}` : ''}
        </option>
      ))}
    </Select>
  );
}
