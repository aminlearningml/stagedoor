# Design Guide: How It Looks and Sounds

> Merging this page means the Owner agrees with every line in it. Read it before you build or review anything a visitor sees. [ADR-008](../adr/008-interface-components.md) says where the components come from.

**The look will change one day.** So it lives in one place: a new look changes the tokens, the logo and the shared components, and no page.

## 1. Rules for Reusable Components
A reviewer can check each of these.

| # | Rule |
| :--- | :--- |
| D1 | **Every value is a token.** Colour, type size, space, corner and shadow come from `apps/web/styles/tokens.css`. No other file holds a colour code or its own size. Layout may use `0`, `auto`, `%`, `fr` and `1px`. |
| D2 | **Pages are built from shared components,** which live in `apps/web/components/`. A page may arrange them, but has no button, field, table, dialog or status of its own. |
| D3 | **Only `apps/web/components/` imports React Aria.** |
| D4 | **A different look is a named variant,** such as `variant="secondary"`. A component doesn't accept a class name or a style from outside. |
| D5 | **No copies.** If a component almost fits, extend it. Make a new one only for a new job. |
| D6 | **A component knows nothing about concerts or orders,** unless its name says so, such as `TicketStepper`. It gets its data from the page and never fetches it. |
| D7 | **Space around a component belongs to the page,** so the component fits everywhere. |
| D8 | **The name of the product and the logo each have one home:** one setting and one `Logo` component. |
| D9 | **One page shows every component** in all its variants, in light and in dark. A new component or variant is added there in the same pull request. |

The first pull request with components also adds a check for D1 and D3 to `./check.sh`. The reviewer guards the rest.

## 2. Colour
Almost everything is white, slate or grey. **Petrol marks what you can do next**, and nothing else. A token is named after its job, never after its colour.

| Token | For | Light | Dark |
| :--- | :--- | :--- | :--- |
| `--background` | The page | `#ffffff` | `#0b141b` |
| `--surface` | Quiet blocks, such as a summary | `#f3f6f8` | `#14212b` |
| `--text` | Text | `#0f1c26` | `#e8eff3` |
| `--text-quiet` | Less important text | `#4c5d69` | `#a3b4bf` |
| `--action` | Main button, link, current page | `#0b6075` | `#7cd0e3` |
| `--on-action` | Text on `--action` | `#ffffff` | `#06222b` |
| `--line` | Lines between rows | `#dbe2e7` | `#283843` |
| `--border` | The border of a field or button | `#788a96` | `#6f8391` |
| `--good` | Paid, on sale | `#0f6b3c` | `#7fdba5` |
| `--warning` | Few left | `#7d4b00` | `#f2c66d` |
| `--bad` | Failed, sold out | `#b0201a` | `#ffa198` |
| `--stage` | The dark block with the search, the stage on a seat plan | `#0f1c26` | the same |
| `--on-stage` | Text on `--stage` | `#ffffff` | the same |
| `--light` | Light out of the door | `#c4ebf3` | the same |

The `--drawing-…` tokens are only for the drawings, and don't change in the dark.

- **All text reaches WCAG AA:** 4.5 to 1, and 3 to 1 for the border of a field. A changed value is measured again, in light and in dark.
- **Never colour alone.** A status always has an icon and a word.
- **Light or dark** follows the visitor's device.

## 3. Type, Space and Shape
- **Typeface:** Geist, from the npm package `geist` (SIL Open Font License). We serve it ourselves.
- **Sizes:** 14, 16, 18, 21, 28, 34 and 52 pixels, written in `rem`. Body text is 16, and nothing is smaller than 14.
- **Weights:** 400 for text, 650 for titles, 700 for buttons and labels. Titles are set 3% tighter.
- **Prices and counts** use figures of equal width (`tabular-nums`).
- **Space:** 4, 8, 12, 16, 24, 36, 56 and 84 pixels.
- **Corners:** 8 pixels.

## 4. Behaviour
- **One main button per screen.** The others are secondary.
- **Everything you can press** is at least 44 by 44 pixels.
- **Everything works with only a keyboard,** and the focus is always visible: a ring of 3 pixels in `--text`.
- **Widths:** a page is at most 1200 pixels wide. A page with one job, such as signing in, stays at the 480 pixels of `--text-width`. Two columns become one on a phone.
- **It works from 360 pixels wide,** without scrolling sideways. Design the phone first.
- **Every screen has a design for** loading, empty, a mistake, and sold out.
- **Motion** stops when the visitor's device asks for less motion.

## 5. Tone of Voice
Short, friendly and exact, like good door staff. We say what happened, and then what to do next.

| We say | We don't say |
| :--- | :--- |
| Your tickets are held. Pay to keep them. | Hurry! Only minutes left! |
| Your payment didn't go through. You haven't been charged. Try again. | Oops! Something went wrong. |
| Concert cancelled. Everyone gets their money back. | We regret to inform you of a change to your event. |

- Say **concert, ticket type and organiser** on a screen, not the names of our tables.
- Never use a countdown or a number to rush someone. "12 left" is fine when it is true.
- Every page says that this is a demo and that nothing is really sold.

## 6. Logo and Pictures
- **The [logo](logo.svg)** is an open door with light falling out. The name stands to its right in Geist, weight 650. Don't recolour or stretch it.
- **Pictures** must have a licence that allows use in a public repo, or be our own drawings. Each concert has a drawing of the open door, made from its ID, so it is always the same. Never a real artist, because our concerts are made up.

## 7. What We Build First

| For | Components |
| :--- | :--- |
| **Finding a concert** | Page frame, logo, search block, concert card, concert drawing |
| **The concert page** | Columns, ticket type, seat plan, button, link, status, message |
| **Buying and the account** | Form, ticket stepper, text field, select, checkbox, order summary, item card |
| **The dashboard** | Table, menu, select, date and time field, tabs |
