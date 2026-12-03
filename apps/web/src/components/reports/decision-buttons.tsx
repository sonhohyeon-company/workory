'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/form';
import { toast } from '@/components/ui/toast';
import { api, errorMessage } from '@/lib/api';
import { useCurrentOrgId } from '@/lib/org';

export function DecisionButtons({
  reportId,
  userName,
  size = 'md',
}: {
  reportId: string;
  userName: string;
  size?: 'sm' | 'md';
}) {
  const orgId = useCurrentOrgId();
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const done = async (msg: string) => {
    await Promise.all(
      ['report', 'team-status', 'pending', 'dashboard'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    );
    toast.success(msg);
  };
  const approve = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/daily-reports/${reportId}/approve`, { method: 'POST', body: {} }),
    onSuccess: () => done(`${userName}님의 보고를 승인했습니다.`),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reject = useMutation({
    mutationFn: () =>
      api(`/orgs/${orgId}/daily-reports/${reportId}/reject`, {
        method: 'POST',
        body: { reason: reason.trim() },
      }),
    onSuccess: async () => {
      setRejecting(false);
      setReason('');
      await done(`${userName}님의 보고를 반려했습니다.`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <>
      <div className="flex gap-2">
        <Button size={size} variant="secondary" onClick={() => setRejecting(true)}>
          <X className="h-4 w-4" /> 반려
        </Button>
        <Button
          size={size}
          onClick={() => approve.mutate()}
          loading={approve.isPending}
          data-testid="approve-report"
        >
          <Check className="h-4 w-4" /> 승인
        </Button>
      </div>
      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="보고 반려"
        description="반려하면 작성자가 기록을 수정해 다시 제출할 수 있습니다. 이전 제출본은 보존됩니다."
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejecting(false)}>
              취소
            </Button>
            <Button
              variant="danger"
              onClick={() => reject.mutate()}
              loading={reject.isPending}
              disabled={!reason.trim()}
            >
              반려
            </Button>
          </>
        }
      >
        <Field label="반려 사유" htmlFor="reject-reason">
          <Textarea
            id="reject-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
            placeholder="수정이 필요한 내용을 구체적으로 적어주세요."
          />
        </Field>
      </Dialog>
    </>
  );
}
