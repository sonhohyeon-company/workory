'use client';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { api } from './api';
import type { Me, OrgDetail } from './types';

interface OrgState {
  orgId: string | null;
  setOrgId: (id: string | null) => void;
}

export const useOrgStore = create<OrgState>()(
  persist((set) => ({ orgId: null, setOrgId: (orgId) => set({ orgId }) }), { name: 'workory-org' }),
);

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/auth/me'),
    retry: false,
    staleTime: 60_000,
  });
}

/** 현재 조직 ID. 저장된 값이 내 조직 목록에 없으면 첫 조직을 사용한다 (서버가 매 요청 멤버십을 다시 검증). */
export function useCurrentOrgId(): string | null {
  const { data } = useMe();
  const stored = useOrgStore((s) => s.orgId);
  if (!data) return null;
  const orgs = data.organizations;
  if (stored && orgs.some((o) => o.id === stored)) return stored;
  return orgs[0]?.id ?? null;
}

export function useOrg() {
  const orgId = useCurrentOrgId();
  const q = useQuery({
    queryKey: ['org', orgId],
    queryFn: () => api<OrgDetail>(`/orgs/${orgId}`),
    enabled: !!orgId,
    staleTime: 60_000,
  });
  return { orgId, ...q };
}

/** 조직 범위 API 경로 */
export function useOrgPath() {
  const orgId = useCurrentOrgId();
  return (path: string) => `/orgs/${orgId}${path}`;
}

export function isOrgAdminRole(role?: string) {
  return role === 'OWNER' || role === 'ADMIN';
}
