/**
 * 추천 태그 → 보고 문장 조합.
 * 추천 태그는 기본 미선택이며, 팀원이 실제 수행했다고 선택한 태그만 문장에 포함된다.
 * 같은 group 의 태그가 2개 이상 선택되면 그룹 템플릿으로 한 문장으로 합친다.
 */
export interface SuggestedTag {
  label: string;
  sentence: string;
  group?: string | undefined;
  noun?: string | undefined;
}

export const TAG_GROUP_TEMPLATES: Record<string, (nouns: string[]) => string> = {
  defect: (nouns) => `소프트웨어 ${nouns.join(' 및 ')} 관련 기술지원`,
  verification: (nouns) => `${nouns.join(' 및 ')} 수행`,
};

export function composeBullets(
  baseBullets: string[],
  tags: SuggestedTag[],
  selectedLabels: string[],
): string[] {
  const selected = new Set(selectedLabels);
  const out: string[] = [...baseBullets];
  const handledGroups = new Set<string>();
  for (const tag of tags) {
    if (!selected.has(tag.label)) continue;
    const group = tag.group;
    const template = group ? TAG_GROUP_TEMPLATES[group] : undefined;
    if (group && template) {
      if (handledGroups.has(group)) continue;
      const members = tags.filter((t) => t.group === group && selected.has(t.label));
      handledGroups.add(group);
      if (members.length >= 2 && members.every((m) => m.noun)) {
        out.push(template(members.map((m) => m.noun as string)));
        continue;
      }
      for (const m of members) out.push(m.sentence);
      continue;
    }
    out.push(tag.sentence);
  }
  return dedupe(out);
}

export function dedupe(lines: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const key = line.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}
