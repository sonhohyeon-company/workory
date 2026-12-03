'use client';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { ThemeToggle } from '@/components/app/theme-toggle';
import { Select } from '@/components/ui/form';
import { ErrorState, Loading } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { cn } from '@/lib/cn';
import { navFor } from '@/lib/nav';
import { useMe, useOrg, useOrgStore } from '@/lib/org';
import { ORG_ROLE_LABELS } from '@workory/shared';

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const qc = useQueryClient();
  const me = useMe();
  const org = useOrg();
  const setOrgId = useOrgStore((s) => s.setOrgId);

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401)
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [me.error, pathname, router]);

  if (me.isPending || (org.orgId && org.isPending)) return <Loading className="min-h-screen" />;
  if (me.isError) {
    if (me.error instanceof ApiError && me.error.status === 401)
      return <Loading className="min-h-screen" />;
    return <ErrorState message="서버에 연결할 수 없습니다." onRetry={() => me.refetch()} />;
  }
  if (!org.orgId) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-fg-2">
        소속된 조직이 없습니다. 관리자에게 초대를 요청하세요.
      </div>
    );
  }

  const nav = navFor(org.data);
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    qc.clear();
    router.replace('/login');
  };
  const myOrg = me.data.organizations.find((o) => o.id === org.orgId);

  return (
    <div className="min-h-screen bg-bg">
      {/* 데스크톱 사이드바 */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface lg:flex">
        <div className="flex h-14 items-center gap-2 border-b border-border px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
            W
          </div>
          <span className="font-semibold">{BRAND.name}</span>
        </div>
        <div className="px-3 pt-3">
          {me.data.organizations.length > 1 ? (
            <Select
              aria-label="조직 선택"
              value={org.orgId}
              onChange={(e) => {
                setOrgId(e.target.value);
                qc.invalidateQueries();
              }}
            >
              {me.data.organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          ) : (
            <p className="truncate px-2 text-[13px] font-medium text-fg-2">{myOrg?.name}</p>
          )}
        </div>
        <nav className="flex-1 space-y-0.5 px-3 py-3" aria-label="주 메뉴">
          {nav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors',
                  active
                    ? 'bg-brand-soft font-medium text-brand-text'
                    : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                )}
                aria-current={active ? 'page' : undefined}
              >
                <item.icon className="h-4 w-4" /> {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2 px-1">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{me.data.user.name}</p>
              <p className="truncate text-xs text-fg-3">
                {org.data ? ORG_ROLE_LABELS[org.data.myRole] : ''}
              </p>
            </div>
            <ThemeToggle />
            <button
              onClick={logout}
              className="rounded-lg p-2 text-fg-3 hover:bg-surface-2 hover:text-fg"
              aria-label="로그아웃"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* 모바일 상단바 */}
      <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-border bg-surface/90 px-4 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-brand text-xs font-bold text-white">
            W
          </div>
          <span className="text-sm font-semibold">{myOrg?.name ?? BRAND.name}</span>
        </div>
        <div className="flex items-center">
          <ThemeToggle />
          <button onClick={logout} className="rounded-lg p-2 text-fg-3" aria-label="로그아웃">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="pb-24 lg:pb-10 lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:py-8">{children}</div>
      </main>

      {/* 모바일 하단 탭 */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, nav.filter((n) => n.mobile).length + 1)}, minmax(0, 1fr))`,
        }}
        aria-label="하단 메뉴"
      >
        {nav
          .filter((n) => n.mobile)
          .map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center gap-0.5 py-2 text-[11px]',
                  active ? 'text-brand' : 'text-fg-3',
                )}
              >
                <item.icon className="h-5 w-5" /> {item.label}
              </Link>
            );
          })}
        <Link
          href="/more"
          className={cn(
            'flex flex-col items-center gap-0.5 py-2 text-[11px]',
            pathname === '/more' ? 'text-brand' : 'text-fg-3',
          )}
        >
          <span className="text-lg leading-5">···</span> 더보기
        </Link>
      </nav>
    </div>
  );
}
