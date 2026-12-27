"use server";

import { limits } from "@/domain/limits";
import type { Form } from "@/server/form";
import { formAction } from "@/server/form-action";
import * as memberships from "@/server/services/memberships";
import * as properties from "@/server/services/properties";

const unitTypes = ["APARTMENT", "SHOP"] as const;

const buildingInput = (form: Form) => ({
  name: form.line("name", limits.buildingName),
  address: form.line("address", limits.address),
  area: form.line("area", limits.area),
  regionId: form.line("regionId", 64),
  canManageUnitRequests: form.checked("canManageUnitRequests"),
});

export const createBuilding = formAction(async (viewer, form) => {
  const input = buildingInput(form);
  const labels = form.labels("labels", limits.unitLabel);
  const building = await properties.createBuilding(viewer, input, labels.length ? { labels, type: "APARTMENT", floor: null } : null);
  return { code: "buildingAdded", to: `/properties/${building.id}` };
});

export const updateBuilding = formAction(async (viewer, form) => {
  await properties.updateBuilding(viewer, form.id("buildingId"), buildingInput(form));
  return "saved";
});

export const archiveBuilding = formAction(async (viewer, form) => {
  await properties.archiveBuilding(viewer, form.id("buildingId"));
  return { code: "buildingArchived", to: "/properties" };
});

export const addUnits = formAction(async (viewer, form) => {
  await properties.addUnits(viewer, form.id("buildingId"), {
    labels: form.someLabels("labels", limits.unitLabel),
    type: form.choice("type", unitTypes),
    floor: form.optionalLine("floor", limits.floor),
  });
  return "unitsAdded";
});

export const updateUnit = formAction(async (viewer, form) => {
  await properties.updateUnit(viewer, form.id("unitId"), {
    label: form.label("label", limits.unitLabel),
    type: form.choice("type", unitTypes),
    floor: form.optionalLine("floor", limits.floor),
  });
  return "saved";
});

export const renewCode = formAction(async (viewer, form) => {
  await properties.renewCode(viewer, form.id("unitId"), form.text("code", limits.code));
  return "codeRenewed";
});

export const archiveUnit = formAction(async (viewer, form) => {
  await properties.archiveUnit(viewer, form.id("unitId"));
  return "unitArchived";
});

export const returnUnit = formAction(async (viewer, form) => {
  return (await memberships.returnUnit(viewer, form.id("unitId"))) ? "unitGivenBack" : "unitTakenBack";
});

export const askToJoin = formAction(async (viewer, form) => {
  await memberships.askToJoin(viewer, form.text("code", limits.code));
  return { code: "joinSent", to: "/properties" };
});

export const withdrawJoinRequest = formAction(async (viewer, form) => {
  await memberships.withdrawJoinRequest(viewer, form.id("joinRequestId"));
  return "joinWithdrawn";
});

export const decideJoinRequest = formAction(async (viewer, form) => {
  const decision = form.choice("decision", ["APPROVED", "REJECTED"]);
  const decide = form.choice("kind", ["tenant", "owner"]) === "tenant" ? memberships.decideMembership : memberships.decideOwnership;
  await decide(viewer, form.id("joinRequestId"), decision);
  return decision === "APPROVED" ? "joinApproved" : "joinRejected";
});

export const endTenancy = formAction(async (viewer, form) => {
  await memberships.endTenancy(viewer, form.id("tenancyId"));
  return viewer.role === "TENANT" ? "unitLeft" : "tenancyEnded";
});
