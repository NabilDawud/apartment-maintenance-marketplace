# صيانة | Apartment Maintenance Marketplace

A tenant or an owner reports a problem, the owner compares offers from approved workers and chooses one, and the tenant confirms the repair. Where no tenant lives, the owner checks it. In Arabic and English.

Built with Next.js 16, Better Auth, Prisma 6 and PostgreSQL.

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

| Folder | What is in it |
| --- | --- |
| `src/domain` | Rules without a database: next steps, prices, dates, codes |
| `src/server` | `access.ts` decides who sees what, `services` change data, `queries` read it, `actions` receive the forms |
| `src/app/[locale]` | The pages |
| `src/components` | The building blocks of the pages |
| `src/messages` | Every text, in `ar.json` and `en.json`. A test fails when one is missing |
| `prisma` | The database: schema, migrations, first data |

[docs/rules.md](docs/rules.md) explains who can see and do what. [docs/design.md](docs/design.md) explains the look.

## Put it online with Vercel and Neon

1. Create a PostgreSQL project in Neon and a project in Vercel connected to this repository.
2. In Vercel, set `DATABASE_URL` (Neon's pooled address), `DATABASE_URL_UNPOOLED` (the direct one, without `-pooler`, for production only), `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (the public address, also for previews). Logging in works on the addresses of previews too. Give previews a database of their own, so they never touch real data. A preview without these settings shows only the public pages.
3. Deploy. This also creates the tables.
4. Once, from your own computer, with `DATABASE_URL` set to Neon's direct address, run `npm run db:seed`.

Vercel's integration for Neon sets both addresses by itself.

### Mail, for “Forgot your password?”

The app sends mail through [Resend](https://resend.com). Without it everything else works, and the login page does not offer a new password.

1. In Resend, add a domain. Use a name of its own under yours, such as `mail.example.com`, so that the mail you already have there is not affected.
2. Add the records that Resend shows at the company where you manage your domain, and wait until Resend says “Verified”. Leave click tracking off: it would replace the links in the mails.
3. In Resend, create an API key with “Sending access” for this domain only.
4. In Vercel, set `RESEND_API_KEY`, and `MAIL_FROM` to an address of that domain, such as `Siyana <no-reply@mail.example.com>`. Set both for production only, and deploy again.

When a mail cannot be sent, the visitor does not notice. The reason is in Vercel's log, under “A mail was not sent”.

### New versions change the database by themselves

Vercel runs `vercel-build` instead of `build`. After a production build it applies new migrations with [prisma/deploy.mjs](prisma/deploy.mjs), and only then the new version goes online. Previews never change a database. When the build or a migration fails, the version before stays online.

So before you merge a migration:

- **The version that is online has to work with it.** It keeps running while the database changes, and it is the one you go back to. Add first, and remove in a later version.
- **Test it with the data it will meet**, see `tests/integration/migrations.test.ts`.
- **Does it change or delete data? Make a snapshot first:** in Neon, “Backup & restore”, “Create snapshot”. Nothing here makes a backup. Without a snapshot, Neon's free plan can only go back 6 hours.

### When a migration fails

PostgreSQL undoes the whole migration, so the data is as it was. Prisma remembers the failure and refuses every later deployment. Correct the file, tell Prisma about it from your own computer with `DATABASE_URL` set to the direct address, and deploy again:

```sh
npx prisma migrate resolve --rolled-back <name of the migration>
```

### Move a database that is older than the migrations

The first versions created their tables with `prisma db push`, so Prisma does not know that the first migration is already in place. Do this once, before the new version goes online:

1. Make a backup: a branch in Neon, or `pg_dump`.
2. Mark the first migration as applied:

   ```sh
   npx prisma migrate resolve --applied 20261224000000_baseline
   ```

3. Deploy the new version. It applies the rest.

The other migrations also repair rows that earlier bugs left behind: tenants who joined the same unit twice, offers still open on cancelled requests, and requests marked as assigned without a worker. They delete nothing. The old version of the app keeps working with the new tables until the new one is online.
