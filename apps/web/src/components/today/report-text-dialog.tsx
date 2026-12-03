'use client';
import { useMutation } from '@tanstack/react-query';
import {
  composeBullets,
  REPORT_STYLE_LABELS,
  REPORT_STYLES,
  type ReportStyle,
} from '@workory/shared';
import { AlertTriangle, Check, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select, Textarea } from '@/components/ui/form';
import { Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { fmtTime, formatHm } from '@/lib/format';
import { useCurrentOrgId } from '@/lib/org';
import { useInvalidateWork } from '@/lib/queries';
import type { RewriteResult, WorkLog } from '@/lib/types';

const POLICY_NOTE: Record<string, string> = {
  NO_EXTERNAL_PROVIDER: '외부 AI 키가 설정되지 않아 규칙 기반으로 작성했습니다.',
  ORG_POLICY_DISABLED: '조직 정책상 외부 AI를 사용하지 않고 규칙 기반으로 작성했습니다.',
  MONTHLY_LIMIT_REACHED: '이번 달 외부 AI 사용 한도에 도달해 규칙 기반으로 작성했습니다.',
};

/**
 * 업무 원문 → 전문 보고 문장 확인.
 * 추천 태그는 기본 미선택이며, 실제 수행한 항목만 선택하면 즉시 미리보기에 반영된다.
 */
export function ReportTextDialog({
  log,
  timezone,
  open,
  onClose,
}: {
  log: WorkLog;
  timezone: string;
  open: boolean;
  onClose: () => void;
}) {
  const orgId = useCurrentOrgId();
  const invalidate = useInvalidateWork();
  const [style, setStyle] = useState<ReportStyle>('CONCISE');
  const [selected, setSelected] = useState<string[]>([]);
  const [manualText, setManualText] = useState<string | null>(null);

  const rewrite = useMutation({
    mutationFn: (s: ReportStyle) =>
      api<RewriteResult>(`/orgs/${orgId}/work-logs/${log.id}/rewrite`, {
        method: 'POST',
        body: { style: s },
      }),
    onSuccess: () => {
      setSelected([]);
      setManualText(null);
    },
  });
  const { mutate: runRewrite, reset: resetRewrite } = rewrite;

  useEffect(() => {
    if (!open) return;
    setStyle('CONCISE');
    setSelected([]);
    setManualText(log.reportConfirmedAt ? log.reportBullets.join('\n') : null);
    resetRewrite();
    // 확정 전인 기록은 열자마자 문장을 생성한다
    if (!log.reportConfirmedAt) runRewrite('CONCISE');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 대화상자를 열 때만 초기화
  }, [open, log.id]);

  const result = rewrite.data;
  const preview = useMemo(
    () =>
      result
        ? composeBullets(result.output.bulletPoints, result.output.suggestedTags, selected)
        : [],
    [result, selected],
  );
  const finalText = manualText ?? preview.join('\n');
  const finalBullets = finalText
    .split('\n')
    .map((l) => l.replace(/^[\s•\-·*]+/, '').trim())
    .filter(Boolean);

  const confirm = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/work-logs/${log.id}/report-text`, {
        method: 'PUT',
        body: {
          generationId: result?.generationId ?? null,
          selectedTags: result ? selected : [],
          bullets: finalBullets,
        },
      }),
    onSuccess: async () => {
      await invalidate();
      toast.success('보고 문장을 확인했습니다.');
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const toggle = (label: string) => {
    setSelected((s) => (s.includes(label) ? s.filter((x) => x !== label) : [...s, label]));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="보고 문장 확인"
      description="입력한 내용만 근거로 작성합니다. 실제 수행한 항목만 선택하세요."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            취소
          </Button>
          <Button
            onClick={() => confirm.mutate()}
            loading={confirm.isPending}
            disabled={finalBullets.length === 0 || rewrite.isPending}
            data-testid="confirm-report-text"
          >
            <Check className="h-4 w-4" /> 이 문장으로 확인
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <section className="rounded-lg bg-surface-2 px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
            <span className="tabular">
              {fmtTime(log.startedAt, timezone)}–{fmtTime(log.endedAt, timezone)} ·{' '}
              {formatHm(log.elapsedSec)}
            </span>
            {log.project && <Badge tone="brand">{log.project.name}</Badge>}
          </div>
          <p className="mt-1 text-sm">
            <span className="text-fg-3">원문 </span>
            {log.rawText || <span className="text-fg-3">(내용 없음)</span>}
          </p>
        </section>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={style}
            onChange={(e) => setStyle(e.target.value as ReportStyle)}
            className="w-40"
            aria-label="보고 스타일"
          >
            {REPORT_STYLES.map((s) => (
              <option key={s} value={s}>
                {REPORT_STYLE_LABELS[s]}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            onClick={() => rewrite.mutate(style)}
            loading={rewrite.isPending}
          >
            <Sparkles className="h-4 w-4" />{' '}
            {result || log.reportConfirmedAt ? '다시 작성' : '문장 만들기'}
          </Button>
        </div>

        {rewrite.isPending && <Loading label="보고 문장을 작성하는 중…" className="py-6" />}
        {rewrite.isError && (
          <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {errorMessage(rewrite.error)}
          </p>
        )}

        {result && (
          <>
            {(result.meta.policy || result.meta.fallback) && (
              <p className="text-xs text-fg-3">
                {result.meta.fallback
                  ? 'AI 응답을 사용할 수 없어 원문 기반 규칙으로 작성했습니다.'
                  : (POLICY_NOTE[result.meta.policy ?? ''] ?? '규칙 기반으로 작성했습니다.')}
              </p>
            )}
            {result.output.needsConfirmation && result.output.confirmationQuestions.length > 0 && (
              <div className="rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
                <p className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-4 w-4" /> 확인이 필요합니다
                </p>
                <ul className="mt-1 list-disc pl-5 text-[13px]">
                  {result.output.confirmationQuestions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.output.suggestedTags.length > 0 && (
              <section>
                <h3 className="text-[13px] font-medium text-fg-2">실제 수행한 항목 선택</h3>
                <p className="mt-0.5 text-xs text-fg-3">선택한 항목만 보고 문장에 추가됩니다.</p>
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="추천 태그">
                  {result.output.suggestedTags.map((t) => {
                    const on = selected.includes(t.label);
                    return (
                      <button
                        key={t.label}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(t.label)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-[13px] transition-colors',
                          on
                            ? 'border-brand bg-brand text-white'
                            : 'border-border text-fg-2 hover:border-brand hover:text-brand',
                        )}
                      >
                        {on && <Check className="mr-1 inline h-3 w-3" />}
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}

        {(result || log.reportConfirmedAt) && (
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-medium text-fg-2">최종 보고 문장</h3>
              {manualText !== null && result && (
                <button
                  className="flex items-center gap-1 text-xs text-fg-3 hover:text-brand"
                  onClick={() => setManualText(null)}
                >
                  <RotateCcw className="h-3 w-3" /> 자동 문장으로 되돌리기
                </button>
              )}
            </div>
            {result && <p className="mt-0.5 text-xs text-fg-3">{result.output.summary}</p>}
            <Textarea
              className="mt-2 min-h-32"
              value={finalText}
              onChange={(e) => setManualText(e.target.value)}
              aria-label="최종 보고 문장 (한 줄에 한 항목)"
              data-testid="final-bullets"
            />
            <p className="mt-1 text-xs text-fg-3">
              한 줄에 한 항목. 직접 수정한 내용은 수정 이력으로 남습니다.
            </p>
          </section>
        )}
      </div>
    </Dialog>
  );
}
