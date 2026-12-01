import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * The CRM's links: next/link with prefetching off. Every page is dynamic, so prefetching meant one server render per
 * visible link (about 40 per page: sidebar, filter chips, sort headers, rows), which made every page slow over ngrok or a
 * slow connection. Pages now load when clicked; NavProgress shows that a click was registered.
 * Pass prefetch explicitly to opt back in for a link.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
