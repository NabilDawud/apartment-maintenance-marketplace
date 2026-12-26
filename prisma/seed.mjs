import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const categories = [
  ["PLUMBING", "سباكة", "Plumbing"],
  ["ELECTRICAL", "كهرباء", "Electrical"],
  ["HVAC", "تكييف وتدفئة", "HVAC"],
  ["PAINTING", "دهان", "Painting"],
  ["APPLIANCES", "أجهزة منزلية", "Appliances"],
];

// The codes put them in order, from north to south. Khan Younis and Rafah belong to the south.
const areas = [
  ["GAZA_1_NORTH", "شمال غزة", "North Gaza"],
  ["GAZA_2_CITY", "غزة", "Gaza City"],
  ["GAZA_3_CENTRAL", "الوسطى", "Central Gaza"],
  ["GAZA_4_SOUTH", "الجنوب", "South Gaza"],
];

for (const [code, nameAr, nameEn] of categories) {
  await db.serviceCategory.upsert({
    where: { code },
    update: { nameAr, nameEn, isActive: true },
    create: { code, nameAr, nameEn, displayOrder: categories.findIndex((item) => item[0] === code) },
  });
}

for (const [code, nameAr, nameEn] of areas) {
  await db.serviceArea.upsert({ where: { code }, update: { nameAr, nameEn, isActive: true }, create: { code, nameAr, nameEn } });
}

console.log(`Seeded ${categories.length} categories and ${areas.length} service areas.`);
await db.$disconnect();
