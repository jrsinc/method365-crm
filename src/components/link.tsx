"use client";
import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * The CRM's links: next/link that loads the page when the user shows intent (mouse over it, finger down, or keyboard
 * focus), not when the link merely appears. Every page is dynamic, so prefetching every visible link meant about 40
 * server renders per page (sidebar, filter chips, sort headers, rows), which made pages slow over a slow connection.
 * Loading on intent gives the page a head start of a few hundred milliseconds before the click, so most clicks open
 * at once, for one extra request per link actually pointed at. Prefetched pages are kept for 30 s (next.config.ts
 * staleTimes) and any save clears them.
 * Pass prefetch explicitly to choose for a link.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  const [intent, setIntent] = useState(false);
  if (props.prefetch !== undefined) return <NextLink {...props} />;
  const show = () => setIntent(true);
  return (
    <NextLink
      {...props}
      prefetch={intent}
      onMouseEnter={(e) => { show(); props.onMouseEnter?.(e); }}
      onTouchStart={(e) => { show(); props.onTouchStart?.(e); }}
      onFocus={(e) => { show(); props.onFocus?.(e); }}
    />
  );
}
