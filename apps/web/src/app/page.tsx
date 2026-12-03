'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Loading } from '@/components/ui/states';
import { useMe } from '@/lib/org';

export default function Home() {
  const router = useRouter();
  const { data, isError, isPending } = useMe();
  useEffect(() => {
    if (isPending) return;
    router.replace(isError || !data ? '/login' : '/today');
  }, [data, isError, isPending, router]);
  return <Loading className="min-h-screen" />;
}
