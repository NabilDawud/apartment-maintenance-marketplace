# The look

A building at dusk. Each unit is a window, and a lit window means that something there is waiting for you: a request, or somebody who asks to join the unit. Owners see their real buildings this way, with the real unit numbers. Tenants, and owners of a single unit, see their own units in a building whose other windows have no name.

The front door stands for the shared parts: the stairs, the roof, the lift. It is lit like a window. In lists, a blue sign with a door takes the place of the unit's number.

Floors are drawn in order, whichever way the owner typed them: "3", "٣", "third", "الثالث", "ground", "أرضي", "B2" or "قبو". `src/domain/floors.ts` knows the words. Anything else, such as "roof", goes on top. Beside the unit, a floor with a number reads "Floor 3", and other words stay as they are.

The same small window marks the state of every request in lists, so the drawing and the lists say the same thing.

## Light means one thing

| Window | Meaning | Colour |
| --- | --- | --- |
| Lit | It is your turn | `lamp` |
| Pale | Someone else is on it | `pale` |
| Dark | Nothing is open | `glass` |

Amber is never decoration. A page where nothing waits for the reader has no amber on it, apart from the logo. The state is always written in words as well, so nobody depends on the colour.

## Colours

They are in `src/app/globals.css`, and Tailwind's own colours are switched off so that no others slip in.

| Use | Names |
| --- | --- |
| Text | `ink`, `muted` for secondary text |
| Surfaces | `page`, `white`, `line` for dividers, `field` for the edges of inputs |
| Actions | `plate`, the blue of enamel door plates, `plate-deep` when pressed, `plate-wash` when chosen |
| Waiting for you | `lamp`, `lamp-wash` behind the next step |
| Results | `good` and `bad`, each with a `-wash` for backgrounds |
| The building | `wall`, `glass`, `sky-1` to `sky-5` |

## Type

Beiruti (`font-display`) for headings, prices and unit numbers. IBM Plex Sans Arabic (`font-sans`) for everything else. Both cover Arabic and Latin, so the two languages look alike. Sizes: `sm`, `base`, `lg`, `item`, `section`, `title`, `hero`.

Numbers are Latin digits in both languages. Dates and prices come from `src/domain/dates.ts` and `src/domain/money.ts`.

## Building blocks

| For | Use |
| --- | --- |
| The frame of a page | `Page`, `Section`, `Panel`, `Empty` in `components/shell/page.tsx` |
| Buttons | `Button`, `ButtonLink` in `components/ui/button.tsx`. One `primary` per view |
| Forms | `ActionForm`, `SubmitButton` and the fields in `components/ui/fields.tsx`. They show errors beside the field, keep what was typed, and ignore a second press |
| Asking before an action that can't be undone | `ActionDialog` in `components/ui/dialog.tsx` |
| Lists | `Rows` and `Row` in `components/ui/rows.tsx`, and `Pages` in `components/ui/pages.tsx` for the links between the pages of a long list |
| A unit's number or the shared parts, a state, a rating | `Plate`, `PlacePlate`, `Light`, `Rating` in `components/ui/marks.tsx` |
| Buildings | `Facade` for a real one, with `partial` when only some units are known, such as a tenant's. `PlainFacade` for a drawing without names |

## Rules

- No shadows and no gradients. Edges are 4 px on plates and 6 px on everything else.
- Everything that can be pressed is at least 44 px high.
- Nothing touches or leaves its box from 320 px on, and no page is wider than the screen, also with text at 200 %. `tests/browser/layout.test.ts` opens every page with long names in both languages and looks for that.
- Parts that stand in wide and in narrow places ask for the room they have (`@container`, `@lg:`), not for the size of the screen (`lg:`).
- The sign with a unit's name never shrinks. Names from seven letters on are written smaller, and long ones wrap between words.
- Nothing moves for people who asked for less motion.
- Use `start` and `end` instead of left and right, so that both directions work. Icons that point somewhere are mirrored in Arabic.
- Text that people wrote gets `dir="auto"` or a `<bdi>`. Inside a sentence, wrap it with `isolate()`.
- Buttons say what they do, with the same words as the message that follows.
- An error says what is wrong and how to fix it. An empty page says what will appear there and offers the first step.
- In Arabic, buttons are verbal nouns (“إرسال البلاغ”), so they don't assume a man or a woman is reading.
