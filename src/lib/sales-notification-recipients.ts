import { unstable_cache } from "next/cache";

import { prisma } from "@/lib/prisma";

export const SALES_NOTIFICATION_EMAILS_CACHE_TAG = "sales-notification-emails";

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function parseEmailList(value: string | undefined | null): string[] {
  if (!value) return [];

  return value
    .split(",")
    .map(normalizeEmail)
    .filter((email, index, all) => EMAIL_REGEX.test(email) && all.indexOf(email) === index);
}

export function getEnvironmentRecipients(): string[] {
  return parseEmailList(process.env.SALES_NOTIFICATION_EMAILS);
}

async function fetchDatabaseRecipients(): Promise<string[]> {
  try {
    const rows = await prisma.salesNotificationEmail.findMany({
      select: { email: true },
      orderBy: { createdAt: "asc" },
    });

    return rows.map((row) => normalizeEmail(row.email));
  } catch (error) {
    console.error("Error fetching sales notification recipients:", error);
    return [];
  }
}

// Cacheamos la consulta para no golpear la DB en cada venta. El tag se
// revalida desde las server actions del admin cuando cambia la lista.
export const getDatabaseRecipients = unstable_cache(
  fetchDatabaseRecipients,
  ["sales-notification-emails"],
  { revalidate: 3600, tags: [SALES_NOTIFICATION_EMAILS_CACHE_TAG] }
);

export async function getSalesNotificationRecipients(): Promise<string[]> {
  const databaseRecipients = await getDatabaseRecipients();
  return databaseRecipients.length > 0 ? databaseRecipients : getEnvironmentRecipients();
}
