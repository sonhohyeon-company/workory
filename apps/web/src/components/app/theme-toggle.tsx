'use client';
import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains('dark')), []);
  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('workory-theme', next ? 'dark' : 'light');
    } catch {
      // 저장 불가 환경은 무시
    }
    setDark(next);
  };
  return (
    <button
      onClick={toggle}
      className="rounded-lg p-2 text-fg-3 hover:bg-surface-2 hover:text-fg"
      aria-label={dark ? '라이트 모드' : '다크 모드'}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
