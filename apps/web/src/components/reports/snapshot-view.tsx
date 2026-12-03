import type { DailySnapshot } from '@workory/shared';
import { Badge } from '@/components/ui/badge';
import { formatHm } from '@/lib/format';

/** 제출 스냅샷 표시. 전문 문장을 기본으로, 원문은 펼쳐서 확인한다. */
export function SnapshotView({ snapshot }: { snapshot: DailySnapshot }) {
  const work = snapshot.items.filter((i) => i.kind === 'WORK');
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <span className="rounded-lg bg-surface-2 px-2.5 py-1">
          업무 <b className="tabular">{formatHm(snapshot.totalWorkSec)}</b>
        </span>
        {snapshot.totalBreakSec > 0 && (
          <span className="rounded-lg bg-surface-2 px-2.5 py-1">
            휴식 <b className="tabular">{formatHm(snapshot.totalBreakSec)}</b>
          </span>
        )}
        {snapshot.byProject.map((p) => (
          <span
            key={p.projectId ?? 'none'}
            className="rounded-lg bg-brand-soft px-2.5 py-1 text-brand-text"
          >
            {p.name} <b className="tabular">{formatHm(p.sec)}</b>
          </span>
        ))}
      </div>
      <ol className="space-y-3">
        {work.map((it) => (
          <li key={it.workLogId} className="rounded-lg border border-border p-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
              <span className="tabular font-medium text-fg-2">
                {it.start}–{it.end}
              </span>
              <span className="tabular">{formatHm(it.durationSec)}</span>
              {it.project && <Badge tone="brand">{it.project.name}</Badge>}
              {it.project?.clientName && <span>{it.project.clientName}</span>}
            </div>
            {it.title && <p className="mt-1.5 text-sm font-medium">{it.title}</p>}
            <ul className="mt-1 space-y-0.5 text-sm">
              {(it.bullets.length ? it.bullets : [it.rawText]).map((b) => (
                <li key={b} className="flex gap-1.5">
                  <span className="text-fg-3">•</span> {b}
                </li>
              ))}
            </ul>
            {it.issue && (
              <p className="mt-1.5 text-[13px]">
                <span className="font-medium text-danger">이슈</span> {it.issue}
                {it.resolution ? (
                  <span className="text-fg-2"> → {it.resolution}</span>
                ) : (
                  <span className="text-warning"> (미해결)</span>
                )}
              </p>
            )}
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-fg-3">입력 원문</summary>
              <p className="mt-1 text-[13px] text-fg-2">{it.rawText || '(내용 없음)'}</p>
            </details>
          </li>
        ))}
      </ol>
      {snapshot.note && (
        <div className="rounded-lg bg-surface-2 px-3.5 py-2.5 text-sm">
          <p className="text-xs font-medium text-fg-3">메모</p>
          <p className="mt-0.5 whitespace-pre-wrap">{snapshot.note}</p>
        </div>
      )}
    </div>
  );
}
