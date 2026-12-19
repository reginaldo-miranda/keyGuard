import { redirect } from 'next/navigation';
import { getServerSessionUser } from '@/lib/session';
import { AdminDashboard } from '@/components/AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/login');
  }
  return <AdminDashboard initialUsername={user.username} />;
}
