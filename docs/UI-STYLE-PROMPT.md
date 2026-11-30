# Antigravity prompt — VendorGraph UI redesign (style guide + implementation)

Paste everything below the line into Antigravity. It is one prompt with five phases; ask Antigravity to stop and show a screenshot after each phase.

---

## ROLE AND GOAL

You are a senior product designer and front-end engineer. Redesign the VendorGraph web app (`web/`) into a **minimal, elegant, consistent** interface with **light and dark mode**. The look: calm, editorial, AI-native — like a modern research tool, not a dashboard full of boxes. Think lots of whitespace, one accent colour, hairline dividers, crisp type, quiet motion.

First write the style guide to `docs/STYLE-GUIDE.md`, then implement it as design tokens, then rebuild the shared components, then restyle every page.

**Do not change any behaviour, API calls, routes, data shapes or server code.** This is a visual and UX pass only. Never print or log key values.

Current state (from inspection): React 19 + Vite + Tailwind v4 (`@import "tailwindcss"` in `src/index.css`, no theme), lucide-react icons, motion, React Flow, d3-force. Colours are hard-coded (`bg-zinc-900`, `border-zinc-800` ×70, `indigo-*`, `amber-950`, `red-950` boxes). Shared components live in `src/components/ui.tsx` (Button, StateBadge, Skeleton, EmptyState, ErrorBanner) and `src/components/AppShell.tsx`. Pages: `features/ask/AskPage`, `research/ResearchPage` + `EvidenceDrawer`, `history/HistoryPage`, `vendorgraph/VendorGraphPage` + `GraphPage` + `RelationshipEvidenceDrawer`, `integrations/IntegrationsPage`, `settings/SettingsPage`.

---

## PHASE 1 — STYLE GUIDE (`docs/STYLE-GUIDE.md`)

Write the guide with these exact decisions.

### 1. Principles (the UX laws we design by)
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

### 2. Anti-slop rules ("no sloppy boxes")
- Maximum **one** level of bordered container. Never a card inside a card.
- Never combine border **and** filled background **and** shadow on the same element. Pick one: hairline border on the page background, *or* a subtle surface fill — not both.
- No coloured-background alert boxes (`bg-red-950`, `bg-amber-950`). Status is a **small dot or icon + text** in the status colour; errors are an inline row with an icon, message and a retry action.
- No gradients, glows, glassmorphism, neon, emoji or decorative illustrations.
- No ALL-CAPS headings except tiny eyebrow labels (11–12 px, letter-spacing 0.06em).
- No more than 2 font weights on one screen (400 and 600; 500 allowed for nav/labels).
- No placeholder-only labels; every field has a visible label.
- Consistent radius, spacing and icon size everywhere (see tokens). If you're about to add a one-off value, use a token instead.

### 3. Colour tokens (CSS variables, both themes)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FAFAF9` | `#0B0B0C` | page background |
| `--surface` | `#FFFFFF` | `#131315` | inputs, drawers, popovers |
| `--surface-2` | `#F4F4F2` | `#1A1A1D` | hover rows, selected segments |
| `--border` | `#E7E5E2` | `#26262A` | hairline dividers, input borders |
| `--border-strong` | `#D4D2CE` | `#3A3A40` | focus-adjacent, hovered inputs |
| `--text` | `#18181B` | `#EDEDEF` | primary text |
| `--text-2` | `#52525B` | `#A1A1AA` | secondary text |
| `--text-3` | `#71717A` | `#8A8A93` | captions, meta (still ≥ 4.5:1 on bg) |
| `--accent` | `#4F46E5` | `#8B85FF` | primary action, active nav, focus ring |
| `--accent-fg` | `#FFFFFF` | `#0B0B0C` | text on accent |
| `--accent-soft` | `#EEF0FF` | `#1C1B3A` | selected segment background |
| `--success` | `#15803D` | `#4ADE80` | observed, ok |
| `--warning` | `#B45309` | `#FBBF24` | estimated, partial, budget near limit |
| `--danger` | `#B91C1C` | `#F87171` | errors, conflicting |
| `--info` | `#0E7490` | `#67E8F9` | official, corroborated |

All text/background pairs must meet WCAG AA (4.5:1 body, 3:1 large text and UI). Verify and adjust the hex values if any pair fails.

**Evidence labels** (one consistent mapping everywhere — report, drawers, graph legend): Observed → success · Official → info · Corroborated → info · Inferred → text-2 · Estimated → warning · Forecast → warning · Unverified → text-3 · Conflicting → danger. Render as a dot + label text, never a filled pill.

