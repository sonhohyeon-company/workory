'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useCurrentOrgId } from './org';
import type { DaySummary, Favorite, Project, RecentTask, WorkLog } from './types';

export function useDay(date: string) {
  const orgId = useCurrentOrgId();
  return useQuery({
    queryKey: ['day', orgId, date],
    queryFn: () => api<DaySummary>(`/orgs/${orgId}/me/day?date=${date}`),
    enabled: !!orgId,
  });
}

export function useTimer() {
  const orgId = useCurrentOrgId();
  return useQuery({
    queryKey: ['timer', orgId],
    queryFn: () =>
      api<{ running: WorkLog | null; runningInOtherOrg?: boolean }>(`/orgs/${orgId}/timer`),
    enabled: !!orgId,
    refetchInterval: 60_000,
  });
}

export function useProjects(all = false) {
  const orgId = useCurrentOrgId();
  return useQuery({
    queryKey: ['projects', orgId, all],
    queryFn: () => api<Project[]>(`/orgs/${orgId}/projects${all ? '?status=all' : ''}`),
    enabled: !!orgId,
    staleTime: 60_000,
  });
}

export function useFavorites() {
  const orgId = useCurrentOrgId();
  return useQuery({
    queryKey: ['favorites', orgId],
    queryFn: () => api<Favorite[]>(`/orgs/${orgId}/favorites`),
    enabled: !!orgId,
  });
}

export function useRecent() {
  const orgId = useCurrentOrgId();
  return useQuery({
    queryKey: ['recent', orgId],
    queryFn: () => api<RecentTask[]>(`/orgs/${orgId}/work-logs/recent`),
    enabled: !!orgId,
    staleTime: 60_000,
  });
}

/** 업무 기록 변경 후 관련 캐시 갱신 */
export function useInvalidateWork() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['day'] }),
      qc.invalidateQueries({ queryKey: ['timer'] }),
      qc.invalidateQueries({ queryKey: ['recent'] }),
      qc.invalidateQueries({ queryKey: ['precheck'] }),
    ]);
}
