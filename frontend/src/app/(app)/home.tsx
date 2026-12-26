'use client';

import { Redirect, UserOnly, isStaff } from '@/components/gate';
import { DashboardPage } from './dashboard';

/** Owners and employees start at the dashboard, customers and contractors at their jobs. */
export function Home() {
  return <UserOnly>{({ user }) => (isStaff(user) ? <DashboardPage /> : <Redirect to="/jobs" />)}</UserOnly>;
}
