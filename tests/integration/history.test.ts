import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { requestDetails } from "@/server/queries/requests";
import { cancelRequest, closeRequest } from "@/server/services/requests";
import { closeTender, openTender } from "@/server/services/tenders";
import { confirmWork, startWork, takeBackJob } from "@/server/services/work";
import { days, repair } from "./world";

/** The first version recorded no events, only the times of some steps. */
const forgetEvents = (requestId: string) => db.auditEvent.deleteMany({ where: { resourceId: requestId } });

const steps = async (viewer: Viewer, requestId: string) => (await requestDetails(viewer, requestId))?.feed.map((item) => (item.kind === "event" ? `${item.action} ${item.author ?? "-"}` : item.text));

describe("the history of a request from before events were recorded", () => {
  test("shows the steps whose time is known", async () => {
    const { owner, tenant, plumber, request } = await repair("finished");
    await confirmWork(tenant, request.id);
    await closeRequest(owner, request.id);
    await forgetEvents(request.id);
    await db.workOrder.updateMany({ where: { requestId: request.id }, data: { startedAt: null, completedAt: null, confirmedAt: null } });

    expect(await steps(owner, request.id)).toEqual([`REPORTED ${tenant.name}`, "TENDER_OPENED -", "WORKER_CHOSEN -", "REQUEST_CLOSED -"]);
    // The search for a worker stays between the tenant and the owner, as in the history of newer requests.
    expect(await steps(plumber, request.id)).toEqual([`REPORTED ${tenant.name}`, "WORKER_CHOSEN -", "REQUEST_CLOSED -"]);
  });

  test("does not repeat steps that were recorded", async () => {
    const { owner, tenant, plumber, request } = await repair("chosen");
    await forgetEvents(request.id);
    await startWork(plumber, request.id);
    expect(await steps(owner, request.id)).toEqual([`REPORTED ${tenant.name}`, "TENDER_OPENED -", "WORKER_CHOSEN -", `WORK_STARTED ${plumber.name}`]);
  });

  test("keeps an earlier worker when a new one is chosen", async () => {
    const { owner, tenant, plumber, request } = await repair("working");
    await forgetEvents(request.id);
    await takeBackJob(owner, request.id, "He never came back");
    await openTender(owner, { requestId: request.id, mode: "INVITED", workerIds: [plumber.id], title: "Leak", brief: "Kitchen sink leak", deadline: null });
    expect(await steps(owner, request.id)).toEqual([
      `REPORTED ${tenant.name}`,
      "TENDER_OPENED -",
      "WORKER_CHOSEN -",
      "WORK_STARTED -",
      `JOB_TAKEN_BACK ${owner.name}`,
      `TENDER_OPENED ${owner.name}`,
    ]);
  });

  test("keeps the first question for offers when the owner asks again", async () => {
    const { owner, tenant, plumber, request, tenderId } = await repair("offers");
    await forgetEvents(request.id);
    await closeTender(owner, tenderId!);
    await openTender(owner, { requestId: request.id, mode: "INVITED", workerIds: [plumber.id], title: "Leak", brief: "Kitchen sink leak", deadline: days(3) });
    expect(await steps(owner, request.id)).toEqual([`REPORTED ${tenant.name}`, "TENDER_OPENED -", `TENDER_CLOSED ${owner.name}`, `TENDER_OPENED ${owner.name}`]);
  });

  test("says when a request was cancelled", async () => {
    const { tenant, request } = await repair("reported");
    await cancelRequest(tenant, request.id, null);
    await forgetEvents(request.id);
    expect(await steps(tenant, request.id)).toEqual([`REPORTED ${tenant.name}`, "REQUEST_CANCELLED -"]);
  });
});
