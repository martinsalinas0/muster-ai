import type { ReactNode } from 'react';

/** Simple line icons. They are decoration: whatever holds one also needs a name. */
const icon = (shape: ReactNode) =>
  function Icon({ className = 'size-6' }: { className?: string }) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        {shape}
      </svg>
    );
  };

export const SearchIcon = icon(<path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5L21 21" />);
export const HomeIcon = icon(<path d="M3 11l9-8 9 8M5 9.5V21h5v-6h4v6h5V9.5" />);
export const CalendarIcon = icon(<path d="M3 5h18v16H3zM3 10h18M8 2.5V7M16 2.5V7M8 14h2M14 14h2M8 17.5h2" />);
export const RouteIcon = icon(
  <>
    <circle cx="6" cy="19" r="2.5" />
    <circle cx="18" cy="5" r="2.5" />
    <path d="M8.5 19H16a3.5 3.5 0 000-7H8a3.5 3.5 0 010-7h7.5" />
  </>,
);
export const RequestsIcon = icon(<path d="M3 13l3-9h12l3 9v7H3zM3 13h5l1.5 3h5l1.5-3h5" />);
export const JobsIcon = icon(<path d="M3 8h18v12H3zM8 8V4h8v4M3 13h18M12 12v3" />);
export const ChecklistsIcon = icon(<path d="M3 6l2 2 3-4M3 13l2 2 3-4M3 20l2 2 3-4M12 6h9M12 13h9M12 20h9" />);
export const ShoppingIcon = icon(
  <>
    <path d="M2 3h3l3 12h11l2.5-8.5H6" />
    <circle cx="9.5" cy="19.5" r="1.5" />
    <circle cx="17.5" cy="19.5" r="1.5" />
  </>,
);
export const ReportsIcon = icon(<path d="M3 3v18h18M7 15l4-5 3 3 6-7M15.5 6H20v4.5" />);
export const ExportIcon = icon(<path d="M12 3v12M7 10l5 5 5-5M4 20h16" />);
export const QuotesIcon = icon(<path d="M5 3h10l4 4v14H5zM14 3v5h5M9 13h6M9 17h6" />);
export const InvoicesIcon = icon(
  <path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM14.5 8.5C14 7.5 13 7.3 12 7.3c-1.5 0-2.5.7-2.5 1.9 0 2.6 5 1.2 5 3.8 0 1.2-1 1.9-2.5 1.9-1 0-2-.3-2.5-1.3M12 6v10" />,
);
export const PayIcon = icon(
  <>
    <path d="M2 6h20v12H2zM6 12h.01M18 12h.01" />
    <circle cx="12" cy="12" r="2.5" />
  </>,
);
export const PricesIcon = icon(<path d="M3 3h9l9 9-9 9-9-9zM7.5 7.5h.01" />);
export const PeopleIcon = icon(
  <>
    <circle cx="9" cy="8" r="4" />
    <path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4.5a4 4 0 010 7M18.5 15.5c2.3.8 3.5 2.7 3.5 5.5" />
  </>,
);
export const CompaniesIcon = icon(<path d="M4 21V4h10v17M14 9h6v12M2 21h20M8 8h2M8 12h2M8 16h2M17 13h.01M17 17h.01" />);
export const AccountIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="10" r="3" />
    <path d="M6 18.5c1-2.5 3-3.5 6-3.5s5 1 6 3.5" />
  </>,
);
export const HelpIcon = icon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.3M12 17h.01" />
  </>,
);
export const PermissionsIcon = icon(<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5" />);
export const LogOutIcon = icon(<path d="M10 3H4v18h6M9 12h12M17 8l4 4-4 4" />);
export const ChevronIcon = icon(<path d="M9 5l7 7-7 7" />);
export const MenuIcon = icon(<path d="M3 6h18M3 12h18M3 18h18" />);
export const CloseIcon = icon(<path d="M5 5l14 14M19 5L5 19" />);
export const CollapseIcon = icon(<path d="M12 5l-7 7 7 7M19 5l-7 7 7 7" />);
