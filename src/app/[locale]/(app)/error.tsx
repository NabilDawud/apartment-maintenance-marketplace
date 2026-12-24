"use client";

import { PageError, type PageErrorProps } from "@/components/shell/page-error";

/** Inside the app the menu stays, so other pages are still one press away. */
export default function ErrorPage(props: PageErrorProps) {
  return <PageError {...props} home="/dashboard" />;
}
