# Trial: Which Components Fit Our Web App?

| | |
| :--- | :--- |
| **When** | 28 December 2026 |
| **On what** | A cloud machine with Node.js 22, Next.js 16.5.3, React 19.3.1 and Chromium |
| **Versions** | React Aria Components 1.23.0, Base UI 1.10.0, Radix 1.10.1 |
| **Code** | Throwaway code. It is not in this repo, as our rules say for a trial |

## 1. Does It Have the Parts We Need?
We looked at what each package exports.

| | React Aria | Base UI | Radix |
| :--- | :--- | :--- | :--- |
| Dialog, menu, select, tabs, checkbox | Yes | Yes | Yes |
| Number stepper | Yes | Yes | No |
| Date and time field | Yes | No | No |
| Table | Yes | No | No |

## 2. How Much Must a Visitor Download?
We bundled a dialog, a select, tabs, a checkbox, a form and a popover, compressed, without React itself: `esbuild --bundle --minify`, then `gzip`.

| React Aria | Base UI | Radix |
| :--- | :--- | :--- |
| 64 kB | 79 kB | 53 kB |

**These are rough indications.** The parts are not exactly the same in each library, and a page loads only the parts it uses.

## 3. Does React Aria Work in Next.js?
We built one page with a number stepper, a select, a date field, a dialog and a table, styled with a CSS Module.

- The server built the page, and the browser reported no errors.
- With only the keyboard, the stepper went up, the dialog opened and closed, and the focus went back to the button.
- [axe](https://github.com/dequelabs/axe-core), a tool that looks for accessibility mistakes, found none. Such a tool finds only a part of them.

We did not test it with a screen reader, and did not build this page with the other two libraries.

## 4. How Widely Is It Used?
Downloads from npm between 21 and 27 December 2026, from `https://api.npmjs.org/downloads/point/last-week/` followed by the package name.

| React Aria (`react-aria-components`) | Base UI (`@base-ui/react`) | Radix (`radix-ui`) |
| :--- | :--- | :--- |
| 8.4 million | 36.6 million | 32.8 million |

Every automatic build counts too, so this is not the number of teams. It was also a holiday week. Many projects install the parts of Radix separately, which this number leaves out: its dialog alone had 105.1 million.
