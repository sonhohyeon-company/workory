'use client';
import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { manageableTeams } from './nav';
import { useOrg } from './org';

const useTeamStore = create<{ teamId: string | null; set: (id: string) => void }>()(
  persist((set) => ({ teamId: null, set: (teamId) => set({ teamId }) }), { name: 'workory-team' }),
);

/** 팀장/관리자 화면에서 선택된 팀 */
export function useSelectedTeam() {
  const org = useOrg();
  const all = manageableTeams(org.data);
  // 내가 팀장인 팀 → 소속 팀 → 나머지 순서
  const rank = (id: string) =>
    org.data?.managedTeamIds.includes(id) ? 0 : org.data?.myTeamIds.includes(id) ? 1 : 2;
  const teams = [...all].sort((a, b) => rank(a.id) - rank(b.id));
  const stored = useTeamStore((s) => s.teamId);
  const set = useTeamStore((s) => s.set);
  const teamId = stored && teams.some((t) => t.id === stored) ? stored : (teams[0]?.id ?? null);
  useEffect(() => {
    if (teamId && teamId !== stored) set(teamId);
  }, [teamId, stored, set]);
  return { teams, teamId, setTeamId: set, org };
}
