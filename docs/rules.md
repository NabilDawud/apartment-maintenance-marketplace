# Who can see and do what

The code for these rules is in `src/server/access.ts` (who sees what) and `src/domain/request-flow.ts` (what happens next). Pages and actions both use them, and the tests in `tests/` check them for every role.

## A repair, step by step

| Step | Who acts | What they do |
| --- | --- | --- |
| Reported | Owner | Asks workers for offers, or rejects the request with a reason |
| Offers | Workers, then the owner | Send offers; the owner compares and chooses |
| Worker chosen | Worker | Starts the work, or gives the job back with a reason |
| Work | Worker | Reports that it is finished |
| Check | Tenant | Confirms the repair, or sends it back with a reason. When no tenant lives there, the owner checks it |
| Closed | Owner | Closes the request |

The owner can close a request without the tenant's answer after 3 days, or at once if no tenant lives there. The tenant can cancel what they reported until a worker is chosen, and the owner every request until the work is finished, with a reason.

## Who reports what

| | Tenant | Owner |
| --- | --- | --- |
| A unit | Those they rent | Those whose requests they handle: their own, and all units of their building when “I handle requests for all units” is on |
| Shared parts: stairs, roof, lift | No | Only the owner of the building |

- When a tenant lives in the unit, a report of the owner is also the tenant's request: they get a notification, see it, write comments and check the repair. When there are several tenants, it is the one who came first. The tenant can't cancel it.
- Without a tenant, the owner checks the repair: they close the request, or send the work back with a reason. The same goes for shared parts, for a tenant whose account was switched off before the report, and after the tenant has moved out.
- A request without a tenant stays that way when somebody moves in later.
- An owner cancels what an owner reported. Only the report of a tenant can be rejected.
- The shared parts belong to the owner of the building alone. Owners of single units don't see those requests.
- Workers see these requests like all others: the problem and the area first, the address and the owner's name after they are chosen.
- Before a worker is chosen, only the owner reads the comments of a request without a tenant. After that the worker reads the new ones.
- The form says when a request for the same place and trade is still open. It can always be sent.

## When two owners handle a unit

The owner of a unit and the owner of its building both handle its requests when “I handle requests for all units” is on. Each of them can take every step of an owner.

- The other one gets a notification, with the name of the person who did it, when one of them reports a problem, rejects, cancels or closes a request, asks for offers or stops them, chooses or replaces a worker, or sends the work back.
- Each of them can rate the worker once, and reads only their own rating under “Your rating”. Both count in the average.
- The owner of the building reads on the request whose unit it is.

## Which workers are asked

- The owner chooses the area of a building from the same list in which workers say where they work: North Gaza, Gaza City, Central Gaza or South Gaza. Khan Younis and Rafah belong to the south. The city is written next to it, for the workers to read.
- When the owner asks every approved worker in a trade, only those who work in that area are asked. Workers there who are approved later see the request too. All others can't see it.
- When the owner chooses the workers, those from that area come first. The owner can also choose somebody from elsewhere, and reads that they don't work there. In both groups the best rated ones stand first. With more than ten workers, a search by name finds the others, and those who are already chosen stay in sight.
- A building from before this rule has no area when its city was not a known one. Until its owner chooses one, everyone in the trade is asked. The owner reads that on the page of the building and when they ask for offers.
- A worker can change their areas at any time, and the change counts at once, without a new check. They see the open requests of a new area right away, but get no notification for those. In an area they leave, the jobs they were asked for and their open offers stay: the owner can choose such an offer, and the worker can change it or take it back.
- Changing the area of a building also changes who sees its open requests. Workers who were already invited stay invited.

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
| Photos of the problem | Yes | Yes | Those the owner chose, while the offers are open | Yes, while they have the job | Yes |
| Private comments | Yes | Yes | No | No | No |
| Hidden comments, with the reason | No | No | No | No | Yes |

