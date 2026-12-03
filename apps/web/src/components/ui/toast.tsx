'use client';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { create } from 'zustand';
import { cn } from '@/lib/cn';

interface ToastItem {
  id: number;
  tone: 'success' | 'error' | 'info';
  message: string;
}
interface ToastState {
  items: ToastItem[];
  push: (t: Omit<ToastItem, 'id'>) => void;
  dismiss: (id: number) => void;
}

let next = 1;
export const useToasts = create<ToastState>((set) => ({
  items: [],
  push: (t) => {
    const id = next++;
    set((s) => ({ items: [...s.items.slice(-3), { ...t, id }] }));
    setTimeout(
      () => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
      t.tone === 'error' ? 6000 : 3500,
    );
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

export const toast = {
  success: (message: string) => useToasts.getState().push({ tone: 'success', message }),
  error: (message: string) => useToasts.getState().push({ tone: 'error', message }),
  info: (message: string) => useToasts.getState().push({ tone: 'info', message }),
};

export function Toaster() {
  const { items, dismiss } = useToasts();
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4"
      aria-live="polite"
    >
      {items.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex w-full max-w-sm items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm shadow-lg',
            t.tone === 'error'
              ? 'border-danger/30 bg-danger-soft text-danger'
              : 'border-border bg-surface text-fg',
          )}
          role={t.tone === 'error' ? 'alert' : 'status'}
        >
          {t.tone === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          )}
          <span className="flex-1">{t.message}</span>
          <button
            onClick={() => dismiss(t.id)}
            aria-label="알림 닫기"
            className="text-fg-3 hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
