import { createHash, randomUUID } from "node:crypto";
import type { Unit } from "@prisma/client";
import type { Place } from "@/domain/places";
import type { Viewer } from "@/server/access";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { hideComment, hideRating, suspendWorker, switchOff } from "@/server/services/people";
import { askToJoin, decideOwnership, endTenancy } from "@/server/services/memberships";
import { sendOfferMessage, submitOffer } from "@/server/services/offers";
import { addUnits, createBuilding } from "@/server/services/properties";
import { addComment, closeRequest, createRequest, reportAsOwner } from "@/server/services/requests";
import { awardOffer, openTender } from "@/server/services/tenders";
import { confirmWork, finishWork, rateWorker, startWork, takeBackJob } from "@/server/services/work";
import { reviewProfile, submitProfile } from "@/server/services/workers";
import { days, joinUnit, offer, person } from "../integration/world";

/** People, buildings and repairs with names of real length, in both languages: enough to fill every page. */
export async function town() {
  const categories = Object.fromEntries((await db.serviceCategory.findMany()).map((category) => [category.code, category.id]));
  const areas = await db.serviceArea.findMany({ where: { code: { in: ["NORTH", "CENTER", "SOUTH"] } } });
  const admin = await person("SUPER_ADMIN", "Administrator");
  const owner = await person("OWNER", "Samira Haddad-Khoury");
  const landlord = await person("OWNER", "عبد الرحيم المصري");
  const tenant = await person("TENANT", "Mohammed Abu-Ghazaleh");

  async function plumber(name: string, isApproved = true, places = areas) {
    const viewer = await person("WORKER", name);
    const bio = "Licensed plumber. I bring my own tools and spare parts, and I clean up when the work is done.";
    await submitProfile(viewer, { bio, yearsOfExperience: 12, categoryIds: [categories.PLUMBING, categories.HVAC, categories.APPLIANCES], areaIds: places.map((area) => area.id) });
    if (isApproved) await reviewProfile(admin, viewer.id, 1, "APPROVED", null);
    return viewer;
  }
  const worker = await plumber("Abdulrahman Mustafa al-Natsheh");
  const workers = [worker, await plumber("محمود عبد الفتاح القواسمي"), await plumber("Bethlehem Heating and Plumbing", true, areas.slice(1))];
  await plumber("Yousef Barghouti", false);

  async function building(name: string, address: string, area: string, labels: string[], floor: string | null) {
    return createBuilding(owner, { name, address, area, regionId: areas[0].id, canManageUnitRequests: true }, { labels, type: "APARTMENT", floor });
  }
  const olive = await building("Olive Tower", "12 Jaffa Street, opposite the post office", "Ramallah", ["A01", "A02", "A03"], "1");
  await addUnits(owner, olive.id, { labels: ["Roof apartment"], type: "APARTMENT", floor: "roof" });
  await addUnits(owner, olive.id, { labels: ["Shop 1", "Bakery"], type: "SHOP", floor: null });
  const hope = await building("مبنى الأمل السكني", "شارع القدس، مقابل المدرسة الثانوية", "رام الله والبيرة", ["1", "2", "3", "الطابق الأرضي"], null);
  // From before owners chose the part of the country.
  await db.building.update({ where: { id: hope.id }, data: { regionId: null } });
  await building("Cedar House Residence", "3 Sea Road", "Jenin", ["101", "102", "201", "202"], "2");
  const unit = async (buildingId: string, label: string) => db.unit.findFirstOrThrow({ where: { buildingId, label } });

  await askToJoin(landlord, (await unit(olive.id, "A02")).joinCode);
  await decideOwnership(owner, (await db.unitOwnershipRequest.findFirstOrThrow({ where: { applicantId: landlord.id } })).id, "APPROVED");
  const homes = { a01: await unit(olive.id, "A01"), a02: await unit(olive.id, "A02"), roof: await unit(olive.id, "Roof apartment"), three: await unit(hope.id, "3") };
  for (const home of Object.values(homes)) await joinUnit(home.ownerId === landlord.id ? landlord : owner, tenant, home);
  await askToJoin(await person("TENANT", "Fatima Zahra al-Husseini"), (await unit(hope.id, "الطابق الأرضي")).joinCode);

  async function report(home: Unit, title: string) {
    const tenancy = await db.tenancy.findFirstOrThrow({ where: { unitId: home.id, tenantId: tenant.id } });
    const description = "It started last week and gets worse in the evening. We have put a bucket under it for now.";
    return (await createRequest(tenant, { tenancyId: tenancy.id, categoryId: categories.PLUMBING, title, description, urgency: "URGENT" })).id;
  }
  async function ask(requestId: string, asker: Viewer = owner) {
    const { title } = await db.maintenanceRequest.findUniqueOrThrow({ where: { id: requestId } });
    await openTender(asker, { requestId, mode: "INVITED", workerIds: workers.map(({ id }) => id), title, brief: "Water drips from the bathroom ceiling. Second floor, there is a lift.", deadline: days(5) });
    return (await db.procurement.findFirstOrThrow({ where: { requestId } })).id;
  }
  async function choose(requestId: string, chosen: Viewer) {
    const tenderId = await ask(requestId);
    await submitOffer(chosen, tenderId, offer({ totalAgorot: 1_234_550, duration: "One and a half days" }));
    await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: tenderId } })).id, 1);
  }

  // Finished repairs give the workers their ratings.
  const finished: string[] = [];
  for (const [index, chosen] of workers.entries()) {
    const id = await report(homes.a01, "Kitchen tap");
    await choose(id, chosen);
    await startWork(chosen, id);
    await finishWork(chosen, id, "Replaced the tap and the hose.");
    await confirmWork(tenant, id);
    await closeRequest(owner, id);
    await rateWorker(tenant, id, 5 - index, "Came on time, explained everything and left the kitchen clean.");
    if (index < 2) await rateWorker(owner, id, 4, null);
    finished.push(id);
  }

  const reported = await report(homes.three, "صوت مزعج من سخان الماء عند فتح الماء الساخن");
  const offered = await report(homes.a01, "Water drips from the bathroom ceiling when it rains");
  const tenderId = await ask(offered);
  for (const [index, bidder] of workers.entries()) {
    await submitOffer(bidder, tenderId, offer({ totalAgorot: 28_600 + index * 1_234_500, assumptions: "Spare parts are extra.", duration: "Two to three days" }));
  }
  const [first] = await db.offer.findMany({ where: { procurementId: tenderId, workerId: worker.id } });
  await sendOfferMessage(owner, first.id, "Does the price include painting the ceiling afterwards?");
  await db.offer.update({ where: { id: first.id }, data: { proposedDate: days(-1) } });

  const waiting = await report(homes.roof, "Dishwasher leaves water on the floor");
  await choose(waiting, worker);
  await startWork(worker, waiting);
  await finishWork(worker, waiting, "New inlet valve. Please run it once and look under the machine.");
  await addComment(tenant, waiting, "It works again, but it is louder than before. Is that normal for a new valve?", "JOB_PARTICIPANTS");

  const planned = await report(homes.a02, "Radiator in the living room stays cold");
  await choose(planned, worker);
  await db.workOrder.updateMany({ where: { requestId: planned }, data: { schedule: days(-1).toISOString() } });
  // This worker never came. The offer of somebody else counts again.
  const replaced = await report(homes.a01, "The front door does not close any more");
  const lost = await ask(replaced);
  for (const bidder of workers.slice(0, 2)) await submitOffer(bidder, lost, offer());
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: lost, workerId: worker.id } })).id, 1);
  await takeBackJob(owner, replaced, "We waited for two days, and nobody came or answered the phone.");
  // An administrator had to step in: a worker is stopped in the middle of a job, a rating and a comment are hidden.
  const stopped = await plumber("Khaled Abu-Sneineh Emergency Repairs");
  const left = await report(homes.a01, "The boiler switches itself off at night");
  await openTender(owner, { requestId: left, mode: "INVITED", workerIds: [stopped.id], title: "The boiler switches itself off at night", brief: "The boiler stops at night. It is on the roof.", deadline: days(5) });
  const last = await db.procurement.findFirstOrThrow({ where: { requestId: left } });
  await submitOffer(stopped, last.id, offer());
  await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId: last.id } })).id, 1);
  await suspendWorker(admin, stopped.id, "Three owners complained about extra charges when the work was half finished.");
  await switchOff(admin, stopped.id, "Went on after the suspension and called the tenants at home.");
  await hideRating(admin, "tenant", (await db.tenantFeedback.findFirstOrThrow({ where: { workerId: workers[2].id } })).id, "The text was about another worker.");
  await addComment(owner, waiting, "صوت الصمام الجديد أعلى قليلًا، وهذا طبيعي في الأيام الأولى", "JOB_PARTICIPANTS");
  await hideComment(admin, (await db.comment.findFirstOrThrow({ where: { requestId: waiting, authorId: owner.id } })).id, "It contained a phone number.");

  const invited = await ask(await report(homes.a01, "Blocked shower drain in the guest bathroom"));

  // This tenant moved out while two repairs were not finished.
  const former = await person("TENANT", "Noor al-Din Abd al-Rahman");
  const flat = await unit(hope.id, "1");
  await joinUnit(owner, former, flat);
  const moved = await db.tenancy.findFirstOrThrow({ where: { tenantId: former.id } });
  async function leaveBehind(title: string) {
    const { id } = await createRequest(former, { tenancyId: moved.id, categoryId: categories.PLUMBING, title, description: "It is behind the washing machine.", urgency: "NORMAL" });
    await choose(id, worker);
    await startWork(worker, id);
    return id;
  }
  const [checking, running] = [await leaveBehind("Water under the washing machine"), await leaveBehind("باب الشرفة لا يغلق جيدًا")];
  await finishWork(worker, checking, null);
  await endTenancy(former, moved.id);
  // The next tenant of the same unit reports something in the same trade.
  const next = await person("TENANT", "ليلى عبد الهادي النابلسي");
  await joinUnit(owner, next, flat);
  const { id: nextHome } = await db.tenancy.findFirstOrThrow({ where: { tenantId: next.id } });
  const { id: twice } = await createRequest(next, { tenancyId: nextHome, categoryId: categories.PLUMBING, title: "Water on the bathroom floor", description: "It comes from the washing machine.", urgency: "NORMAL" });

  // What the owner reported: on the stairs twice, in the lift, and in a unit where nobody lives.
  async function notice(place: Place, title: string) {
    const description = "The neighbours on the third floor told me about it. It was fine last week.";
    return (await reportAsOwner(owner, { place, categoryId: categories.ELECTRICAL, title, description, urgency: "URGENT" })).id;
  }
  const shared = { buildingId: olive.id };
  await notice(shared, "The light on the stairs between the first and the second floor is out");
  const stairs = await notice(shared, "المصباح أمام باب السطح لا يعمل منذ أسبوع");
  const lift = await notice(shared, "The lift stops between two floors");
  const electrician = await person("WORKER", "Mahmoud Electrical Installations");
  await submitProfile(electrician, { bio: "Lifts, lamps and everything between them.", yearsOfExperience: 9, categoryIds: [categories.ELECTRICAL], areaIds: areas.map((area) => area.id) });
  await reviewProfile(admin, electrician.id, 1, "APPROVED", null);
  const vacant = await notice({ unitId: (await unit(hope.id, "2")).id }, "No electricity in the kitchen after the storm");
  for (const id of [lift, vacant]) {
    await openTender(owner, { requestId: id, mode: "INVITED", workerIds: [electrician.id], title: id === lift ? "The lift stops between two floors" : "No electricity in the kitchen after the storm", brief: "Please bring a ladder.", deadline: days(5) });
    const { id: procurementId } = await db.procurement.findFirstOrThrow({ where: { requestId: id } });
    await submitOffer(electrician, procurementId, offer());
    await awardOffer(owner, (await db.offer.findFirstOrThrow({ where: { procurementId } })).id, 1);
  }
  await startWork(electrician, lift);
  await finishWork(electrician, lift, "Cleaned the door contact on every floor.");

  const link = randomUUID();
  const { internalAdapter } = await auth.$context;
  await internalAdapter.createVerificationValue({ identifier: `reset-password:${link}`, value: tenant.id, expiresAt: new Date(Date.now() + 3_600_000) });

  // A link to another address is on its way.
  const emailLink = randomUUID();
  await db.emailLink.create({ data: { id: createHash("sha256").update(emailLink).digest("hex"), userId: owner.id, email: `samira.haddad-khoury.${owner.id}@example.test` } });

  return {
    people: { admin, owner, landlord, tenant, former, next, worker, electrician },
    /** For addresses such as `/properties/{olive}`. */
    ids: { olive: olive.id, hope: hope.id, emailLink, code: homes.a01.joinCode, worker: worker.id, stopped: stopped.id, rated: workers[2].id, owner: owner.id, left, reported, offered, waiting, planned, replaced, lost, checking, running, twice, stairs, lift, vacant, finished: finished[0], unrated: finished[2], tender: tenderId, invited, link },
  };
}

export type Town = Awaited<ReturnType<typeof town>>;
