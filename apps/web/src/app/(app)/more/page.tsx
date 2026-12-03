'use client';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { navFor } from '@/lib/nav';
import { useOrg } from '@/lib/org';

export default function MorePage() {
  const org = useOrg();
  const items = navFor(org.data);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">메뉴</h1>
      <Card className="divide-y divide-border">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="flex items-center gap-3 px-4 py-3.5 text-sm hover:bg-surface-2"
          >
            <item.icon className="h-4 w-4 text-fg-3" />
            <span className="flex-1">{item.label}</span>
            <ChevronRight className="h-4 w-4 text-fg-3" />
          </Link>
        ))}
      </Card>
    </div>
  );
}
