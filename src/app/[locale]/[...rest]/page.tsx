import { notFound } from "next/navigation";

/** Unknown addresses inside a language show our own "not found" page, with its title. */
export function generateMetadata() {
  notFound();
}

export default function UnknownPage() {
  notFound();
}
