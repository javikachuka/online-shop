'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { Title } from '@/components';
import { addSalesNotificationEmail, removeSalesNotificationEmail } from '@/actions';

interface NotificationEmail {
  id: string;
  email: string;
  createdAt: Date | string;
}

interface Settings {
  emails: NotificationEmail[];
  source: 'database' | 'environment';
  fallbackEmails: string[];
}

interface Props {
  settings: Settings;
}

export const SalesNotificationsAdminClient = ({ settings }: Props) => {
  const router = useRouter();
  const [emails, setEmails] = useState(settings.emails);
  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const handleAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || !newEmail.trim()) return;

    setLoading(true);
    try {
      const result = await addSalesNotificationEmail(newEmail);
      if (!result.ok) {
        toast.error(result.error || 'No se pudo agregar el destinatario');
        return;
      }

      toast.success(result.message || 'Destinatario agregado');
      setNewEmail('');
      router.refresh();
    } catch {
      toast.error('Ocurrió un error inesperado al agregar el destinatario');
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (id: string) => {
    if (removingId) return;

    setRemovingId(id);
    try {
      const result = await removeSalesNotificationEmail(id);
      if (!result.ok) {
        toast.error(result.error || 'No se pudo eliminar el destinatario');
        return;
      }

      setEmails((current) => current.filter((email) => email.id !== id));
      toast.success(result.message || 'Destinatario eliminado');
      router.refresh();
    } catch {
      toast.error('Ocurrió un error inesperado al eliminar el destinatario');
    } finally {
      setRemovingId(null);
    }
  };

  const usingEnvironmentFallback = emails.length === 0 && settings.fallbackEmails.length > 0;

  return (
    <>
      <Title title="Notificaciones de venta" subtitle="Destinatarios internos de nuevos pedidos y pagos confirmados" />

      <div className="mb-6 rounded border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
        {emails.length > 0 ? (
          <p>
            Los destinatarios configurados acá tienen prioridad sobre la variable de entorno
            <code className="mx-1 rounded bg-white px-1 py-0.5">SALES_NOTIFICATION_EMAILS</code>.
          </p>
        ) : usingEnvironmentFallback ? (
          <p>
            No hay destinatarios guardados: se están usando los de la variable de entorno
            <code className="mx-1 rounded bg-white px-1 py-0.5">SALES_NOTIFICATION_EMAILS</code>.
            Al agregar el primero, la lista del admin reemplaza completamente esa configuración.
          </p>
        ) : (
          <p>
            No hay destinatarios configurados. Agregá emails para recibir avisos de nuevos pedidos offline y ventas confirmadas.
          </p>
        )}
      </div>

      <form onSubmit={handleAdd} className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block font-semibold" htmlFor="new-sales-notification-email">
            Nuevo email destinatario
          </label>
          <input
            id="new-sales-notification-email"
            type="email"
            className="w-full rounded border px-3 py-2"
            value={newEmail}
            onChange={(event) => setNewEmail(event.target.value)}
            placeholder="ventas@iospro.com.ar"
            disabled={loading}
            required
          />
        </div>
        <button type="submit" className="btn-primary" disabled={loading || !newEmail.trim()}>
          {loading ? 'Agregando...' : 'Agregar'}
        </button>
      </form>

      <div className="overflow-x-auto">
        <table className="min-w-full">
          <thead className="border-b bg-gray-200">
            <tr>
              <th className="px-6 py-4 text-left text-sm font-medium text-gray-900">Email</th>
              <th className="px-6 py-4 text-left text-sm font-medium text-gray-900">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {emails.length === 0 && (
              <tr className="border-b bg-white">
                <td colSpan={2} className="px-6 py-4 text-center text-sm font-medium text-gray-900">
                  No hay destinatarios guardados todavía
                </td>
              </tr>
            )}

            {emails.map((email) => (
              <tr key={email.id} className="border-b bg-white transition duration-300 ease-in-out hover:bg-gray-100">
                <td className="px-6 py-4">{email.email}</td>
                <td className="whitespace-nowrap px-6 py-4">
                  <button
                    type="button"
                    className="text-red-600 hover:underline disabled:text-gray-400"
                    onClick={() => handleRemove(email.id)}
                    disabled={removingId === email.id}
                  >
                    {removingId === email.id ? 'Eliminando...' : 'Eliminar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};
