import {
  BarChart3,
  CalendarCheck2,
  FileText,
  FolderKanban,
  Settings,
  Timer,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { OrgDetail } from './types';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  mobile?: boolean;
}

/** 권한에 따라 실제로 사용 가능한 메뉴만 노출한다 (미구현 메뉴는 표시하지 않음). */
export function navFor(org: OrgDetail | undefined): NavItem[] {
  if (!org) return [];
  const role = org.myRole;
  const admin = role === 'OWNER' || role === 'ADMIN';
  const manager = admin || org.managedTeamIds.length > 0;
  const viewer = role === 'VIEWER';
  const items: NavItem[] = [];
  if (!viewer) {
    items.push({ href: '/today', label: '오늘 기록', icon: Timer, mobile: true });
    items.push({ href: '/reports', label: '내 보고', icon: FileText, mobile: true });
  }
  if (manager) items.push({ href: '/team', label: '팀 현황', icon: BarChart3, mobile: true });
  if (manager || (viewer && org.myTeamIds.length > 0))
    items.push({ href: '/weekly', label: '주간보고', icon: CalendarCheck2, mobile: true });
  items.push({ href: '/projects', label: '프로젝트', icon: FolderKanban });
  if (manager) items.push({ href: '/members', label: '구성원', icon: Users });
  if (admin) items.push({ href: '/settings', label: '설정', icon: Settings });
  return items;
}

/** 팀장/관리자가 볼 수 있는 팀 목록 */
export function manageableTeams(org: OrgDetail | undefined) {
  if (!org) return [];
  const admin = org.myRole === 'OWNER' || org.myRole === 'ADMIN';
  if (admin) return org.teams;
  if (org.myRole === 'VIEWER') return org.teams.filter((t) => org.myTeamIds.includes(t.id));
  return org.teams.filter((t) => org.managedTeamIds.includes(t.id));
}
