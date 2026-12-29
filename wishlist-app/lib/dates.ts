/** Today in the user's own time zone, as the YYYY-MM-DD a date input expects. */
export function todayForInput(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Occasion lists close this many days after the date. Same number as closing_date() in the database. */
const DAYS_UNTIL_CLOSED = 30;

/** The day an occasion list closes, as YYYY-MM-DD. */
export function closingDate(occasionDate: string): string {
  const date = new Date(`${occasionDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + DAYS_UNTIL_CLOSED);
  return date.toISOString().slice(0, 10);
}

/** For the forms where you pick an occasion date */
export const CLOSING_NOTE =
  "The list closes 30 days after this date. Whatever you haven't marked as received moves to My Items.";
