import type { Metadata } from 'next';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

export default async function Page({ searchParams }: PageProps<'/login'>) {
  const { reset } = await searchParams;
  return <LoginForm justReset={reset === '1'} />;
}
