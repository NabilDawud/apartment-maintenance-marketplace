"use client";

import { PageError, type PageErrorProps } from "@/components/shell/page-error";

export default function ErrorPage(props: PageErrorProps) {
  return (
    <main id="content">
      <PageError {...props} home="/" />
    </main>
  );
}
