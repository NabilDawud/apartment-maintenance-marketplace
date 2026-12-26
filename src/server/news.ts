import { AsyncLocalStorage } from "node:async_hooks";
import { after } from "next/server";
import { canPush, sendPushes } from "./push";

/** The notifications that the running action saved and that also go to devices. */
const news = new AsyncLocalStorage<string[]>();

export const addNews = (ids: string[]) => void news.getStore()?.push(...ids);

/**
 * Runs an action, and sends its news to people's devices after the answer. Sending inside the transaction would
 * hold it up, and would also announce what is undone in the end.
 */
export async function withNews<T>(action: () => Promise<T>) {
  const ids: string[] = [];
  try {
    return await news.run(ids, action);
  } finally {
    if (ids.length && canPush()) after(() => sendPushes(ids));
  }
}
