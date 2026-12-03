'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ORG_ROLE_LABELS, TEAM_ROLE_LABELS, type OrgRole, type TeamRole } from '@workory/shared';
import { Copy, Plus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { ErrorState, Loading } from '@/components/ui/states';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { isOrgAdminRole, useOrg } from '@/lib/org';

interface MemberRow {
  user: { id: string; name: string; email: string };
  role?: OrgRole;
  status?: string;
  teams: Array<{ id: string; name: string; role: TeamRole }>;
}
interface Invitation {
  id: string;
  email: string;
  role: OrgRole;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
}

export default function MembersPage() {
  const org = useOrg();
  const qc = useQueryClient();
  const admin = isOrgAdminRole(org.data?.myRole);
  const members = useQuery({
    queryKey: ['members', org.orgId],
    queryFn: () => api<MemberRow[]>(`/orgs/${org.orgId}/members`),
    enabled: !!org.orgId,
  });
  const invites = useQuery({
    queryKey: ['invitations', org.orgId],
    queryFn: () => api<Invitation[]>(`/orgs/${org.orgId}/invitations`),
    enabled: !!org.orgId && admin,
  });
  const [inviting, setInviting] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [form, setForm] = useState({ email: '', role: 'MEMBER', teamId: '', teamRole: 'MEMBER' });
  const [link, setLink] = useState<string | null>(null);

  const invite = useMutation({
    mutationFn: () =>
      api<{ invitePath: string }>(`/orgs/${org.orgId}/invitations`, {
        method: 'POST',
        body: {
          email: form.email.trim(),
          role: form.role,
          teamRole: form.teamRole,
          ...(form.teamId ? { teamId: form.teamId } : {}),
        },
      }),
    onSuccess: (res) => {
      setLink(`${window.location.origin}${res.invitePath}`);
      qc.invalidateQueries({ queryKey: ['invitations'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/orgs/${org.orgId}/invitations/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invitations'] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const createTeam = useMutation({
    mutationFn: () =>
      api(`/orgs/${org.orgId}/teams`, { method: 'POST', body: { name: teamName.trim() } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org'] });
      setTeamOpen(false);
      setTeamName('');
      toast.success('팀을 만들었습니다.');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pendingInvites = (invites.data ?? []).filter((i) => !i.acceptedAt && !i.revokedAt);
  const closeInvite = () => {
    setInviting(false);
    setLink(null);
    setForm({ email: '', role: 'MEMBER', teamId: '', teamRole: 'MEMBER' });
  };

  return (
    <div>
      <PageHeader
        title="구성원"
        description={org.data ? `팀 ${org.data.teams.length}개` : undefined}
        actions={
          admin && (
            <>
              <Button variant="secondary" onClick={() => setTeamOpen(true)}>
                <Plus className="h-4 w-4" /> 팀 추가
              </Button>
              <Button onClick={() => setInviting(true)}>
                <UserPlus className="h-4 w-4" /> 초대
              </Button>
            </>
          )
        }
      />
      <div className="space-y-5">
        <Card>
          {members.isPending ? (
            <Loading />
          ) : members.isError ? (
            <ErrorState message={errorMessage(members.error)} />
          ) : (
            <ul className="divide-y divide-border">
              {members.data.map((m) => (
                <li key={m.user.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{m.user.name}</p>
                    <p className="truncate text-xs text-fg-3">{m.user.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {m.teams.map((t) => (
                      <Badge key={t.id}>
                        {t.name} · {TEAM_ROLE_LABELS[t.role]}
                      </Badge>
                    ))}
                  </div>
                  {m.role && (
                    <Badge tone={m.role === 'OWNER' ? 'brand' : 'neutral'}>
                      {ORG_ROLE_LABELS[m.role]}
                    </Badge>
                  )}
                  {m.status === 'DISABLED' && <Badge tone="danger">비활성</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {admin && pendingInvites.length > 0 && (
          <Card>
            <CardHeader title="대기 중인 초대" />
            <CardBody>
              <ul className="space-y-2 text-sm">
                {pendingInvites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2">
                    <span>
                      {i.email}{' '}
                      <span className="text-xs text-fg-3">
                        · {ORG_ROLE_LABELS[i.role]} · {i.expiresAt.slice(0, 10)} 만료
                      </span>
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => revoke.mutate(i.id)}>
                      취소
                    </Button>
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>

      <Dialog
        open={inviting}
        onClose={closeInvite}
        title="구성원 초대"
        description="초대 링크는 한 번만 표시됩니다. 초대받은 이메일로 가입해야 수락할 수 있습니다."
        footer={
          link ? (
            <Button onClick={closeInvite}>완료</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={closeInvite}>
                취소
              </Button>
              <Button
                onClick={() => invite.mutate()}
                loading={invite.isPending}
                disabled={!form.email.trim()}
              >
                초대 링크 만들기
              </Button>
            </>
          )
        }
      >
        {link ? (
          <div className="space-y-2">
            <p className="text-sm text-fg-2">
              아래 링크를 초대할 분에게 전달하세요. (이메일 자동 발송은 아직 지원하지 않습니다.)
            </p>
            <div className="flex gap-2">
              <Input value={link} readOnly aria-label="초대 링크" />
              <Button
                variant="secondary"
                size="icon"
                aria-label="복사"
                onClick={() =>
                  navigator.clipboard.writeText(link).then(() => toast.success('복사했습니다.'))
                }
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="이메일" htmlFor="inv-email" className="sm:col-span-2">
              <Input
                id="inv-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Field label="조직 역할" htmlFor="inv-role">
              <Select
                id="inv-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                {(org.data?.myRole === 'OWNER'
                  ? ['ADMIN', 'MEMBER', 'VIEWER']
                  : ['MEMBER', 'VIEWER']
                ).map((r) => (
                  <option key={r} value={r}>
                    {ORG_ROLE_LABELS[r as OrgRole]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="팀" htmlFor="inv-team">
              <Select
                id="inv-team"
                value={form.teamId}
                onChange={(e) => setForm({ ...form, teamId: e.target.value })}
              >
                <option value="">나중에 배정</option>
                {org.data?.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            {form.teamId && (
              <Field label="팀 역할" htmlFor="inv-team-role">
                <Select
                  id="inv-team-role"
                  value={form.teamRole}
                  onChange={(e) => setForm({ ...form, teamRole: e.target.value })}
                >
                  <option value="MEMBER">팀원</option>
                  <option value="MANAGER">팀장</option>
                </Select>
              </Field>
            )}
          </div>
        )}
      </Dialog>
      <Dialog
        open={teamOpen}
        onClose={() => setTeamOpen(false)}
        title="팀 추가"
        footer={
          <>
            <Button variant="secondary" onClick={() => setTeamOpen(false)}>
              취소
            </Button>
            <Button
              onClick={() => createTeam.mutate()}
              loading={createTeam.isPending}
              disabled={!teamName.trim()}
            >
              만들기
            </Button>
          </>
        }
      >
        <Field label="팀 이름" htmlFor="team-name">
          <Input id="team-name" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
        </Field>
      </Dialog>
    </div>
  );
}
