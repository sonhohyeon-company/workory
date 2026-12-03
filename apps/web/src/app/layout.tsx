import type { Metadata, Viewport } from 'next';
import { BRAND } from '@/lib/brand';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: `${BRAND.name} · ${BRAND.nameKo}`, template: `%s · ${BRAND.name}` },
  description: `${BRAND.tagline}. 업무 기록과 일일·주간 보고를 한 곳에서.`,
  applicationName: BRAND.name,
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f8fa' },
    { media: '(prefers-color-scheme: dark)', color: '#0f1115' },
  ],
};

// 첫 페인트 전에 테마를 적용해 깜빡임을 방지
const themeScript = `try{var t=localStorage.getItem('workory-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
