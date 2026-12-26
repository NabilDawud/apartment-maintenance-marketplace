import { describe, expect, test } from "vitest";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";
import { listNotifications } from "@/server/queries/notifications";
import { declineTender, submitOffer } from "@/server/services/offers";
import { suspendWorker } from "@/server/services/people";
import { changeTender } from "@/server/services/tenders";
import { days, offer, person, repair, worker } from "./world";

const nothing = { workerIds: [], openToAll: false };
/** What this worker read about the last day, the newest first. */
const daysTold = async (viewer: Viewer) => (await listNotifications(viewer)).rows.filter((row) => row.messageKey === "tenderDeadlineChanged").map(({ params }) => params);
const lines = (requestId: string) => db.auditEvent.count({ where: { resourceId: requestId, action: "TENDER_CHANGED" } });

describe("a new last day for offers", () => {
  test("is told to workers who were asked and have not declined, each time it changes", async () => {
    const { owner, plumber, category, tenderId } = await repair("offers");
    const [sent, declined, stopped, added] = [await worker(category.id, "Sent"), await worker(category.id, "Declined"), await worker(category.id, "Stopped"), await worker(category.id, "Added")];
    const { deadline } = await db.procurement.findUniqueOrThrow({ where: { id: tenderId } });
    await changeTender(owner, tenderId, { workerIds: [sent.id, declined.id, stopped.id], openToAll: false, deadline });
    await submitOffer(sent, tenderId, offer());
    await declineTender(declined, tenderId);
    await suspendWorker(await person("SUPER_ADMIN"), stopped.id, "Complaints");
    for (const viewer of [plumber, sent]) expect(await daysTold(viewer)).toEqual([]);

    const [first, second] = [days(1), days(2)];
    await changeTender(owner, tenderId, { workerIds: [added.id], openToAll: false, deadline: first });
    await changeTender(owner, tenderId, { ...nothing, deadline: second });
    await changeTender(owner, tenderId, { ...nothing, deadline: first });
    await changeTender(owner, tenderId, { ...nothing, deadline: null });
    const about = { tenderId, requestTitle: "Leak under the sink" };
    const later = [{ ...about, decision: "NONE" }, { ...about, decision: "SET", day: first.toISOString() }, { ...about, decision: "SET", day: second.toISOString() }];
    for (const viewer of [plumber, sent]) expect(await daysTold(viewer)).toEqual([...later, { ...about, decision: "SET", day: first.toISOString() }]);
    // The invitation already said which day it is.
    expect(await daysTold(added)).toEqual(later);
    for (const viewer of [declined, stopped]) expect(await daysTold(viewer)).toEqual([]);
  });

  test("reaches a worker without an invitation who sent an offer", async () => {
    const { owner, category, tenderId } = await repair("offers");
    await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline: null });
    const late = await worker(category.id, "Approved later");
    await submitOffer(late, tenderId, offer());
    await changeTender(owner, tenderId, { ...nothing, deadline: days(1) });
    expect(await daysTold(late)).toHaveLength(1);
  });
});

test("saving without a change writes nothing", async () => {
  const { owner, plumber, request, tenderId } = await repair("offers");
  const before = await db.procurement.findUniqueOrThrow({ where: { id: tenderId } });
  const { deadline } = before;
  expect(await changeTender(owner, tenderId, { ...nothing, deadline })).toBe(false);
  // Somebody who was already asked is not new.
  expect(await changeTender(owner, tenderId, { workerIds: [plumber.id], openToAll: false, deadline })).toBe(false);
  expect(await lines(request.id)).toBe(0);
  expect(await db.procurement.findUniqueOrThrow({ where: { id: tenderId } })).toEqual(before);
  expect(await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline })).toBe(true);
  expect(await changeTender(owner, tenderId, { workerIds: [], openToAll: true, deadline })).toBe(false);
  expect(await lines(request.id)).toBe(1);
});
