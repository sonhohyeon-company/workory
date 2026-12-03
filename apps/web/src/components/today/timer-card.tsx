'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Coffee, Play, Square, Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/form';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { fmtClock, fmtTime } from '@/lib/format';
import { useCurrentOrgId } from '@/lib/org';
import { useFavorites, useInvalidateWork, useRecent, useTimer } from '@/lib/queries';
import type { ProjectRef } from '@/lib/types';
import { ProjectSelect } from './project-select';

function useElapsed(base: number | undefined, updatedAt: number, running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (base === undefined) return 0;
  return base + Math.max(0, Math.floor((now - updatedAt) / 1000));
}

export function TimerCard({ timezone, disabled }: { timezone: string; disabled?: boolean }) {
  const orgId = useCurrentOrgId();
  const qc = useQueryClient();
  const timer = useTimer();
  const favorites = useFavorites();
  const recent = useRecent();
  const invalidate = useInvalidateWork();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const running = timer.data?.running ?? null;
  const elapsed = useElapsed(running?.elapsedSec, timer.dataUpdatedAt, !!running);

  const start = useMutation({
    mutationFn: (body: { projectId: string | null; rawText: string; kind?: 'WORK' | 'BREAK' }) =>
      body.kind === 'BREAK'
        ? api(`/orgs/${orgId}/timer/break`, { method: 'POST', idempotent: true })
        : api(`/orgs/${orgId}/timer/start`, {
            method: 'POST',
            body: { projectId: body.projectId, rawText: body.rawText, kind: 'WORK' },
            idempotent: true,
          }),
    onSuccess: async (_, body) => {
      setText('');
      await invalidate();
      toast.success(
        body.kind === 'BREAK'
          ? '휴식을 시작했습니다.'
          : running
            ? '업무를 전환했습니다.'
            : '업무를 시작했습니다.',
      );
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const stop = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/timer/stop`, { method: 'POST', body: {}, idempotent: true }),
    onSuccess: async () => {
      await invalidate();
      toast.success('업무를 종료했습니다. 보고 문장을 확인하세요.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const addFav = useMutation({
    mutationFn: (body: { projectId: string | null; label: string; rawText: string }) =>
      api(`/orgs/${orgId}/favorites`, { method: 'POST', body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['favorites'] });
      toast.success('즐겨찾기에 추가했습니다.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const removeFav = useMutation({
    mutationFn: (id: string) => api(`/orgs/${orgId}/favorites/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['favorites'] }),
  });

  const busy = start.isPending || stop.isPending;
  const startNew = () => {
    if (!text.trim() && !projectId) {
      toast.error('업무 내용이나 프로젝트를 입력하세요.');
      return;
    }
    start.mutate({ projectId, rawText: text.trim() });
  };
  const label = (p: ProjectRef | null, raw: string) =>
    [p?.name, raw].filter(Boolean).join(' · ') || '업무';

  return (
    <Card className={running ? 'border-running/40' : undefined}>
      <div className="p-4 sm:p-5">
        {running ? (
          <div className="flex flex-wrap items-center gap-4" data-testid="timer-running">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-running opacity-60" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-running" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {running.kind === 'BREAK' ? (
                    <Badge tone="neutral">휴식</Badge>
                  ) : running.project ? (
                    <Badge tone="brand">{running.project.name}</Badge>
                  ) : (
                    <Badge tone="warning">프로젝트 미지정</Badge>
                  )}
                  <span className="text-xs text-fg-3">
                    {fmtTime(running.startedAt, timezone)} 시작
                  </span>
                </div>
                <p className="mt-1 truncate text-[15px] font-medium">
                  {running.rawText || (running.kind === 'BREAK' ? '휴식' : '내용 없음')}
                </p>
              </div>
            </div>
            <p className="font-mono text-3xl font-semibold tabular text-running" aria-live="off">
              {fmtClock(elapsed)}
            </p>
            <div className="flex gap-2">
              {running.kind === 'WORK' && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="즐겨찾기에 추가"
                  title="즐겨찾기에 추가"
                  onClick={() =>
                    addFav.mutate({
                      projectId: running.projectId,
                      label: label(running.project, running.rawText).slice(0, 60),
                      rawText: running.rawText,
                    })
                  }
                >
                  <Star className="h-4 w-4" />
                </Button>
              )}
              {running.kind === 'WORK' && (
                <Button
                  variant="secondary"
                  onClick={() => start.mutate({ projectId: null, rawText: '휴식', kind: 'BREAK' })}
                  disabled={busy || disabled}
                >
                  <Coffee className="h-4 w-4" /> 휴식
                </Button>
              )}
              <Button
                variant="running"
                onClick={() => stop.mutate()}
                loading={stop.isPending}
                disabled={disabled}
              >
                <Square className="h-4 w-4" /> 종료
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-fg-3">
            진행 중인 업무가 없습니다. 지금 하는 일을 키워드로 입력하고 시작하세요.
          </p>
        )}

        <form
          className="mt-4 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            startNew();
          }}
        >
          <ProjectSelect value={projectId} onChange={setProjectId} className="sm:w-56" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              running
                ? '다음 업무로 전환 (예: 삼성전자 패치 지원)'
                : '지금 하는 일 (예: 삼성전자 패치 지원)'
            }
            aria-label="업무 내용"
            maxLength={2000}
            className="min-w-0 sm:flex-1"
            disabled={disabled}
          />
          <Button type="submit" loading={start.isPending} disabled={disabled}>
            <Play className="h-4 w-4" /> {running ? '전환' : '시작'}
          </Button>
        </form>

        {favorites.data?.length || recent.data?.length ? (
          <div className="mt-3 space-y-2">
            {!!favorites.data?.length && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-fg-3">즐겨찾기</span>
                {favorites.data.map((f) => (
                  <span
                    key={f.id}
                    className="group inline-flex items-center rounded-full border border-border bg-surface-2 text-[13px]"
                  >
                    <button
                      className="py-1 pr-1 pl-2.5 hover:text-brand"
                      disabled={busy || disabled}
                      onClick={() => start.mutate({ projectId: f.projectId, rawText: f.rawText })}
                    >
                      {f.label}
                    </button>
                    <button
                      className="rounded-full p-1 pr-1.5 text-fg-3 hover:text-danger"
                      aria-label={`${f.label} 즐겨찾기 삭제`}
                      onClick={() => removeFav.mutate(f.id)}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {!!recent.data?.length && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-fg-3">최근</span>
                {recent.data.slice(0, 6).map((r, i) => (
                  <button
                    key={i}
                    className="rounded-full border border-border px-2.5 py-1 text-[13px] text-fg-2 hover:border-brand hover:text-brand"
                    disabled={busy || disabled}
                    onClick={() => start.mutate({ projectId: r.projectId, rawText: r.rawText })}
                  >
                    {label(r.project, r.rawText)}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
