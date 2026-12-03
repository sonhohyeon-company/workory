import { Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { formatDuration, toManDays, toManHours } from '@workory/shared';
import type { WeeklyReportData } from './weekly-reports.service';

/** 스프레드시트 수식 삽입(CSV/Formula Injection) 방지 */
export function safeCell(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  const s = String(value);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

@Injectable()
export class ExportService {
  async weeklyXlsx(report: { team: { name: string }; periodStart: string; periodEnd: string; status: string; version: number; data: WeeklyReportData }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Workory';
    wb.created = new Date();
    const d = report.data;
    const policy = d.criteria.manHour;

    const header = (ws: ExcelJS.Worksheet) => {
      ws.getRow(1).font = { bold: true };
      ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF2F7' } };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    };

    const summary = wb.addWorksheet('요약');
    summary.columns = [{ width: 22 }, { width: 80 }];
    const rows: Array<[string, unknown]> = [
      ['팀', report.team.name],
      ['기간', `${report.periodStart} ~ ${report.periodEnd}`],
      ['상태 / 버전', `${report.status === 'APPROVED' ? '승인' : '초안'} / v${report.version}`],
      ['총 공수', `${formatDuration(d.totals.totalSec)} (${d.totals.manHours} M/H, ${d.totals.manDays} M/D)`],
      ['전주 대비', `${d.totals.diffSec >= 0 ? '+' : '-'}${formatDuration(Math.abs(d.totals.diffSec))}`],
      ['개요', d.narrative.overview],
      ['집계 기준', `${d.criteria.statuses.join(', ')} 상태 일일보고 기준. ${d.criteria.attribution}`],
      ['누락 보고', d.missingReports.length ? d.missingReports.map((m) => `${m.name}(${m.date})`).join(', ') : '없음'],
      ['차주 계획', d.nextWeekPlan.length ? d.nextWeekPlan.join('\n') : d.nextWeekPlanNote],
    ];
    for (const [k, v] of rows) summary.addRow([k, safeCell(v)]);
    summary.getColumn(1).font = { bold: true };
    summary.getColumn(2).alignment = { wrapText: true, vertical: 'top' };

    const projects = wb.addWorksheet('프로젝트별');
    projects.columns = [
      { header: '프로젝트', key: 'name', width: 28 },
      { header: '코드', key: 'code', width: 12 },
      { header: '고객사', key: 'client', width: 14 },
      { header: '공수(시간)', key: 'mh', width: 12 },
      { header: 'M/D', key: 'md', width: 8 },
      { header: '전주(시간)', key: 'prev', width: 12 },
      { header: '참여 인원', key: 'members', width: 30 },
      { header: '주요 업무', key: 'highlights', width: 60 },
      { header: '이슈', key: 'issues', width: 40 },
    ];
    for (const p of d.projects) {
      projects.addRow({
        name: safeCell(p.name),
        code: safeCell(p.code),
        client: safeCell(p.clientName),
        mh: p.manHours,
        md: p.manDays,
        prev: toManHours(p.prevSec),
        members: safeCell(p.members.map((m) => `${m.name} ${toManHours(m.sec)}h`).join(', ')),
        highlights: safeCell(p.highlights.map((h) => `- ${h}`).join('\n')),
        issues: safeCell(p.issues.map((i) => `- ${i.text}${i.resolution ? ` → ${i.resolution}` : ''}`).join('\n')),
      });
    }
    projects.getColumn('highlights').alignment = { wrapText: true, vertical: 'top' };
    projects.getColumn('issues').alignment = { wrapText: true, vertical: 'top' };
    header(projects);

    const members = wb.addWorksheet('팀원별');
    members.columns = [
      { header: '팀원', key: 'name', width: 14 },
      { header: '공수(시간)', key: 'mh', width: 12 },
      { header: 'M/D', key: 'md', width: 8 },
      { header: '제출 일수', key: 'days', width: 10 },
      { header: '프로젝트별', key: 'projects', width: 60 },
    ];
    for (const m of d.members) {
      members.addRow({
        name: safeCell(m.name),
        mh: toManHours(m.totalSec),
        md: toManDays(m.totalSec, policy),
        days: m.submittedDays,
        projects: safeCell(m.projects.map((p) => `${p.name} ${toManHours(p.sec)}h`).join(', ')),
      });
    }
    header(members);

    const sources = wb.addWorksheet('원본 근거');
    sources.columns = [
      { header: '프로젝트', key: 'project', width: 28 },
      { header: '업무 기록 ID', key: 'id', width: 40 },
    ];
    for (const p of d.projects) for (const id of p.sourceLogIds) sources.addRow({ project: safeCell(p.name), id });
    header(sources);

    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
