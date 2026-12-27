// Kept apart from ui.tsx, which only runs in the browser, so that pages built on
// the server can use these too.

export const focus = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-orange-700';

const buttonKinds = {
  primary: 'border-brand bg-brand text-charcoal hover:border-brand-dark hover:bg-brand-dark',
  secondary: 'border-stone-400 bg-white text-charcoal hover:border-charcoal',
  danger: 'border-red-700 bg-red-700 text-white hover:border-red-800 hover:bg-red-800',
};
export type ButtonKind = keyof typeof buttonKinds;

/** For links that look like buttons. */
export const buttonClass = (kind: ButtonKind = 'primary') =>
  `inline-block cursor-pointer rounded-sm border-2 px-5 py-2.5 text-center text-lg font-semibold disabled:cursor-default disabled:opacity-60 ${buttonKinds[kind]} ${focus}`;

export const linkClass = `font-semibold text-orange-800 underline underline-offset-3 hover:text-charcoal ${focus}`;
