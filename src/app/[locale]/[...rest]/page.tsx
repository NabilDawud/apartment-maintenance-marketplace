import { notFound } from "next/navigation";

/** Unknown addresses inside a language show our own "not found" page. */
export default function UnknownPage() {
  notFound();
}
