# Design

IRONHOUSE should feel like walking onto a matte iron gym floor: dark, flat,
condensed and data-first. Sharp 6 px geometry, hairline structure, one electric
lime action colour and a small cyber-yellow accent for status. No glass, no
gradients, no decoration that does not carry information.

## Palette

| Token | Value | Use |
| --- | --- | --- |
| Obsidian Black `--bg` | `#090B0A` | Page background |
| Carbon Slate `--panel` | `#121614` | Cards, panels, sheets |
| Slate 2 `--panel-2` | `#171C19` | Nested rows, hovered surfaces |
| Hairline `--line` | `#1E2622` | Default borders and dividers |
| Hairline strong `--line-strong` | `#2A3630` | Emphasis borders, rules |
| Chalk `--text` | `#F1F4F1` | Primary text |
| Steel `--muted` | `#93A09A` | Secondary text, eyebrows, notes |
| Electric Lime `--accent` | `#82D616` | Primary actions, active nav, focus |
| Lime hover `--accent-hover` | `#8FE42A` | Hover/pressed actions |
| Lime ink `--accent-ink` | `#0A0C0B` | Text on lime |
| Cyber Yellow `--gold` | `#FACC15` | First place, small status |
| Iron Red `--hot` | `#E5484D` | Errors, destructive, anatomy primary |
| Anatomy blue `--bm-secondary` | `#4C7DFF` | Secondary muscles |
| Anatomy lime `--bm-stabilizer` | `#82D616` | Stabiliser muscles |

Usage rules:

- Lime is reserved for actions and active state. It is never body text.
- Yellow marks achievement or rank one, not general emphasis.
- Red is for destructive actions and validation errors only.
- Keep the page on `--bg`; use panels instead of raising brightness on the
  whole screen.

## Typography

| Role | Font | Treatment |
| --- | --- | --- |
| Display | `Barlow Condensed`, `Oswald`, `Arial Narrow` fallback | Uppercase, weight 700, `letter-spacing: -0.02em`, line-height 1 |
| Body / UI | `Inter`, system UI | 15 px, line-height 1.6 |
| Eyebrow / label | Display | 11.5 px, 600, `letter-spacing: 0.14em`, uppercase, with a 16 px hairline before it |
| Small | Body | 12.5 px |
| Numbers | Body, tabular where data is dense | Right-aligned in stat rows |

Hierarchy: one display headline per view, a short muted lede (max 56 ch), then
dense data. Do not use more than three type sizes in one card. Numbers are the
content; labels stay small and muted.

## Layout and surfaces

- Content width: `min(1240px, 100% - 40px)`, centred.
- Radius: 6 px everywhere, including inputs, buttons, images and tags. No pills
  except the small rank/number badge.
- Borders: 1 px hairlines. Structure comes from borders and spacing, not from
  shadows or elevation.
- Flat surfaces only; no glassmorphism, gradients or blurred backgrounds.
- Spacing scale in practice: 6, 10, 14, 18, 22, 34 px. Sections are separated
  by 22 px and a hairline where the content changes meaning.
- Cards sit on `--panel` with a hairline border and no shadow.

## Layout frames

- **Desktop / tablet**: sticky top nav with the wordmark (dumbbell icon +
  `GYM.name`), section links, account action; content in a centred column;
  footer with contact details and a link to the movement library.
- **Phone (< 760 px)**: the top links collapse into a fixed bottom tab bar with
  five items (Floor, Movements, Roster, Nutrition, My log), 19 px icons,
  safe-area padding for notches and gesture bars, and 46 px minimum thumb
  targets. The header keeps the wordmark and session action.
- No desktop sidebars; the floor is a vertical feed of focused panels.

## Components

- **Panels**: hairline border, 6 px radius, consistent 18–22 px padding, an
  eyebrow label and a display heading.
- **Stat row**: large display number + small muted label; right-aligned figures
  for leaderboards and macros.
- **Buttons**: primary = lime fill with ink text; secondary/ghost = transparent
  with a hairline border; small variants for table actions. Every interactive
  element has a visible `:focus-visible` lime outline.
- **Tables / leaderboard**: hairline row dividers, rank + nickname + points,
  right-aligned numbers, no zebra striping. Rank 1 may use the cyber-yellow
  badge.
- **Search field**: full-width input with a hairline border, lime focus ring,
  and a clear action. Below it, the result count and any notice.
- **Similar-match notice**: a quiet line ("Showing similar matches for '…'")
  plus one-click lime-outlined chips. Chips fill the query, never submit a
  hidden action.
- **Diet day**: meal sections (breakfast, lunch, pre/post-workout, dinner) with
  per-meal kcal/protein, a totals panel against targets, a protein bar showing
  progress toward the 90 % bonus threshold, and a one-line bonus state.
- **Exercise detail**: name, category/equipment/muscle tags, start/finish
  images, numbered instructions, the anatomy map (primary red, secondary blue,
  stabiliser lime), best set and a log-set form.
- **Login**: two-column brand panel + sign-in card on desktop; single-column,
  safe-area-padded card on phones. Google first, email/password as fallback.
- **Empty / fallback states**: never a blank screen. Show the closest items
  with a notice and chips; if nothing exists at all, show the popular list with
  a clear "most popular" label.

## Motion

- Fast and restrained: 120–160 ms ease-out for hover/press, no entrance
  animations on data tables.
- Respect `prefers-reduced-motion`: remove transitions and smooth scrolling.
- No parallax, no looping animation; the only movement is state feedback.

## Accessibility

- Text contrast: Chalk on Obsidian and Steel on Obsidian both pass for body
  text; muted text never drops below 4.5:1 on panels.
- Lime is not used for small body text; its ink pair is always `--accent-ink`.
- Targets: 46 px on phones, 40 px icon-only buttons, 36 px desktop table
  actions.
- Every icon-only control has an accessible name; images have alt text; forms
  have labels, not placeholder-only fields.
- Focus is always visible; errors are text, not colour alone.
- Tables keep their header association and scroll horizontally on phones.

## Voice and copy

- Short, direct, gym-floor language: "Check in", "Log a set", "Best set",
  "Inside now", "Protein target".
- Indian context where it matters: kg, katori, paneer, dal, roti, IST days.
- No exclamation marks, no motivational filler, no emoji in the product UI.
- Empty states explain the next action in one sentence.

## Do and don't

Do use hairlines, tight display caps, tabular numbers and one lime action.
Don't add gradients, glass, coloured body text, rounded pills, drop shadows or
illustrations that do not explain a movement.
