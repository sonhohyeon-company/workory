/**
 * 자연어 일괄 입력 파서 (규칙 기반).
 * 예: "9시부터 11시까지 삼성전자 패치 지원하고 12시까지 회의, 오후 1시부터 4시까지 SK 개발, 6시까지 테스트"
 * 결과는 초안이며 needsConfirmation 항목은 사용자가 확인하기 전 확정하지 않는다.
 */
import type { ParseOutput, ParsedItem } from '@workory/shared';

export interface ProjectRef {
  id: string;
  name: string;
  code: string;
  clientName?: string | null;
  aliases?: string[];
}

interface TimeToken {
  index: number;
  length: number;
  hour: number;
  minute: number;
  meridiem: 'AM' | 'PM' | null;
  role: 'start' | 'end' | 'unknown';
}

const TIME_RE =
  /(오전|오후|아침|낮|저녁|밤)?\s*(\d{1,2})\s*(?:시\s*(?:(\d{1,2})\s*분|(반))?|:(\d{2}))(\s*(?:부터|에서|~|-|–|까지))?/g;

const BREAK_RE = /(점심|식사|휴식|브레이크|break)/i;

export function splitSegments(text: string): string[] {
  return text
    .split(/[,，\n;]|\.\s+|(?<=[가-힣])(?:하고|했고|한\s*뒤|한\s*후)\s+|그리고\s+|다음에\s+|이후\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractTimes(segment: string): TimeToken[] {
  const tokens: TimeToken[] = [];
  for (const m of segment.matchAll(TIME_RE)) {
    const hour = Number(m[2]);
    const minute = m[4] ? 30 : Number(m[3] ?? m[5] ?? 0);
    if (hour > 24 || minute > 59) continue;
    const marker = (m[6] ?? '').trim();
    const word = m[1];
    const meridiem = word === '오전' || word === '아침' ? 'AM' : word ? 'PM' : null;
    tokens.push({
      index: m.index ?? 0,
      length: m[0].length,
      hour,
      minute,
      meridiem,
      role: marker === '까지' ? 'end' : marker ? 'start' : 'unknown',
    });
  }
  // '9시~11시' 처럼 표지가 없는 두 번째 값은 종료로 본다
  if (tokens.length >= 2) {
    if (tokens[0]!.role === 'unknown') tokens[0]!.role = 'start';
    if (tokens[1]!.role === 'unknown' || tokens[1]!.role === 'start') tokens[1]!.role = 'end';
  } else if (tokens.length === 1 && tokens[0]!.role === 'unknown') {
    tokens[0]!.role = 'start';
  }
  return tokens;
}

const toMin = (h: number, m: number) => h * 60 + m;
const fmt = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * 오전/오후 해석. cursor(직전 종료 시각, 분) 이후의 가장 이른 해석을 선택한다.
 * 근거가 부족하면 ambiguous=true 로 확인 질문을 만든다.
 */
function resolve(
  token: TimeToken,
  cursor: number | null,
  carryPm: boolean,
): { minutes: number; ambiguous: boolean } {
  const { hour, minute } = token;
  if (hour === 0 || hour >= 13) return { minutes: toMin(hour % 24, minute), ambiguous: false };
  if (token.meridiem === 'AM') return { minutes: toMin(hour === 12 ? 0 : hour, minute), ambiguous: false };
  if (token.meridiem === 'PM' || (carryPm && hour < 12)) {
    return { minutes: toMin(hour === 12 ? 12 : hour + 12, minute), ambiguous: false };
  }
  const candidates = hour === 12 ? [toMin(12, minute)] : [toMin(hour, minute), toMin(hour + 12, minute)];
  if (cursor === null) {
    // 업무 시작 관례: 7~12시는 오전/정오, 1~6시는 오후로 추정하되 확인 요청
    if (hour >= 7) return { minutes: candidates[0]!, ambiguous: false };
    return { minutes: candidates[1] ?? candidates[0]!, ambiguous: true };
  }
  const after = candidates.filter((c) => c >= cursor);
  if (after.length === 0) return { minutes: candidates[candidates.length - 1]!, ambiguous: true };
  return { minutes: after[0]!, ambiguous: false };
}

function matchProjects(segment: string, projects: ProjectRef[]) {
  const lower = segment.toLowerCase();
  const scored: Array<{ project: ProjectRef; score: number; term: string }> = [];
  for (const p of projects) {
    const terms: Array<[string, number]> = [
      [p.name, 1],
      ...(p.aliases ?? []).map((a): [string, number] => [a, 0.9]),
      [p.clientName ?? '', 0.85],
      [p.code, 0.8],
    ];
    for (const [term, score] of terms) {
      if (!term || term.length < 2) continue;
      if (lower.includes(term.toLowerCase())) {
        scored.push({ project: p, score, term });
        break;
      }
    }
  }
  scored.sort((a, b) => b.score - a.score || b.term.length - a.term.length);
  return scored;
}

export function parseNaturalLanguage(text: string, projects: ProjectRef[]): ParseOutput {
  const items: ParsedItem[] = [];
  const warnings: string[] = [];
  let cursor: number | null = null;
  let lastProject: ProjectRef | null = null;

  for (const segment of splitSegments(text)) {
    const tokens = extractTimes(segment);
    const questions: string[] = [];
    let carryPm = false;
    let start: number | null = null;
    let end: number | null = null;
    let ambiguous = false;

    for (const t of tokens) {
      const r = resolve(t, t.role === 'end' && start !== null ? start : cursor, carryPm);
      if (t.meridiem === 'PM') carryPm = true;
      ambiguous ||= r.ambiguous;
      if (t.role === 'start' && start === null) start = r.minutes;
      else if (t.role === 'end' && end === null) end = r.minutes;
    }

    let timeConfidence: ParsedItem['timeConfidence'] = ambiguous ? 'inferred' : 'explicit';
    if (start === null && end !== null) {
      if (cursor !== null) start = cursor; // "12시까지 회의" → 직전 업무 종료부터
      else {
        questions.push('시작 시각을 입력해 주세요.');
        timeConfidence = 'missing';
      }
    }
    if (start !== null && end === null) {
      questions.push('종료 시각을 입력해 주세요.');
      timeConfidence = 'missing';
    }
    if (start === null && end === null) {
      questions.push('시간 정보를 찾지 못했습니다. 시작/종료 시각을 입력해 주세요.');
      timeConfidence = 'missing';
    }
    if (start !== null && end !== null && end <= start) {
      questions.push('종료 시각이 시작 시각보다 빠릅니다. 시간을 확인해 주세요.');
      ambiguous = true;
      timeConfidence = 'inferred';
    }
    if (ambiguous && !questions.some((q) => q.includes('오전'))) {
      questions.push('오전/오후가 맞는지 확인해 주세요.');
    }

    // 업무 내용: 시간 표현 제거
    let content = segment;
    for (const t of [...tokens].sort((a, b) => b.index - a.index)) {
      content = content.slice(0, t.index) + ' ' + content.slice(t.index + t.length);
    }
    content = content.replace(/동안|사이에?/g, ' ');

    const matches = matchProjects(content, projects);
    const top = matches[0];
    const tied = top ? matches.filter((m) => m.term === top.term) : [];
    let projectId: string | null = null;
    let candidates = matches.map((m) => ({ id: m.project.id, name: m.project.name, score: m.score }));
    const kind: ParsedItem['kind'] = BREAK_RE.test(content) ? 'BREAK' : 'WORK';

    if (top) {
      content = content.split(top.term).join(' ');
      if (tied.length === 1) {
        projectId = top.project.id;
        lastProject = top.project;
      } else {
        questions.push(`‘${top.term}’에 해당하는 프로젝트가 여러 개입니다. 프로젝트를 선택해 주세요.`);
      }
    } else if (kind === 'WORK') {
      if (lastProject) {
        candidates = [{ id: lastProject.id, name: lastProject.name, score: 0.5 }];
        questions.push(`이전 업무와 같은 프로젝트(${lastProject.name})인지 확인해 주세요.`);
      } else {
        questions.push('프로젝트를 선택해 주세요.');
      }
    }
    content = content.replace(/\s+/g, ' ').replace(/^[\s,.]+|[\s,.]+$/g, '').trim();
    if (!content) questions.push('업무 내용을 입력해 주세요.');

    items.push({
      startTime: start !== null ? fmt(start) : null,
      endTime: end !== null ? fmt(end) : null,
      timeConfidence,
      content,
      kind,
      projectId,
      projectCandidates: candidates.slice(0, 5),
      questions,
      needsConfirmation: questions.length > 0 || timeConfidence !== 'explicit',
    });
    if (end !== null) cursor = end;
  }

  // 빈 시간 / 겹침 경고
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1]!;
    const cur = items[i]!;
    if (!prev.endTime || !cur.startTime) continue;
    if (cur.startTime > prev.endTime) warnings.push(`${prev.endTime}~${cur.startTime} 기록이 없습니다. (휴식 여부 확인)`);
    if (cur.startTime < prev.endTime) warnings.push(`${cur.startTime}~${prev.endTime} 시간이 겹칩니다.`);
  }
  return { items, warnings };
}
