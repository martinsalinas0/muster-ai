'use client';

import { Redirect, UserOnly, isStaff } from '@/components/gate';

const roleNames = { owner: 'Owner', employee: 'Employee', contractor: 'Contractor', customer: 'Customer' };

export function Home() {
  return (
    <UserOnly>
      {({ user, company }) =>
        isStaff(user) ? (
          <Redirect to="/jobs" />
        ) : (
          <>
            <h1 className="text-4xl break-words sm:text-5xl">{company.name}</h1>
            <dl className="mt-6 grid max-w-xl grid-cols-[auto_1fr] gap-x-8 gap-y-3 border-t-2 border-stone-200 pt-6 text-lg">
              <dt className="text-stone-600">Name</dt>
              <dd className="font-semibold break-words">{user.name}</dd>
              <dt className="text-stone-600">Role</dt>
              <dd className="font-semibold">{roleNames[user.role]}</dd>
              <dt className="text-stone-600">Login email</dt>
              <dd className="min-w-0 font-semibold break-words">{user.email}</dd>
            </dl>
          </>
        )
      }
    </UserOnly>
  );
}
