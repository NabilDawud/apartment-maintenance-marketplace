import { revalidatePath } from "next/cache";
import { DomainError } from "@/domain/errors";
import type { ActionState, FormAction, SuccessCode } from "@/domain/results";
import type { Viewer } from "./access";
import { Form } from "./form";
import { withNews } from "./news";
import { getViewer } from "./session";

type Outcome = SuccessCode | { code?: SuccessCode; to?: string } | void;

/** Wraps a handler as a form action: checks the session, reports problems the person can act on, refreshes the pages. */
export function formAction(handler: (viewer: Viewer, form: Form) => Promise<Outcome>): FormAction {
  return async (_previous: ActionState, data: FormData): Promise<ActionState> => {
    const viewer = await getViewer();
    if (!viewer) return { status: "error", code: "SIGNED_OUT" };
    try {
      const outcome = await withNews(() => handler(viewer, new Form(data)));
      revalidatePath("/[locale]", "layout");
      return { status: "success", ...(typeof outcome === "string" ? { code: outcome } : outcome) };
    } catch (error) {
      if (error instanceof DomainError) {
        // Someone else got there first: show the current state next to the explanation.
        if (!error.field) revalidatePath("/[locale]", "layout");
        return { status: "error", code: error.code, field: error.field, detail: error.detail };
      }
      console.error(error);
      return { status: "error", code: "FAILED" };
    }
  };
}
