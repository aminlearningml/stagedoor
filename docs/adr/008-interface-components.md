# ADR-008: The Interface Components

**Status:** Accepted

## The Question
[ADR-006](006-tech-stack.md) chose Next.js for the web app. A button is easy to make. A dialog, a menu or a date field is not: it must work with a keyboard, a finger and a screen reader. Where do we get those, and how do we give them our own look?

## The Decision
- **Behaviour comes from [React Aria Components](https://react-spectrum.adobe.com/react-aria/index.html),** made by Adobe. It has no look of its own.
- **The look is ours,** in CSS Modules: a CSS file next to each component, which Next.js supports without an extra library.
- **Colours, sizes and type have names,** such as `--brand`, in one file. Light and dark change the values, not the components.
- **Pages use only our own components** in `apps/web`, never React Aria directly. So we can replace a part in one place.

## Why These

| | React Aria Components | Base UI | Radix |
| :--- | :--- | :--- | :--- |
| **Made by** | Adobe | The team of Material UI | WorkOS |
| **Version 1.0 of this package** | December 2023 | December 2025 | Its parts are older than this package |
| **Licence** | Apache 2.0 | MIT | MIT |
| **Latest release** | December 2026 | December 2026 | December 2026 |
| **Downloads in one week** | 8 million | 37 million | 33 million |
| **Number stepper, for choosing tickets** | Yes | Yes | No |
| **Date field and table, for the dashboard** | Yes | No | No |

- **The core argument:** it is the only one of the three with every difficult part we need. With the others, we add a second library for dates and build the behaviour of tables ourselves. Adobe also [tests it](https://react-spectrum.adobe.com/react-aria/accessibility.html) with several screen readers, which we can't do as well.
- **The weak spot:** it is downloaded about four times less than the other two, so there are fewer examples. It also has more concepts to learn.

In [our trial](../research/component-library-trial.md) it worked in Next.js with only a keyboard, and its download size was between the other two.

| We also looked at | Why not |
| :--- | :--- |
| **shadcn/ui** | Quick, and very popular. But it copies its code into our repo, built on Base UI or Radix, so the gaps above stay |
| **Material UI or Mantine** | Complete, with a look of their own that we would have to undo |
| **Tailwind CSS, for the look** | Widely used and fast to write. But a component then holds long lists of class names, which are harder to read in a review |

## What Follows
- **We build a component when a page needs it:** button, link and status for the concert page, then the stepper, text field, message and dialog for buying, then the table, menu, select, date field and tabs for the dashboard.
- **Every component is tested** with a keyboard, in light and in dark, and with axe. Someone still has to try the purchase with a real screen reader before the first release.
- **We look at this decision again** if React Aria doesn't support a new version of React in time.
