-- "2" and "٢" could be two units of one building. The app now saves the names of units with Latin digits.
-- This does the same for the names that exist, those of archived units last. No building gets a name twice:
-- an archived unit gives up its name for one that is in use, "2" becomes "2 (2026-12-24)", as when a unit is renamed.
-- When both are in use, the one with Arabic digits becomes "2 (2)". Its owner can choose another name.
DO $$
DECLARE
  "one" RECORD;
  "name" TEXT;
  "free" TEXT;
  "count" INT;
BEGIN
  FOR "one" IN
    SELECT "id", "buildingId", "archivedAt", translate("label", '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789') AS "clean"
    FROM "Unit"
    WHERE translate("label", '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '') <> "label"
    ORDER BY "archivedAt" IS NOT NULL, "id"
  LOOP
    "name" := "one"."clean";

    IF "one"."archivedAt" IS NULL THEN
      UPDATE "Unit" a SET "label" = d."dated"
      FROM (
        SELECT "id", "label" || to_char("archivedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Gaza', ' (YYYY-MM-DD)') AS "dated"
        FROM "Unit"
        WHERE "buildingId" = "one"."buildingId" AND "label" = "name" AND "archivedAt" IS NOT NULL
      ) d
      WHERE a."id" = d."id" AND NOT EXISTS (SELECT 1 FROM "Unit" WHERE "buildingId" = "one"."buildingId" AND "label" = d."dated");
    END IF;

    "free" := "name";
    "count" := 1;
    WHILE EXISTS (SELECT 1 FROM "Unit" WHERE "buildingId" = "one"."buildingId" AND "label" = "free") LOOP
      "count" := "count" + 1;
      "free" := "name" || ' (' || "count" || ')';
    END LOOP;
    UPDATE "Unit" SET "label" = "free" WHERE "id" = "one"."id";
  END LOOP;
END $$;
