'use client';

import { Button } from './ui';

/** Printing is also how to save a page as a PDF. */
export function PrintButton() {
  return (
    <Button kind="secondary" inline onClick={() => window.print()}>
      Print
    </Button>
  );
}
