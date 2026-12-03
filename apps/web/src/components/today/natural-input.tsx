'use client';
import { useMutation } from '@tanstack/react-query';
import { zonedToUtc } from '@workory/shared';
import { AlertTriangle, Trash2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/form';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useCurrentOrgId } from '@/lib/org';
import { useInvalidateWork } from '@/lib/queries';
import type { ParsedItem } from '@/lib/types';
import { ProjectSelect } from './project-select';

interface Draft {
  start: string;
  end: string;
  content: string;
  kind: 'WORK' | 'BREAK';
  projectId: string | null;
  questions: string[];
  inferred: boolean;
}

const EXAMPLE =
  '9시~10시 메일 확인, 10시부터 12시 삼성전자 패치 지원, 점심, 1시~3시 SK 개발서버 테스트, 3시부터 6시 보고서 작성';

/** 자연어 일괄 입력 → 구조화 초안 확인 → 일괄 저장. 확인 전에는 저장하지 않는다. */
export function NaturalInput({
  date,
  timezone,
  disabled,
}: {
  date: string;
  timezone: string;
  disabled?: boolean;
}) {
  const orgId = useCurrentOrgId();
  const invalidate = useInvalidateWork();
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [idemKey, setIdemKey] = useState<string>('');

  const parse = useMutation({
    mutationFn: () =>
      api<{ items: ParsedItem[]; warnings: string[] }>(`/orgs/${orgId}/work-logs/parse`, {
        method: 'POST',
        body: { text, date },
      }),
    onSuccess: (res) => {
      setWarnings(res.warnings);
      setIdemKey(crypto.randomUUID());
      const items: Draft[] = res.items.map((it) => ({
        start: it.startTime ?? '',
        end: it.endTime ?? '',
        content: it.content,
        kind: it.kind,
        projectId: it.projectId,
        questions: it.questions,
        inferred: it.timeConfidence === 'inferred',
      }));
      // 시간이 없는 항목이 앞뒤 기록 사이의 빈 시간에 있으면 그 구간을 제안한다 (추정 표시, 사용자 확인 필요)
      items.forEach((d, i) => {
        const prev = items[i - 1];
        const next = items[i + 1];
        if (!d.start && !d.end && prev?.end && next?.start && prev.end < next.start) {
          d.start = prev.end;
          d.end = next.start;
          d.inferred = true;
          d.questions = ['앞뒤 기록 사이의 빈 시간으로 추정했습니다. 맞는지 확인하세요.'];
        }
      });
      setDrafts(items);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const save = useMutation({
    mutationFn: (items: Draft[]) =>
      api(`/orgs/${orgId}/work-logs/bulk`, {
        method: 'POST',
        idempotent: idemKey,
        body: {
          items: items.map((d) => {
            const s = zonedToUtc(date, d.start, timezone);
            let e = zonedToUtc(date, d.end, timezone);
            if (e <= s) e = new Date(e.getTime() + 24 * 3600 * 1000);
            return {
              startedAt: s.toISOString(),
              endedAt: e.toISOString(),
              kind: d.kind,
              projectId: d.kind === 'WORK' ? d.projectId : null,
              rawText: d.content,
            };
          }),
        },
      }),
    onSuccess: async () => {
      await invalidate();
      toast.success('기록을 저장했습니다. 각 업무의 보고 문장을 확인하세요.');
      setDrafts(null);
      setText('');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const update = (i: number, patch: Partial<Draft>) =>
    setDrafts((ds) => ds?.map((d, j) => (j === i ? { ...d, ...patch } : d)) ?? null);
  const incomplete = drafts?.some((d) => !d.start || !d.end) ?? true;

  return (
    <Card>
      <CardHeader
        title="한 번에 입력"
        description="하루 일을 문장으로 적으면 시간별 기록 초안을 만듭니다. 저장 전에 확인하세요."
      />
      <CardBody className="space-y-3">
        {!drafts ? (
          <>
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={EXAMPLE}
              maxLength={2000}
              aria-label="자연어 업무 입력"
              disabled={disabled}
            />
            <div className="flex justify-end">
              <Button
                variant="secondary"
                onClick={() => parse.mutate()}
                loading={parse.isPending}
                disabled={!text.trim() || disabled}
              >
                <Wand2 className="h-4 w-4" /> 초안 만들기
              </Button>
            </div>
          </>
        ) : (
          <>
            {warnings.length > 0 && (
              <ul className="space-y-1 rounded-lg bg-warning-soft px-3.5 py-2.5 text-[13px] text-warning">
                {warnings.map((w) => (
                  <li key={w} className="flex gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                  </li>
                ))}
              </ul>
            )}
            {drafts.length === 0 && (
              <p className="text-sm text-fg-3">
                인식된 업무가 없습니다. 시간과 내용을 함께 적어주세요.
              </p>
            )}
            <ul className="space-y-2">
              {drafts.map((d, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-border p-3"
                  data-testid="parsed-item"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="time"
                      value={d.start}
                      onChange={(e) => update(i, { start: e.target.value })}
                      className="w-28"
                      aria-label="시작 시각"
                    />
                    <span className="text-fg-3">–</span>
                    <Input
                      type="time"
                      value={d.end}
                      onChange={(e) => update(i, { end: e.target.value })}
                      className="w-28"
                      aria-label="종료 시각"
                    />
                    <Select
                      value={d.kind}
                      onChange={(e) => update(i, { kind: e.target.value as Draft['kind'] })}
                      className="w-24"
                      aria-label="구분"
                    >
                      <option value="WORK">업무</option>
                      <option value="BREAK">휴식</option>
                    </Select>
                    {d.kind === 'WORK' && (
                      <ProjectSelect
                        value={d.projectId}
                        onChange={(id) => update(i, { projectId: id })}
                        className="w-full sm:w-52"
                      />
                    )}
                    <button
                      className="ml-auto rounded-md p-1.5 text-fg-3 hover:bg-surface-2 hover:text-danger"
                      aria-label="항목 삭제"
                      onClick={() => setDrafts((ds) => ds?.filter((_, j) => j !== i) ?? null)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <Input
                    className="mt-2"
                    value={d.content}
                    onChange={(e) => update(i, { content: e.target.value })}
                    aria-label="업무 내용"
                  />
                  {(d.questions.length > 0 || d.inferred) && (
                    <p className="mt-1.5 text-xs text-warning">
                      {[d.inferred ? '시간이 추정되었습니다.' : null, ...d.questions]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDrafts(null)}>
                다시 입력
              </Button>
              <Button
                onClick={() => drafts && save.mutate(drafts)}
                loading={save.isPending}
                disabled={incomplete || drafts.length === 0}
                data-testid="save-parsed"
              >
                {drafts.length}건 저장
              </Button>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
