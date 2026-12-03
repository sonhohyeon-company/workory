import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Spinner } from './spinner';

export function Loading({
  label = '불러오는 중…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn('flex items-center justify-center gap-2 py-10 text-sm text-fg-3', className)}
      role="status"
    >
      <Spinner className="h-4 w-4" /> {label}
    </div>
  );
}

export function Empty({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}
    >
      {icon && <div className="mb-3 text-fg-3">{icon}</div>}
      <p className="text-sm font-medium text-fg-2">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-fg-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center" role="alert">
      <AlertTriangle className="h-5 w-5 text-danger" />
      <p className="text-sm text-fg-2">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="text-sm font-medium text-brand hover:underline">
          다시 시도
        </button>
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-2', className)} />;
}
