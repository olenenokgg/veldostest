import { addDays, format, parseISO, startOfWeek } from "date-fns";

export function scheduleWeek(date: string) {
  const monday = startOfWeek(parseISO(date), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, index) => format(addDays(monday, index), "yyyy-MM-dd"));
}

export function canEditSchedule(roles: readonly string[]) {
  return roles.some(role => ["owner", "boss", "manager"].includes(role));
}

export function canViewSchedule(roles: readonly string[]) {
  return roles.some(role => ["owner", "boss", "manager", "repair_master"].includes(role));
}