-- Names of units could contain characters that nobody can see: marks for the writing direction, spaces without a width,
-- and vowel marks without a letter in front of them. "A03" with such a character is another name than "A03".
-- The app now takes them out before it saves a name. This does the same for the names that exist.
-- A unit keeps its name when another one in the building already has the clean name: its owner has to choose a new one.
WITH "clean" AS (
  SELECT "id", "buildingId", "label", btrim(regexp_replace(
    regexp_replace("label", '[\u0001-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]', '', 'g'),
    '(^|\s)[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed]+', '\1', 'g'
  )) AS "name"
  FROM "Unit"
), "first" AS (
  SELECT DISTINCT ON ("buildingId", "name") "id", "name" FROM "clean" ORDER BY "buildingId", "name", ("label" = "name") DESC, "id"
)
UPDATE "Unit" u SET "label" = f."name" FROM "first" f
WHERE f."id" = u."id" AND f."name" <> '' AND f."name" <> u."label";
