'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { signupSchema } from '@workory/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';

type Form = z.input<typeof signupSchema>;

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const invitationToken = params.get('invite') ?? undefined;
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(signupSchema),
    defaultValues: { invitationToken },
  });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await api('/auth/signup', {
        method: 'POST',
        body: {
          ...values,
          invitationToken,
          organizationName: invitationToken ? undefined : values.organizationName,
        },
      });
      await qc.invalidateQueries();
      router.replace('/today');
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div>
        <h2 className="text-base font-semibold">
          {invitationToken ? '초대 수락 · 가입' : '새 조직 만들기'}
        </h2>
        <p className="mt-1 text-[13px] text-fg-3">
          {invitationToken
            ? '초대받은 이메일로 가입하면 조직에 자동 합류합니다.'
            : '가입하면 조직 소유자로 시작하며, 이후 팀원을 초대할 수 있습니다.'}
        </p>
      </div>
      <Field label="이름" htmlFor="name" error={formState.errors.name && '이름을 입력하세요.'}>
        <Input id="name" autoComplete="name" {...register('name')} />
      </Field>
      <Field
        label="이메일"
        htmlFor="email"
        error={formState.errors.email && '이메일 형식을 확인하세요.'}
      >
        <Input id="email" type="email" autoComplete="email" {...register('email')} />
      </Field>
      <Field
        label="비밀번호"
        htmlFor="password"
        error={formState.errors.password?.message}
        hint="8자 이상"
      >
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          {...register('password')}
        />
      </Field>
      {!invitationToken && (
        <Field label="조직 이름" htmlFor="org" hint="회사 또는 팀 이름">
          <Input id="org" {...register('organizationName')} />
        </Field>
      )}
      {error && (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting}>
        가입하기
      </Button>
      <p className="text-center text-sm text-fg-3">
        이미 계정이 있나요?{' '}
        <Link href="/login" className="font-medium text-brand hover:underline">
          로그인
        </Link>
      </p>
    </form>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