- Until a worker is chosen, every comment is only for the tenant and the owner. The worker who is chosen later does not see those comments. After that, the tenant and the owner decide for each comment.
- A building's owner sees requests of units that belong to someone else only when “I handle requests for all units” is on.
- Workers see and answer open jobs only after an administrator approved their profile. A change of trades, experience or the text about them is checked again. A change of areas is not, and a profile that was sent without a change stays approved.
- Before asking for offers, the owner checks the title and the description, and can change both. Until a worker is chosen, workers read only these texts, also in notifications. The request itself keeps the words of the person who reported it. When the owner asks again, the form starts with the texts of the last time.
- An old invitation still opens, and says what happened: another worker was chosen, or the owner stopped. The address and the names stay hidden.
- Everybody can open the page of a worker who can take jobs. Owners can also open it for a worker who sent them an offer and is being checked again, without the text that nobody has checked yet.
- Owners and tenants never see a worker's email address.

## Photos of a problem

- A tenant or an owner can add up to three photos to their report. Whoever reported the problem can add or remove some until workers are asked for offers.
- The form says who will see them, and asks to leave out people, papers and anything that shows the address. When asking for offers, the owner chooses which photos workers see. The worker who is chosen sees all of them.
- Workers who were not chosen, gave the job back or were replaced no longer see any. The next tenant of the unit does not see them either.
- Knowing the address of a photo is not enough: the app checks every time who opens it.
- The app saves every photo as a new picture, at most 1,600 pixels wide or high. What the camera hides in the file, such as the place, is not saved.
- An administrator can remove a photo with a reason. Whoever added it gets a notification with the reason.
- A removed photo is really deleted. Photos are also deleted one year after the request was closed, cancelled or rejected: the next time somebody adds photos after that. The text stays.
- One person can add 15 photos in a day. When the storage is nearly full, the form says that photos can't be added at the moment, and the report can be sent without them.

## What administrators can stop

Administrators find everybody under "People", by name or email. Every decision is saved with its date, its author and the reason, also those about a work profile. Only administrators can open those pages.

When a worker who was approved before sends a changed profile, the administrator reads the approved trades, experience and text below the new ones. Areas are not compared, because they need no check. For decisions about profiles from before 28 December 2026, only the last one of each worker is in the history.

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
- Lifting a suspension brings the approval back. If the worker had sent a changed profile that nobody has checked, the profile waits for review first, and administrators get a notification.
- A suspension stays when the account is switched off and on again.
- Switching off the account of an owner or a tenant deletes nothing. The requests of an owner wait until the account is on again. When a tenant does not answer after a repair, the owner can close the request after 3 days as usual.
- The account of an administrator cannot be switched off, so nobody can lock everyone out.
- A rating or a comment can be hidden with a reason, and shown again. Its author gets a notification with the reason. A hidden rating does not count in the average; only administrators and its author still see it. A hidden comment is there only for administrators.
- Private comments stay between the tenant and the owner. Administrators cannot read them, and so cannot hide them.

## Forgotten password

- The login page sends a link by mail. It works once, within one hour. Opening it does not use it up; choosing a password does.
- The new password logs every device out and ends all other links. An account that is switched off stays off.
- A new password chosen in the account ends the links too.
- The answer is the same whether or not the address has an account, and also when the mail could not be sent.
- One account gets at most three mails an hour, and one visitor can ask five times an hour.
- The mail does not contain the name of the account. Whoever registers with somebody else's address could use it to write to them in our name.
- Without the settings for mail, the login page does not offer it.

## The email address of an account

- The page “Account” says whether the address is confirmed. A link sent there confirms it. A new password from a link in a mail confirms it too.
- Nobody has to confirm their address: an account works the same without it. The address matters for a forgotten password.
- To change the address, the person writes the new one and their password. The link goes to the new address, and the account keeps the old one until the link is used. An address that another account uses is refused.
- After the change, the old address gets a mail that says so, without the new address. Links to a new password that went to the old one no longer work.
- A link works once, within one day, and only the newest one. Opening it does not use it up; pressing “Confirm” does. It works on every device, without logging in.
- A new password ends these links, so a stranger who was in the account can't take it over afterwards.
- One account can ask for five links a day, and one address gets at most five a day.
- Without the settings for mail, the page only shows the address.

## Joining a unit

Every unit has its own code. A tenant, or the owner of a single unit, enters the code or opens the link with it. The owner of the unit approves tenants; the owner of the building approves unit owners. A code alone opens nothing.

When a code went to the wrong person, the owner of the unit can replace it, also while a tenant lives there. The old code and its link stop working at once. Tenants keep the unit. People who already asked to join stay on the list, and the owner can reject them there.

