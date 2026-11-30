# VendorGraph UI Style Guide

Minimal, editorial, AI-native interface with light and dark mode: generous whitespace, one accent colour, hairline dividers, crisp type, and quiet motion.

---

## 1. Principles (the UX laws we design by)

- **Hick's law** — one primary action per screen (Ask: "Run research"). Everything else is secondary or ghost.
- **Fitts's law** — every clickable target ≥ 40×40 px (44 on touch); the primary button sits right next to the input it submits.
- **Jakob's law** — familiar layout: left sidebar nav, page title top-left, content in one readable column.
- **Law of proximity / common region (Gestalt)** — group with **spacing first, hairline dividers second, containers last**. A box is only allowed when it marks one clickable object or a truly separate surface (drawer, popover, input).
- **Miller's law / chunking** — reports and lists are broken into short labelled sections; no list shows more than ~7 equal-weight items without grouping.
- **Von Restorff effect** — the accent colour is reserved for the one thing that matters on screen (primary action, active nav item, selected mode). Nothing else is accent-coloured.
- **Doherty threshold** — feedback within 400 ms: buttons show pressed/busy states instantly, slow data shows skeletons shaped like the content.
- **Zeigarnik effect / goal-gradient** — research progress is a visible step timeline (Understand → Plan → Budget → Collect → Verify → Report) with the current step highlighted.
- **Tesler's law** — the app absorbs complexity: sensible defaults (Quick mode, location optional), advanced options collapsed.
- **Aesthetic-usability effect** — polish matters, but never at the cost of clarity.
- **Peak-end rule** — the report page is the peak: best typography, clearest proof.

---

## 2. Anti-slop rules ("no sloppy boxes")

- Maximum **one** level of bordered container. Never a card inside a card.
- Never combine border **and** filled background **and** shadow on the same element. Pick one: hairline border on the page background, *or* a subtle surface fill — not both.
- No coloured-background alert boxes (`bg-red-950`, `bg-amber-950`). Status is a **small dot or icon + text** in the status colour; errors are an inline row with an icon, message and a retry action.
- No gradients, glows, glassmorphism, neon, emoji or decorative illustrations.
- No ALL-CAPS headings except tiny eyebrow labels (11–12 px, letter-spacing `0.06em`).
- No more than 2 font weights on one screen (`400` and `600`; `500` allowed for nav/labels).
- No placeholder-only labels; every field has a visible label.
- Consistent radius, spacing and icon size everywhere (see tokens). Never add one-off values — use a token instead.

---

## 3. Colour tokens (CSS variables, both themes)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FAFAF9` | `#0B0B0C` | page background |
| `--surface` | `#FFFFFF` | `#131315` | inputs, drawers, popovers |
| `--surface-2` | `#F4F4F2` | `#1A1A1D` | hover rows, selected segments |
| `--border` | `#E7E5E2` | `#26262A` | hairline dividers, input borders |
| `--border-strong` | `#D4D2CE` | `#3A3A40` | focus-adjacent, hovered inputs |
| `--text` | `#18181B` | `#EDEDEF` | primary text |
| `--text-2` | `#52525B` | `#A1A1AA` | secondary text |
| `--text-3` | `#6B6B73` | `#8A8A93` | captions, meta (≥ 4.5:1 on `--bg`, `--surface`, `--surface-2`) |
| `--accent` | `#4F46E5` | `#8B85FF` | primary action, active nav, focus ring |
| `--accent-fg` | `#FFFFFF` | `#0B0B0C` | text on accent |
| `--accent-soft` | `#EEF0FF` | `#1C1B3A` | selected segment background |
| `--success` | `#15803D` | `#4ADE80` | observed, ok |
| `--warning` | `#B45309` | `#FBBF24` | estimated, partial, budget near limit |
| `--danger` | `#B91C1C` | `#F87171` | errors, conflicting |
| `--info` | `#0E7490` | `#67E8F9` | official, corroborated |

