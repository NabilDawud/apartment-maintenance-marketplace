# Put it online with Vercel and Neon

1. Create a PostgreSQL project in Neon and a project in Vercel connected to this repository.
2. In Vercel, set `DATABASE_URL` (Neon's pooled address), `DATABASE_URL_UNPOOLED` (the direct one, without `-pooler`, for production only), `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` (the public address, also for previews). Logging in works on the addresses of previews too. Give previews a database of their own, so they never touch real data. A preview without these settings shows only the public pages.
3. Deploy. This also creates the tables.
4. Once, from your own computer, with `DATABASE_URL` set to Neon's direct address, run `npm run db:seed`.

Vercel's integration for Neon sets both addresses by itself.

## Mail, for “Forgot your password?”

The app sends mail through [Resend](https://resend.com). Without it everything else works, and the login page does not offer a new password.

1. In Resend, add a domain. Use a name of its own under yours, such as `mail.example.com`, so that the mail you already have there is not affected.
2. Add the records that Resend shows at the company where you manage your domain, and wait until Resend says “Verified”. Leave click tracking off: it would replace the links in the mails.
3. In Resend, create an API key with “Sending access” for this domain only.
4. In Vercel, set `RESEND_API_KEY`, and `MAIL_FROM` to an address of that domain, such as `Siyana <no-reply@mail.example.com>`. It has to be exactly the domain you added: otherwise Resend answers 403 and sends nothing. Set both for production only, and deploy again.

When a mail cannot be sent, the visitor does not notice. The reason is in Vercel's log, under “A mail was not sent”.

## What the free plans allow

Checked on 26 December 2026. Look now and then how much is used, above all at Neon.

| | Free for a month | Where to see it |
| --- | --- | --- |
| Neon | 100 CU-hours: 400 hours with the smallest size, about 13 a day | The project in Neon, “Overview”, “Usage” |
| Vercel | 1,000,000 function calls, 4 hours of CPU time | The project in Vercel, “Usage” |

**When Neon's hours are used up, the database stops until the next month, and the whole app with it.** What counts is how long the database is awake, not how much it does. It sleeps after 5 minutes without a request.

That is why the bell does not ask for its number all the time. It asks when somebody opens another page or comes back to the tab, and once a minute only while the tab is visible and the person pressed, typed or scrolled in the last 5 minutes. So the database can sleep about 10 minutes after the last person stopped using the app. Keep this in mind for anything else that asks regularly, such as a service that checks whether the site is online. The times are in [bell.ts](../src/components/shell/bell.ts).

Sources: [Neon](https://neon.com/docs/introduction/plans), [Vercel](https://vercel.com/docs/plans/hobby).

## Checks before a merge

GitHub checks every pull request with [.github/workflows/checks.yml](../.github/workflows/checks.yml): “Code” (lint and types), “Rules and database” and “Browser”. They use new, empty databases and no real settings. Merge only when all three are green. The same commands run on your own computer, see “Commands” in the [README](../README.md#commands).

## New versions change the database by themselves

Vercel runs `vercel-build` instead of `build`. After a production build it applies new migrations with [prisma/deploy.mjs](../prisma/deploy.mjs), and only then the new version goes online. Previews never change a database. When the build or a migration fails, the version before stays online.

So before you merge a migration:

- **The version that is online has to work with it.** It keeps running while the database changes, and it is the one you go back to. Add first, and remove in a later version.
- **Test it with the data it will meet**, see `tests/integration/migrations.test.ts`.
- **Does it change or delete data? Make a snapshot first:** in Neon, “Backup & restore”, “Create snapshot”. Nothing here makes a backup. Without a snapshot, Neon's free plan can only go back 6 hours.

## When a migration fails

Does the log say `P1001`? Then the build could not reach the database, and nothing has changed. Neon's free plan lets a database sleep when nobody uses it, so the build waits up to 30 seconds for it. If that was not enough, open the live site once and deploy the same version again. The steps below are only for a migration that failed itself.

PostgreSQL undoes the whole migration, so the data is as it was. Prisma remembers the failure and refuses every later deployment. Correct the file, tell Prisma about it from your own computer with `DATABASE_URL` set to the direct address, and deploy again:

```sh
npx prisma migrate resolve --rolled-back <name of the migration>
```

## Move a database that is older than the migrations

The first versions created their tables with `prisma db push`, so Prisma does not know that the first migration is already in place. Do this once, before the new version goes online:

1. Make a backup: a branch in Neon, or `pg_dump`.
2. Mark the first migration as applied:

   ```sh
   npx prisma migrate resolve --applied 20261224000000_baseline
   ```

3. Deploy the new version. It applies the rest.

The other migrations also repair rows that earlier bugs left behind: names of units with invisible characters or Arabic digits, tenants who joined the same unit twice, offers still open on cancelled requests, and requests marked as assigned without a worker. They delete nothing. The old version of the app keeps working with the new tables until the new one is online.