The request of somebody whose account is switched off can't be approved. It is not on the owner's list and lights no window until the account is on again.

When the owner of the building gives a unit to another owner, the previous owner gets a notification. The tenants who live there get one with the name of the new owner.

A unit of another owner can go back to the owner of the building:

- The owner of the unit can give it back, and the owner of the building can take it back, for example when the wrong person was approved. Nobody has to agree, but the other one gets a notification with the name of the person who did it. The tenants read who the owner is now.
- Tenants, open requests and people who are waiting to join stay with the unit. The previous owner no longer sees them.
- Only after that can the unit, or the whole building, be archived.

## Moving out

- The tenant leaves the unit, or the owner of the unit ends the tenancy. The question before that names the requests that are still open and says what happens to them.
- From then on the tenant can no longer report problems for the unit. They still see their old requests, can write comments, and can ask to join again.
- Open requests stay open. Each one says since when the tenant is gone, for everyone who sees it, and its history has a line about it.
- When the work is finished, the owner is asked to check it, not the tenant. The owner can close the request at once, or send the work back. The tenant can still confirm the repair or send it back too.
- The next tenant of the unit cannot see these requests. When they report a problem in the same trade, the page says that one was already reported, and names the trade only. It says the same about reports of the owner from before they came. They can always send the report.
- Until workers are asked for offers, the owner sees on a request which others are open for the same place and trade, and can reject or cancel one that is there twice.
- A tenant who comes back gets their open requests back, and answers them as before. Finished requests stay with the earlier tenancy.

## Archiving

- A unit with a tenant or an open request cannot be archived. The same goes for a building with such a unit, with an open request for its shared parts, or with units that belong to someone else.
- Archiving deletes nothing: finished requests stay readable. People still waiting to join get an answer.
- A request to join that arrives while the unit is being archived gets an answer too, or the person reads that the code is not valid. When a tenant is approved at that moment, either they live there and the unit stays, or the unit is archived and they are rejected.
- Adding a unit with the name of an archived one brings the archived unit back, with a new code.
- Another unit can also get the name of an archived one. The archived unit is then called “5 (2026-12-24)”, and the next one of the same day “5 (2026-12-24, 2)”.

## Offers

- An owner chooses the offer that is on the screen. If the worker changed it in the meantime, the owner has to read the new version first.
- Offers cannot arrive after the last day, and an expired offer cannot be chosen.
- Only offers that can be chosen now count: not expired, and from a worker who can take jobs. When there is none, the owner reads why and what to do. An expired offer is on the worker's list of things to do until they update it.
- Days for offers and visits lie between today and a year from now. A visit day that has passed is marked, and it does not become the plan of the job.
- Prices are stored in agorot, as whole numbers. The highest price is one million shekels. Workers can write them with “₪” or “شيكل”, with a space or a comma between thousands, and with a point or a comma for agorot. What could mean two prices is refused, such as “1.500”.
- When a request is cancelled at the moment its offers are decided, the first of the two counts. The second person reads that the request was cancelled, or that a worker was already chosen.
- When the owner changes the last day for offers, workers who were asked and have not declined get a notification with the new day, and so do those who sent an offer. Saving without a change tells nobody and adds nothing to the history.
- A worker who declined a job can still send an offer until the last day.

## Notifications while the app is closed

- Everybody except administrators can turn them on for a phone or computer, on the page “Account”. The browser asks for permission only after that press.
- Only what somebody waits for goes there. Owners: a new offer, an urgent report of a tenant, finished work that they check. Tenants: a worker was chosen, finished work that they check. Workers: an invitation to send an offer, and that their offer was chosen. Everything else is only in the app.
- They can be read on a locked screen. So they say what happened and the title of the request, without names, prices or addresses.
- They belong to a login. After logging out, a new password on another device, or when an administrator switches the account off, this device gets nothing any more. When somebody else logs in, they have to turn them on themselves. For the same person they go on after the next login, unless they logged out.
- They come in the language the person last used on this device.

## Names and history

- Names are saved without characters that nobody can see, and without vowel marks that have no letter in front of them. So two units that look the same have the same name, and a building can have each name only once. The names of units are saved with Latin digits, so “٢” is “2”.
- Every step of a request is recorded with the person who took it. The first version of the app saved only the times of some steps: the history shows them without a name.
