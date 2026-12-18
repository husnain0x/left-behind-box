export const hotelTimeZone = "Asia/Karachi";
export const dashboardBuckets = {
  claims: "Claims awaiting review",
  pickup: "Ready for pickup",
  expiring: "Hold expires in the next 7 days",
  donation: "Donation review",
  disputed: "Disputed",
  sensitive: "Manager approval",
};
export type DashboardBucket = keyof typeof dashboardBuckets;

export function hotelDate(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long", timeStyle: "medium", timeZone: hotelTimeZone,
  }).format(value) + " (hotel time)";
}

function duration(ms: number, round: (n: number) => number) {
  const units = [[86400000, "day"], [3600000, "hour"], [60000, "minute"]] as const;
  for (const [size, unit] of units) {
    if (ms >= size) {
      const amount = round(ms / size);
      return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
    }
  }
  return "less than a minute";
}

export function timeHeld(found: Date, end: Date) {
  return duration(Math.max(0, end.getTime() - found.getTime()), Math.floor);
}

export function deadlineStatus(deadline: Date, now: Date) {
  const delta = deadline.getTime() - now.getTime();
  return delta === 0 ? "Due now" : delta > 0 ? `${duration(delta, Math.ceil)} left` : `Overdue by ${duration(-delta, Math.floor)}`;
}
