export const WD = ['일', '월', '화', '수', '목', '금', '토'];

export function fmt(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
export function parse(s) {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
export function dayOf(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}
export function todayStr(now = new Date()) {
  return fmt(dayOf(now));
}
export function mondayOf(d) {
  return addDays(d, -((d.getDay() + 6) % 7));
}
/** b - a in days (strings) */
export function diffDays(a, b) {
  return Math.round((parse(b) - parse(a)) / 86400000);
}
export function shift(s, n) {
  return fmt(addDays(parse(s), n));
}
export function label(s) {
  const d = parse(s);
  return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
}
