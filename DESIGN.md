# Design notes

Scope: the customer booking pages (`/book/:slug` and `/manage/:token`). New customer screens should follow this file.

## Who it is for

A customer on a phone, often opening a link from an email. They want to answer one question fast: when is my booking, and can I move it?

## Rules

- One column, `max-w-lg`, usable from 360px wide with no sideways scrolling.
- The booking date and time come first and are the largest text in the card.
- One primary action per view (blue). Cancelling is red, sits apart, and always asks for confirmation in the page.
- Times always show the business timezone.
- Every view covers loading, error, empty (no free times) and success.
- Errors say what to do next. A failed change never clears what the customer picked.

## Tokens (existing Tailwind values)

| Use | Value |
| --- | --- |
| Page / card | `gray-50` / `white` with a `gray-200` border, `rounded-xl` |
| Text | `gray-900`, secondary `gray-600` |
| Primary | `blue-600`, hover `blue-700` |
| Danger | `red-700` text, `red-200` border |
| Success | `green-700` on `green-50` |
| Spacing | 4, 8, 16, 24, 48px |

No gradients, shadows or emojis.

## Accessibility

- Inputs have a visible, linked label. Selected times use `aria-pressed`.
- Results are announced through `role="status"` or `role="alert"`.
- Controls are at least 44px tall with a visible keyboard focus ring.
- Text meets WCAG AA contrast.

## Not decided here

A full visual redesign (IBM Plex, Phosphor icons, owner dashboard) needs its own pull request and approval. These pages match the current look until then.
