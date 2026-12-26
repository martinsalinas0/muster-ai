import type { CompanyDetails } from '@/lib/api';

export function Logo({ company }: { company: CompanyDetails }) {
  if (!company.logo) return null;
  // A data URL, which next/image would not improve.
  return <img src={company.logo} alt={company.name} className="mb-5 max-h-24 max-w-60 object-contain object-left" />;
}

/** The company's name and how to reach it, inside a `Detail`. */
export function CompanyLines({ company }: { company: CompanyDetails }) {
  return (
    <>
      {company.name}
      {[company.address, company.phone, company.email].filter(Boolean).map((line) => (
        <span key={line} className="block font-normal">
          {line}
        </span>
      ))}
    </>
  );
}
