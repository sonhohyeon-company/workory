'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { loginSchema } from '@workory/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { api, errorMessage } from '@/lib/api';

type Form = z.input<typeof loginSchema>;

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(loginSchema),
  });
  const next = params.get('next');

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await api('/auth/login', { method: 'POST', body: values });
      await qc.invalidateQueries();
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/today');
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <h2 className="text-base font-semibold">로그인</h2>
      <Field
        label="이메일"
        htmlFor="email"
        error={formState.errors.email && '이메일 형식을 확인하세요.'}
      >
        <Input id="email" type="email" autoComplete="email" {...register('email')} />
      </Field>
      <Field label="비밀번호" htmlFor="password" error={formState.errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          {...register('password')}
        />
      </Field>
      {error && (
        <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting}>
        로그인
      </Button>
      <p className="text-center text-sm text-fg-3">
        처음이신가요?{' '}
        <Link href="/signup" className="font-medium text-brand hover:underline">
          조직 만들기
        </Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
