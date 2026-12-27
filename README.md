# Siyana | صيانة

**Every repair in your building has a light. It goes out when the work is done.**

Siyana brings tenants, owners and repair workers together. A tenant reports a problem, approved workers send offers, the owner chooses one, and everyone follows the repair until the tenant confirms it. In Arabic and English, on the phone and on the computer.

**[Open the live site](https://apartment-maintenance-marketplace.vercel.app/en)** and press a lit window: the first page has a small building to try, without an account.

[![The first page of Siyana: a building at dusk in which three windows are lit](docs/pictures/landing.webp)](https://apartment-maintenance-marketplace.vercel.app/en)

<p dir="rtl">لكل عطل في بنايتك ضوء، ينطفئ حين يُصلَح. يبلّغ المستأجر عن العطل، ويرسل الفنيون المعتمدون عروضهم، ويختار المالك. ويتابع الجميع الإصلاح حتى يؤكده المستأجر. <a href="https://apartment-maintenance-marketplace.vercel.app/ar">افتح الموقع بالعربية</a></p>

**On this page:** [How a repair goes](#how-a-repair-goes) · [What each person can do](#what-each-person-can-do) · [Run it on your computer](#run-it-on-your-computer) · [Commands](#commands) · [Where things are](#where-things-are) · [Put it online](#put-it-online)

## How a repair goes

A lit window means “it is your turn”. A pale one means that somebody else is on it, and a dark one that nothing is open. The owner sees this for the whole building at once:

![The owner’s home page: windows 2, 5 and 7 of Olive Tower are lit, with a list of what is waiting](docs/pictures/owner.webp)

| | Who | What happens |
| --- | --- | --- |
| 1 | Tenant or owner | Reports the problem |
| 2 | Owner | Asks approved workers for offers |
| 3 | Workers | Send a price and a day. They know the problem and the area, not the address or the names |
| 4 | Owner | Compares the offers and chooses one. Only now the worker gets the address |
| 5 | Worker | Does the repair and reports that it is finished |
| 6 | Tenant | Confirms it, or sends it back. Where no tenant lives, the owner checks it |
| 7 | Owner | Closes the request, and the light goes out |

The owner compares price, day and ratings on one page:

![Offers for a dripping sink, with price, day, duration and the ratings of the worker](docs/pictures/offers.webp)

Tenants and workers mostly use the phone:

| A tenant reports a problem | A worker sees what to do | The tenant checks the repair |
| :---: | :---: | :---: |
| <img src="docs/pictures/phone-report.webp" width="280" alt="Form with trade, name and description of the problem"> | <img src="docs/pictures/phone-job.webp" width="280" alt="The worker’s home page with two lit windows"> | <img src="docs/pictures/phone-check.webp" width="280" alt="The question “Is it fixed?” with the answers yes and no"> |

Arabic is a full version of its own, from right to left:

![The owner’s home page in Arabic](docs/pictures/arabic.webp)

The names, buildings and repairs in the pictures are examples.

## What each person can do

| Person | Can |
| --- | --- |
| **Tenant** | Join a unit with its code, report problems with photos, comment, confirm repairs, rate the worker |
| **Owner of a building** | Add buildings and units, let people join, report problems also for the stairs, the roof or the lift, choose or replace workers, rate them |
| **Owner of one unit** | Join with the code of the unit, and do the same for that unit |
| **Worker** | Describe trades and areas, send offers, ask the owner questions, do the job or give it back |
| **Administrator** | Check the profiles of workers, suspend them, switch accounts off, hide ratings and comments |

Tenants don’t see prices, and workers don’t see private comments between tenant and owner. [docs/rules.md](docs/rules.md) has all the rules.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 (or 22, from version 22.13), and [Docker](https://www.docker.com) for the database.

1. Install the packages:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env`, then put a secret of your own in `BETTER_AUTH_SECRET`:

   ```sh
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

3. Start the database, create the tables, and add the trades and areas:

   ```sh
   docker compose up -d db
   npm run db:deploy
   npm run db:seed
   ```

4. Start the app and open <http://localhost:3000>:

   ```sh
   npm run dev
   ```

To see a whole repair, register an owner, a tenant and a worker in three private browser windows. The owner adds a building and gives the tenant the code of a unit. The worker needs an administrator's approval before sending offers.

### Create an administrator

Nobody can register as an administrator. Add these lines to `.env`, run `npm run db:provision-admin`, then delete them again:

```sh
ADMIN_EMAIL="you@example.com"
ADMIN_PASSWORD="at least 8 characters"
```

If the address already has an account, the script changes nothing and tells you what to do.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app and reloads it when you change a file |
| `npm test` | Runs all tests that need no browser. They need `TEST_DATABASE_URL`, a database whose name ends in `_test` |
| `npm run test:unit` | Runs only the tests that need no database |
| `npm run test:browser` | Builds the app and checks its pages in a real browser. Needs `TEST_DATABASE_URL` too, and once `npx playwright install chromium` |
| `npm run typecheck` and `npm run lint` | Check the code |
| `npm run db:migrate` | Creates a migration after you change `prisma/schema.prisma` |
| `npm run db:deploy` | Applies new migrations. In production, Vercel does it |
| `npm run build` and `npm start` | Build and run the production version |

`npm audit` reports 4 warnings about Prisma's command-line tool (`prisma`, `@prisma/config`, `effect` and `deepmerge-ts`). They concern the code that reads Prisma's settings file on your own computer, not the running app. Only Prisma 8 fixes them, and moving to it is a change of its own.

## Where things are

Built with [Next.js](https://nextjs.org) 16, React 19, [Better Auth](https://www.better-auth.com), [Prisma](https://www.prisma.io) 6, PostgreSQL and Tailwind CSS 4.

| Folder | What is in it |
| --- | --- |
| `src/domain` | Rules without a database: next steps, prices, dates, codes |
| `src/server` | `access.ts` decides who sees what, `services` change data, `queries` read it, `actions` receive the forms |
| `src/app/[locale]` | The pages |
| `src/components` | The building blocks of the pages |
| `src/messages` | Every text, in `ar.json` and `en.json`. A test fails when one is missing |
| `prisma` | The database: schema, migrations, first data |
| `tests` | Tests of the rules, of the database for every role, and of the pages in a real browser |

| Document | What it explains |
| --- | --- |
| [docs/rules.md](docs/rules.md) | Who can see and do what |
| [docs/design.md](docs/design.md) | The look: light, colours, type, building blocks |
| [docs/online.md](docs/online.md) | Vercel, Neon and mail, and how new versions change the database |

## Put it online

The live site runs on [Vercel](https://vercel.com) with a [Neon](https://neon.tech) database, and sends mail through [Resend](https://resend.com). [docs/online.md](docs/online.md) shows every step.

**Merging into `main` puts the new version online, and its new migrations change the live database.** Read [what to do before that](docs/online.md#new-versions-change-the-database-by-themselves) first.
