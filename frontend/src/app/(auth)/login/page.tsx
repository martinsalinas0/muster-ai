import type { Metadata } from 'next';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

export default async function Page({ searchParams }: PageProps<'/login'>) {
  const { reset, confirmed } = await searchParams;
  return <LoginForm changed={reset === '1' ? 'password' : confirmed === '1' ? 'email' : null} />;
}
