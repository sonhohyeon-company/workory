import { formatHm } from '@/lib/format';

/**
 * 단일 계열 크기 비교 (가로 막대). 한 가지 색, 값은 텍스트 색으로 직접 표기,
 * 막대마다 title 툴팁을 두고 목록 자체가 표 역할을 한다.
 */
export function BarList({
  items,
  label,
}: {
  items: Array<{ key: string; name: string; sec: number }>;
  label: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.sec));
  const total = items.reduce((s, i) => s + i.sec, 0);
  if (items.length === 0)
    return <p className="py-4 text-center text-sm text-fg-3">데이터가 없습니다.</p>;
  return (
    <ul className="space-y-2.5" aria-label={label}>
      {items.map((i) => (
        <li
          key={i.key}
          title={`${i.name}: ${formatHm(i.sec)} (${total ? Math.round((i.sec / total) * 100) : 0}%)`}
        >
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-fg-2">{i.name}</span>
            <span className="shrink-0 tabular font-medium text-fg">{formatHm(i.sec)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface-2" aria-hidden="true">
            <div
              className="h-2 rounded-full bg-brand"
              style={{ width: `${(i.sec / max) * 100}%`, minWidth: i.sec > 0 ? 4 : 0 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
