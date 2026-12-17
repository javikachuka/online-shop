export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { getSalesNotificationSettings } from '@/actions';
import { SalesNotificationsAdminClient } from './ui/SalesNotificationsAdminClient';

export default async function SalesNotificationsPage() {
  const settings = await getSalesNotificationSettings();

  if (!settings.ok) {
    return <div className="text-red-500 text-lg">{settings.error}</div>;
  }

  return <SalesNotificationsAdminClient settings={settings} />;
}
