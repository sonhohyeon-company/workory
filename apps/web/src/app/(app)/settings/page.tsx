'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/form';
import { Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useOrg } from '@/lib/org';

interface Glossary {
  id: string;
  term: string;
  expression: string;
  synonyms: string[];
  isActive: boolean;
}
interface Usage {
  externalCalls: number;
  monthlyLimit: number;
  externalAiEnabled: boolean;
  providerConfigured: string;
  rows: Array<{
    provider: string;
    model: string;
    feature: string;
    status: string;
    count: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  }>;
}

function OrgSettings() {
  const org = useOrg();
  const qc = useQueryClient();
  const o = org.data?.organization;
  const owner = org.data?.myRole === 'OWNER';
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api(`/orgs/${org.orgId}/settings`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org'] });
      await qc.invalidateQueries({ queryKey: ['ai-usage'] });
      setDraft({});
      toast.success('설정을 저장했습니다.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!o) return <Loading />;
  const v = <K extends keyof typeof o>(k: K) =>
    (k in draft ? draft[k as string] : o[k]) as (typeof o)[K];
  const set = (k: string, val: unknown) => setDraft((d) => ({ ...d, [k]: val }));
  return (
    <Card>
      <CardHeader
        title="조직 설정"
        description={owner ? undefined : '조직 소유자만 변경할 수 있습니다.'}
      />
      <CardBody className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="조직 이름" htmlFor="s-name">
            <Input
              id="s-name"
              value={v('name')}
              disabled={!owner}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <Field label="시간대" htmlFor="s-tz" hint="IANA 시간대 (예: Asia/Seoul)">
            <Input
              id="s-tz"
              value={v('timezone')}
              disabled={!owner}
              onChange={(e) => set('timezone', e.target.value)}
            />
          </Field>
          <Field label="1 M/D 기준 시간" htmlFor="s-hpd">
            <Input
              id="s-hpd"
              type="number"
              min={1}
              max={24}
              value={v('hoursPerManDay')}
              disabled={!owner}
              onChange={(e) => set('hoursPerManDay', Number(e.target.value))}
            />
          </Field>
          <Field label="1 M/M 기준 일수" htmlFor="s-dpm">
            <Input
              id="s-dpm"
              type="number"
              min={1}
              max={31}
              value={v('daysPerManMonth')}
              disabled={!owner}
              onChange={(e) => set('daysPerManMonth', Number(e.target.value))}
            />
          </Field>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
            checked={v('allowOverlap')}
            disabled={!owner}
            onChange={(e) => set('allowOverlap', e.target.checked)}
          />
          <span>
            시간이 겹치는 기록 제출 허용{' '}
            <span className="block text-xs text-fg-3">
              끄면 겹치는 기록이 있을 때 일일보고를 제출할 수 없습니다.
            </span>
          </span>
        </label>
        <div className="rounded-lg border border-warning/40 bg-warning-soft/60 p-3.5">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
              checked={v('externalAiEnabled')}
              disabled={!owner}
              onChange={(e) => set('externalAiEnabled', e.target.checked)}
              data-testid="external-ai-toggle"
            />
            <span>
              <span className="flex items-center gap-1 font-medium">
                <ShieldAlert className="h-4 w-4 text-warning" /> 외부 AI 사용
              </span>
              <span className="mt-0.5 block text-xs text-fg-2">
                켜면 업무 원문·프로젝트명·고객사명이 문장 작성을 위해 외부 AI 제공자(Anthropic)로
                전송됩니다. 끄면 사내 규칙 기반으로만 작성합니다. 서버에 API 키가 설정되어 있어야
                동작합니다.
              </span>
            </span>
          </label>
          <div className="mt-3 max-w-xs">
            <Field label="월 외부 AI 호출 한도" htmlFor="s-limit">
              <Input
                id="s-limit"
                type="number"
                min={0}
                value={v('monthlyAiLimit')}
                disabled={!owner}
                onChange={(e) => set('monthlyAiLimit', Number(e.target.value))}
              />
            </Field>
          </div>
        </div>
        {owner && (
          <div className="flex justify-end">
            <Button
              onClick={() => save.mutate(draft)}
              loading={save.isPending}
              disabled={Object.keys(draft).length === 0}
            >
              저장
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function GlossarySettings() {
  const org = useOrg();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['glossary', org.orgId],
    queryFn: () => api<Glossary[]>(`/orgs/${org.orgId}/glossaries`),
    enabled: !!org.orgId,
  });
  const [term, setTerm] = useState('');
  const [expression, setExpression] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['glossary'] });
  const add = useMutation({
    mutationFn: () =>
      api(`/orgs/${org.orgId}/glossaries`, {
        method: 'POST',
        body: { term: term.trim(), expression: expression.trim() },
      }),
    onSuccess: async () => {
      setTerm('');
      setExpression('');
      await refresh();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/orgs/${org.orgId}/glossaries/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Card>
      <CardHeader
        title="용어 사전"
        description="팀에서 쓰는 약어를 보고서 표현으로 바꿉니다. 예: 패치 → SW 패치 관련 기술지원"
      />
      <CardBody className="space-y-3">
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="입력 용어"
            className="sm:w-40"
            aria-label="입력 용어"
          />
          <Input
            value={expression}
            onChange={(e) => setExpression(e.target.value)}
            placeholder="보고서 표현"
            className="flex-1"
            aria-label="보고서 표현"
          />
          <Button
            type="submit"
            variant="secondary"
            loading={add.isPending}
            disabled={!term.trim() || !expression.trim()}
          >
            <Plus className="h-4 w-4" /> 추가
          </Button>
        </form>
        {q.isPending ? (
          <Loading />
        ) : (
          <ul className="divide-y divide-border">
            {q.data?.map((g) => (
              <li key={g.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-32 shrink-0 font-medium">{g.term}</span>
                <span className="flex-1 text-fg-2">{g.expression}</span>
                {!g.isActive && <Badge>비활성</Badge>}
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`${g.term} 삭제`}
                  onClick={() => remove.mutate(g.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function AiUsage() {
  const org = useOrg();
  const q = useQuery({
    queryKey: ['ai-usage', org.orgId],
    queryFn: () => api<Usage>(`/orgs/${org.orgId}/ai/usage`),
    enabled: !!org.orgId,
  });
  if (!q.data) return null;
  const u = q.data;
  return (
    <Card>
      <CardHeader
        title="AI 사용량 (이번 달)"
        description={`서버 제공자: ${u.providerConfigured === 'mock' ? '규칙 기반 (외부 API 키 미설정)' : u.providerConfigured} · 외부 호출 ${u.externalCalls}/${u.monthlyLimit}`}
      />
      <CardBody>
        {u.rows.length === 0 ? (
          <p className="text-sm text-fg-3">이번 달 사용 기록이 없습니다.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-fg-3">
                <tr>
                  <th className="py-1.5 font-medium">제공자</th>
                  <th className="font-medium">기능</th>
                  <th className="font-medium">상태</th>
                  <th className="text-right font-medium">건수</th>
                  <th className="text-right font-medium">토큰(입/출)</th>
                  <th className="text-right font-medium">추정 비용</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {u.rows.map((r, i) => (
                  <tr key={i}>
                    <td className="py-1.5">
                      {r.provider} <span className="text-xs text-fg-3">{r.model}</span>
                    </td>
                    <td>{r.feature}</td>
                    <td>{r.status}</td>
                    <td className="text-right tabular">{r.count}</td>
                    <td className="text-right tabular">
                      {r.inputTokens}/{r.outputTokens}
                    </td>
                    <td className="text-right tabular">${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <div>
      <PageHeader title="설정" />
      <div className="space-y-5">
        <OrgSettings />
        <GlossarySettings />
        <AiUsage />
      </div>
    </div>
  );
}
