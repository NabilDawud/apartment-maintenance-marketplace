# Who can see and do what

The code for these rules is in `src/server/access.ts` (who sees what) and `src/domain/request-flow.ts` (what happens next). Pages and actions both use them, and the tests in `tests/` check them for every role.

## A repair, step by step

| Step | Who acts | What they do |
| --- | --- | --- |
| Reported | Owner | Asks workers for offers, or rejects the request with a reason |
| Offers | Workers, then the owner | Send offers; the owner compares and chooses |
| Worker chosen | Worker | Starts the work, or gives the job back with a reason |
| Work | Worker | Reports that it is finished |
| Check | Tenant | Confirms the repair, or sends it back with a reason. When the tenant has moved out, the owner checks it |
| Closed | Owner | Closes the request |

The owner can close a request without the tenant's answer after 3 days, or at once if the tenant has moved out (see "Moving out"). The tenant can cancel until a worker is chosen, and the owner until the work is finished, with a reason.

## When a worker does not come

- Until the work is finished, the owner can replace the worker, and the worker can give the job back. Both need a reason, which the owner, the tenant and that worker can read.
- When the planned day has passed, or a week without a planned day, the request waits for the owner: ask the worker, or replace them. The worker can still start.
- The request goes back to the offers. Offers that are still valid count again, and those workers are told. When there is none, the owner asks for new ones.
- The earlier worker no longer sees the request, its address or the names. The page of their offer says how the job ended. They can't send another offer in the same round, but the owner can invite them to a new one.
- The new worker does not see the comments and steps from before they were chosen.
- The earlier job stays saved. It does not count as a finished job of that worker.
- Lists say since when each open request has been waiting.

## Who sees what

| | Tenant | Owner | Invited worker | Chosen worker | Administrator |
| --- | --- | --- | --- | --- | --- |
| Problem and area | Yes | Yes | Yes, as the owner wrote it | Yes | Yes |
| Address and names | Yes | Yes | No | Yes | Yes |
| Offers and prices | No | Yes | Their own | Their own | No |
| Private comments | Yes | Yes | No | No | No |
| Hidden comments, with the reason | No | No | No | No | Yes |

- Until a worker is chosen, every comment is only for the tenant and the owner. The worker who is chosen later does not see those comments. After that, the tenant and the owner decide for each comment.
- A building's owner sees requests of units that belong to someone else only when “I handle requests for all units” is on.
- Workers see and answer open jobs only after an administrator approved their profile. A changed profile is checked again; one that was sent without a change stays approved.
- An old invitation still opens, and says what happened: another worker was chosen, or the owner stopped. The address and the names stay hidden.
- Everybody can open the page of a worker who can take jobs. Owners can also open it for a worker who sent them an offer and is being checked again, without the text that nobody has checked yet.
- Owners and tenants never see a worker's email address.

## What administrators can stop

Administrators find everybody under "People", by name or email. Every decision is saved with its date, its author and the reason. Only administrators can open those pages.

| | Suspend a worker | Switch an account off |
| --- | --- | --- |
| For | Complaints, or papers that have to be checked | Fraud, threats, or somebody who must not come back |
| Log in | Still possible | Every session ends at once, and nobody can log in |
| New jobs | None: not listed, invited or chosen | The same |
| Running jobs | **The worker can finish them** | **Wait for the owner, who replaces the worker** |
| The reason | The worker reads it | Only administrators read it |
| Undone by | "Lift the suspension" | "Switch the account on" |

- In both cases the owners of the running jobs get a notification and can replace the worker. They read that the worker was stopped, not why. The app never ends a job by itself, so a mistake can be undone.
- A job that was already finished stays with the tenant for the check. If the tenant sends it back and the account is off, it waits for the owner.
- Lifting a suspension brings the approval back. If the worker had sent a changed profile that nobody has checked, the profile waits for review first.
- A suspension stays when the account is switched off and on again.
- Switching off the account of an owner or a tenant deletes nothing. The requests of an owner wait until the account is on again. When a tenant does not answer after a repair, the owner can close the request after 3 days as usual.
- The account of an administrator cannot be switched off, so nobody can lock everyone out.
- A rating or a comment can be hidden with a reason, and shown again. Its author gets a notification with the reason. A hidden rating does not count in the average; only administrators and its author still see it. A hidden comment is there only for administrators.
- Private comments stay between the tenant and the owner. Administrators cannot read them, and so cannot hide them.

## Joining a unit

Every unit has its own code. A tenant, or the owner of a single unit, enters the code or opens the link with it. The owner of the unit approves tenants; the owner of the building approves unit owners. A code alone opens nothing.

When the owner of the building gives a unit to another owner, the previous owner gets a notification. The tenants who live there get one with the name of the new owner.

## Moving out

- The tenant leaves the unit, or the owner of the unit ends the tenancy. The question before that names the requests that are still open and says what happens to them.
- From then on the tenant can no longer report problems for the unit. They still see their old requests, can write comments, and can ask to join again.
- Open requests stay open. Each one says since when the tenant is gone, for everyone who sees it, and its history has a line about it.
- When the work is finished, the owner is asked to check it, not the tenant. The owner can close the request at once. The tenant can still confirm the repair or send it back.
- The next tenant of the unit cannot see these requests. When they report a problem in the same trade, the page says that an earlier tenant already reported one, and names the trade only. They can always send the report.
- Until workers are asked for offers, the owner sees on a request which others are open for the same unit and trade, and can reject one that is there twice.
- A tenant who comes back gets their open requests back, and answers them as before. Finished requests stay with the earlier tenancy.

## Archiving

- A unit with a tenant or an open request cannot be archived. The same goes for a building with such a unit, or with units that belong to someone else.
- Archiving deletes nothing: finished requests stay readable. People still waiting to join get an answer.
- Adding a unit with the name of an archived one brings the archived unit back, with a new code.

## Offers

- An owner chooses the offer that is on the screen. If the worker changed it in the meantime, the owner has to read the new version first.
- Offers cannot arrive after the last day, and an expired offer cannot be chosen.
- Only offers that can be chosen now count: not expired, and from a worker who can take jobs. When there is none, the owner reads why and what to do. An expired offer is on the worker's list of things to do until they update it.
- Days for offers and visits lie between today and a year from now. A visit day that has passed is marked, and it does not become the plan of the job.
- Prices are stored in agorot, as whole numbers. The highest price is one million shekels.

## Names and history

- Names are saved without characters that nobody can see, and without vowel marks that have no letter in front of them. So two units that look the same have the same name, and a building can have each name only once.
- Every step of a request is recorded with the person who took it. The first version of the app saved only the times of some steps: the history shows them without a name.