### 4. Typography
- Sans: **Inter Variable** (`@fontsource-variable/inter`); mono: **JetBrains Mono Variable** (`@fontsource-variable/jetbrains-mono`) only for credits, IDs, URLs, code.
- Scale (px / line-height / weight): Display 32/40/600 · H1 24/32/600 · H2 18/28/600 · Body 15/24/400 · Small 13/20/400 · Caption 12/16/500. Use `font-feature-settings: "cv11", "ss01"` and tabular numbers (`tabular-nums`) for any figures.
- Reading width: report prose max 68ch.

### 5. Spacing, radius, elevation, icons
- 4-pt scale: 4, 8, 12, 16, 24, 32, 48, 64. Sections are separated by 48; items in a group by 12–16.
- Radius: 6 (inputs, buttons), 10 (drawers, popovers, the rare card), full (dots, avatars). Nothing else.
- Elevation: none on the page. Only floating layers (drawer, popover, toast, command menu) get one soft shadow: light `0 8px 24px rgb(0 0 0 / 0.08)`, dark `0 8px 24px rgb(0 0 0 / 0.5)` plus a 1 px `--border`.
- Icons: lucide, 16 px in text/buttons, 18 px in nav, stroke 1.75, colour inherits text.

### 6. Motion
- Durations: 120 ms (hover/press), 200 ms (enter/exit), 280 ms (drawers). Easing: `cubic-bezier(0.2, 0, 0, 1)`.
- Animate only `opacity` and `transform`. Drawers slide 16 px + fade; list items fade in with a 30 ms stagger, max 8 items.
- Keep the existing `prefers-reduced-motion` rule.

### 7. Layout
- App shell: 240 px sidebar (collapsible to 64 px icons), content column max 960 px (report/graph pages may go to 1200 px), page padding 32 px desktop / 16 px mobile.
- Sidebar: no boxes. Active item = `--surface-2` background + `--text` + 2 px accent bar on the left. Theme toggle and settings at the bottom.
- Mobile < 768 px: sidebar becomes a top bar with a menu sheet; all tables become stacked rows; no horizontal page scroll at 375 px.

### 8. Light and dark mode
- Tokens defined on `:root` (light) and `[data-theme="dark"]`. Default follows `prefers-color-scheme`; a three-way toggle (Light / Dark / System) in the sidebar footer, saved in `localStorage` (wrap in try/catch). Set `data-theme` on `<html>` before first paint with a tiny inline script in `index.html` to avoid a flash.
- Set `color-scheme: light dark` so native inputs and scrollbars match.
- React Flow and d3 graph colours must read from the same CSS variables.

---

## PHASE 2 — TOKENS IN CODE

1. In `src/index.css`, define all CSS variables for both themes, then map them with Tailwind v4 `@theme inline` so classes like `bg-bg`, `bg-surface`, `text-text-2`, `border-border`, `text-accent`, `rounded-md` (6) / `rounded-lg` (10) work.
2. Add the fonts, base styles (`body` uses `--bg`/`--text`, 15 px Inter), focus style (`:focus-visible` → 2 px `--accent` outline, 2 px offset), selection colour, and `color-scheme`.
3. Add `src/lib/theme.ts` (get/set theme, system listener) and the no-flash script in `index.html`.
4. Add an ESLint-free safety check: a short script `npm run lint:colors` that fails if `src/` contains raw palette classes (`zinc-`, `indigo-`, `amber-`, `red-`, `emerald-`, `sky-`) or hex colours outside `index.css`.

**Checkpoint:** app still works; screenshot light and dark.

---

## PHASE 3 — SHARED COMPONENTS (`src/components/`)

Rebuild `ui.tsx` (split into files under `src/components/ui/` if cleaner) using only tokens:

- **Button** — variants `primary` (accent fill), `secondary` (hairline border, surface), `ghost` (text only, surface-2 on hover), `danger` (danger text, ghost style). Sizes sm 32 / md 40. States: hover, pressed (`scale(0.98)`), focus-visible, disabled, `loading` (spinner replaces icon, width doesn't jump, `aria-busy`).
- **IconButton** — square 36/40, required `aria-label` + tooltip.
- **Field** (label + control + hint + error), **Input**, **Textarea** (auto-grow, 3–10 rows), **Select**.
- **SegmentedControl** — for Quick / Standard / Deep: one bordered track, selected segment uses `--accent-soft` + accent text; shows the credit cost in mono under the label. Keyboard: arrow keys move selection (radiogroup semantics).
- **PageHeader** — eyebrow (optional), H1, one-line description, right-aligned actions.
- **Section** — H2 + optional description + content, separated by 48 px and an optional top hairline. Replaces most current boxes.
- **List / Row** — hairline-separated rows, hover `--surface-2`, whole row clickable when it navigates, chevron on the right.
- **DataTable** — no outer box, header in caption style, hairline row dividers, right-aligned numbers in `tabular-nums`, sticky header, stacked rows on mobile.
- **StatusDot** + **EvidenceLabel** (dot + text from the mapping above), replacing `StateBadge` pills.
- **InlineAlert** — icon + message + optional action, coloured text only, no filled box. Replaces `ErrorBanner`. Show the error code in mono, muted, after a friendly sentence (e.g. "Couldn't start the research. Check the server is running. `INTERNAL_ERROR`").
- **EmptyState** — small 20 px icon, one sentence of what's missing, one action. No illustrations.
- **Skeleton** — shaped like the content it replaces, `--surface-2` with a subtle shimmer (disabled on reduced motion).
- **Drawer** — right side, 480 px, `--surface`, one soft shadow, close on Esc, focus trapped and restored.
- **Toast** — bottom-right, auto-dismiss 4 s, pause on hover.
- **Kbd**, **Tooltip**, **ThemeToggle**, **ProgressSteps** (6-step research timeline: done = check in success, current = accent dot with pulse, upcoming = text-3).

**Checkpoint:** add a hidden `/dev/ui` route that shows every component in both themes; screenshot it.

---

## PHASE 4 — PAGES

Apply the same pattern everywhere: **PageHeader → Sections separated by whitespace → rows/tables, not cards.**

- **AppShell** — new sidebar per section 7: wordmark "VendorGraph" in 15 px semibold (not all-caps), nav items Ask, Research history, Company & Vendor, Integrations, Settings; ThemeToggle + collapse button at the bottom. Mobile top bar.
- **Ask** (the front door, apply Hick's law hardest):
  - PageHeader "Ask a research question" + one-line description.
  - One open composer: large auto-growing Textarea (no box around the whole form), below it a single row: SegmentedControl (Quick 60 / Standard 200 / Deep 500 credits) · Location input with pin icon · right-aligned primary **Run research** button (⌘/Ctrl + Enter shortcut shown as Kbd).
  - A muted line under it: "Up to 60 credits · 1 round" updating with the mode.
  - Example questions as a simple hairline list of rows (title + one-line question + arrow), not a grid of boxes. Clicking fills the composer and focuses it.
  - Errors as InlineAlert directly above the Run button, not a big red box at the top.
- **Research (progress + report)** — while running: ProgressSteps timeline + a live, calm activity list (API name in mono, status dot, credits used, time), budget meter as a thin bar (accent → warning at 80%). When done: report in reading layout (68ch), H2 sections, claims as paragraphs with an EvidenceLabel and a small source link; tables via DataTable; a sticky right rail (desktop) with "Credits used", "Sources", "Skipped due to budget". Clicking a claim opens **EvidenceDrawer**.
- **EvidenceDrawer / RelationshipEvidenceDrawer** — Drawer component: claim at top, EvidenceLabel, then source rows (API, time, link), raw excerpt in a mono block with `--surface-2` background, no nested borders.
- **History** — DataTable: question, mode, credits, status dot, date; row click opens the report; filter input above; EmptyState when none.
- **Company & Vendor / Graph** — PageHeader + domain input + primary button on one row. Graph canvas edge-to-edge in the content area with no box; nodes are small circles/labels using tokens (provider = accent, observed/reported/inferred rings use evidence colours); a floating legend and zoom controls as small IconButtons on `--surface` with the floating shadow. Side details open in the Drawer.
- **Integrations** — list of APIs as rows: name, category (text-3), maturity as text ("Live verified"), StatusDot for health, credits in mono, right-aligned "Test" ghost button. Group rows by category with Section headings instead of boxes.
- **Settings** — Sections with Field rows (label left, control right on desktop, stacked on mobile); Theme picker here too.

Every page needs: loading skeleton, empty state, error InlineAlert, and must look correct at 375 px and 1440 px in both themes.

---

## PHASE 5 — QUALITY CHECK

1. `npm run typecheck`, `npm test`, `npm run lint`, `npm run lint:colors` all pass.
2. Check contrast of every token pair in both themes (write a tiny script that computes the ratios from the CSS variables) and fix failures.
3. Keyboard-only pass: Tab through Ask → run → report → drawer → close; focus is always visible and returns where it was.
4. Screenshot every page in light and dark at 1440 and 375 px and put them in `docs/screenshots/`. Compare against the anti-slop rules and fix anything that breaks them (count the bordered boxes per page — the Ask page should have at most 2: the textarea and the location input).
5. Update `docs/STYLE-GUIDE.md` with any token values you had to adjust.

Constraints recap: visual/UX only; no behaviour or API changes; no new UI framework (only the two font packages); keep React Query, React Flow, motion and lucide; never print or log key values; commit after each phase with a clear message.
