import { redirect } from 'next/navigation';
import { getServerSessionUser } from '@/lib/session';
import { LoginForm } from '@/components/LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getServerSessionUser();
  if (user) {
    redirect('/');
  }
  return <LoginForm />;
}
