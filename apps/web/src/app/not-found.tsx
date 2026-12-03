import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-4xl font-semibold text-fg-3">404</p>
      <p className="text-sm text-fg-2">페이지를 찾을 수 없습니다.</p>
      <Link href="/" className="text-sm font-medium text-brand hover:underline">
        처음으로
      </Link>
    </div>
  );
}
