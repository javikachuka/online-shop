'use server';

import { revalidatePath, revalidateTag } from 'next/cache';

import { auth } from '@/auth.config';
import { prisma } from '@/lib/prisma';
import {
  EMAIL_REGEX,
  SALES_NOTIFICATION_EMAILS_CACHE_TAG,
  getEnvironmentRecipients,
  normalizeEmail,
} from '@/lib/sales-notification-recipients';

interface SalesNotificationEmailRecord {
  id: string;
  email: string;
  createdAt: Date;
}

const ensureAdmin = async () => {
  const session = await auth();

  if (!session?.user?.id) {
    return { ok: false as const, error: 'Usuario no autenticado' };
  }

  if (session.user.role !== 'admin') {
    return { ok: false as const, error: 'No autorizado para administrar notificaciones' };
  }

  return { ok: true as const };
};

const refreshRecipientsCache = () => {
  revalidateTag(SALES_NOTIFICATION_EMAILS_CACHE_TAG);
  revalidatePath('/admin/notificaciones');
};

export const getSalesNotificationSettings = async () => {
  const authResult = await ensureAdmin();
  if (!authResult.ok) {
    return {
      ok: false as const,
      error: authResult.error,
      emails: [] as SalesNotificationEmailRecord[],
      source: 'database' as const,
      fallbackEmails: [] as string[],
    };
  }

  try {
    const emails = await prisma.salesNotificationEmail.findMany({
      select: { id: true, email: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    return {
      ok: true as const,
      emails,
      source: emails.length > 0 ? ('database' as const) : ('environment' as const),
      fallbackEmails: getEnvironmentRecipients(),
    };
  } catch (error) {
    console.error('Error loading sales notification settings:', error);
    return {
      ok: false as const,
      error: 'No se pudieron cargar los destinatarios de notificaciones',
      emails: [] as SalesNotificationEmailRecord[],
      source: 'database' as const,
      fallbackEmails: getEnvironmentRecipients(),
    };
  }
};

export const addSalesNotificationEmail = async (rawEmail: string) => {
  const authResult = await ensureAdmin();
  if (!authResult.ok) {
    return { ok: false as const, error: authResult.error };
  }

  const email = normalizeEmail(rawEmail ?? '');
  if (!EMAIL_REGEX.test(email)) {
    return { ok: false as const, error: 'Ingresá un email válido' };
  }

  try {
    const existing = await prisma.salesNotificationEmail.findUnique({ where: { email } });
    if (existing) {
      return { ok: false as const, error: 'Ese email ya está en la lista' };
    }

    const record = await prisma.salesNotificationEmail.create({ data: { email } });
    refreshRecipientsCache();

    return { ok: true as const, email: record, message: 'Destinatario agregado' };
  } catch (error) {
    console.error('Error adding sales notification email:', error);
    return { ok: false as const, error: 'No se pudo agregar el destinatario' };
  }
};

export const removeSalesNotificationEmail = async (id: string) => {
  const authResult = await ensureAdmin();
  if (!authResult.ok) {
    return { ok: false as const, error: authResult.error };
  }

  if (!id?.trim()) {
    return { ok: false as const, error: 'Destinatario inválido' };
  }

  try {
    await prisma.salesNotificationEmail.delete({ where: { id } });
    refreshRecipientsCache();

    return { ok: true as const, message: 'Destinatario eliminado' };
  } catch (error) {
    console.error('Error removing sales notification email:', error);
    return { ok: false as const, error: 'No se pudo eliminar el destinatario' };
  }
};
