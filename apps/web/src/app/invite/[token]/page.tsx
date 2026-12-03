'use client';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Loading } from '@/components/ui/states';
import { api, errorMessage } from '@/lib/api';
import { useMe, useOrgStore } from '@/lib/org';
import AuthLayout from '../../(auth)/layout';

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const setOrgId = useOrgStore((s) => s.setOrgId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me.isPending) return <Loading className="min-h-screen" />;

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ organizationId?: string }>('/auth/invitations/accept', {
        method: 'POST',
        body: { token },
      });
      if (res?.organizationId) setOrgId(res.organizationId);
      await qc.invalidateQueries();
      router.replace('/today');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div className="space-y-4">
        <h2 className="text-base font-semibold">조직 초대</h2>
        {me.data ? (
          <>
            <p className="text-sm text-fg-2">
              <b>{me.data.user.email}</b> 계정으로 초대를 수락합니다. 초대받은 이메일과 일치해야
              합니다.
            </p>
            {error && (
              <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
                {error}
              </p>
            )}
            <Button className="w-full" size="lg" onClick={accept} loading={busy}>
              초대 수락
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-fg-2">초대를 수락하려면 가입하거나 로그인하세요.</p>
            <Link href={`/signup?invite=${encodeURIComponent(token)}`} className="block">
              <Button className="w-full" size="lg">
                가입하고 수락
              </Button>
            </Link>
            <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="block">
              <Button variant="secondary" className="w-full" size="lg">
                기존 계정으로 로그인
              </Button>
            </Link>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
