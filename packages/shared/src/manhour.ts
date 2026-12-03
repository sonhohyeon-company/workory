/** 공수 환산. 합계는 항상 정수 초로 계산하고 표시할 때만 반올림한다. */
export interface ManHourPolicy {
  /** 1 M/D 에 해당하는 시간 */
  hoursPerManDay: number;
  /** 1 M/M 에 해당하는 일수 */
  daysPerManMonth: number;
}

export const DEFAULT_MANHOUR_POLICY: ManHourPolicy = { hoursPerManDay: 8, daysPerManMonth: 20 };

const round = (v: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

export function toManHours(sec: number, digits = 2): number {
  return round(sec / 3600, digits);
}

export function toManDays(sec: number, policy: ManHourPolicy = DEFAULT_MANHOUR_POLICY, digits = 2) {
  return round(sec / 3600 / policy.hoursPerManDay, digits);
}

export function toManMonths(sec: number, policy: ManHourPolicy = DEFAULT_MANHOUR_POLICY, digits = 3) {
  return round(sec / 3600 / policy.hoursPerManDay / policy.daysPerManMonth, digits);
}

/** 9000 → '2시간 30분' */
export function formatDuration(sec: number): string {
  const totalMin = Math.floor(sec / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
}

/** 9000 → '2:30' */
export function formatHm(sec: number): string {
  const totalMin = Math.floor(sec / 60);
  return `${Math.floor(totalMin / 60)}:${String(totalMin % 60).padStart(2, '0')}`;
}
