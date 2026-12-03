import { BRAND } from '@/lib/brand';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-10">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-lg font-bold text-white">
          W
        </div>
        <h1 className="text-xl font-semibold">
          {BRAND.name} <span className="font-normal text-fg-3">{BRAND.nameKo}</span>
        </h1>
        <p className="mt-1 text-sm text-fg-3">{BRAND.tagline}</p>
      </div>
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm">
        {children}
      </div>
    </div>
  );
}