All text/background pairs must meet WCAG AA (4.5:1 for body text, 3:1 for large text and UI controls). Verified all pairs across `--bg`, `--surface`, and `--surface-2` in both themes; adjusted light `--text-3` from `#71717A` (4.39:1 on `--surface-2`) to `#6B6B73` (4.80:1 on `--surface-2`, 5.06:1 on `--bg`).

### Evidence labels
One consistent mapping everywhere (report, drawers, graph legend), rendered as a **dot + label text**, never a filled pill:

| State | Token |
|---|---|
| Observed | `--success` |
| Official | `--info` |
| Corroborated | `--info` |
| Inferred | `--text-2` |
| Estimated | `--warning` |
| Forecast | `--warning` |
| Unverified | `--text-3` |
| Conflicting | `--danger` |

---

## 4. Typography

- **Sans:** Inter Variable (`@fontsource-variable/inter`)
- **Mono:** JetBrains Mono Variable (`@fontsource-variable/jetbrains-mono`) — only for credits, IDs, URLs, and code.
- **Scale** (`px` / `line-height` / `weight`):
  - Display: `32 / 40 / 600`
  - H1: `24 / 32 / 600`
  - H2: `18 / 28 / 600`
  - Body: `15 / 24 / 400`
  - Small: `13 / 20 / 400`
  - Caption: `12 / 16 / 500`
- Use `font-feature-settings: "cv11", "ss01"` and `tabular-nums` for any figures.
- **Reading width:** report prose max `68ch`.

---

## 5. Spacing, radius, elevation, icons

- **4-pt scale:** `4, 8, 12, 16, 24, 32, 48, 64` px.
  - Sections are separated by `48` px.
  - Items in a group are separated by `12–16` px.
- **Radius:**
  - `6px` — inputs, buttons
  - `10px` — drawers, popovers, the rare card
  - `9999px` (full) — dots, avatars
  - No other border-radius values.
- **Elevation:** none on the page. Only floating layers (drawer, popover, toast, command menu) get one soft shadow plus a `1px` `--border`:
  - Light: `0 8px 24px rgb(0 0 0 / 0.08)`
  - Dark: `0 8px 24px rgb(0 0 0 / 0.5)`
- **Icons:** `lucide-react`, `16px` in text/buttons, `18px` in nav, `strokeWidth={1.75}`, colour inherits text.

---

## 6. Motion

- **Durations:** `120ms` (hover/press), `200ms` (enter/exit), `280ms` (drawers).
- **Easing:** `cubic-bezier(0.2, 0, 0, 1)`.
- Animate only `opacity` and `transform`.
  - Drawers slide `16px` + fade.
  - List items fade in with a `30ms` stagger, max `8` items.
- Respect `prefers-reduced-motion`.

---

## 7. Layout

- **App shell:** `240px` sidebar (collapsible to `64px` icon rail), content column max `960px` (report and graph pages may expand to `1200px`), page padding `32px` desktop / `16px` mobile.
- **Sidebar:** no boxes. Active item uses `--surface-2` background + `--text` + `2px` `--accent` bar on the left. Theme toggle and settings live in the sidebar footer.
- **Mobile (`< 768px`):** sidebar becomes a top bar with a menu sheet; all tables become stacked rows; no horizontal page scroll at `375px`.

---

## 8. Light and dark mode

- Tokens defined on `:root` (light) and `[data-theme="dark"]`.
- Default follows `prefers-color-scheme`; a three-way toggle (`Light` / `Dark` / `System`) lives in the sidebar footer and is persisted in `localStorage` (wrapped in `try/catch`).
- Set `data-theme` on `<html>` before first paint via a small inline script in `index.html` to prevent flash of wrong theme.
- Set `color-scheme: light dark` so native inputs and scrollbars match the active theme.
- React Flow and d3 graph colours must read from the same CSS variables.
