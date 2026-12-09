# fluidnet brand

Version 0.3. The editor UI (`ui/src/styles.css`) implements it.

## Logo

| File | Use |
| --- | --- |
| `logo/fluidnet-mark.svg`, `-dark` | Primary mark: two nozzle-wall blades and an orange jet through the throat |
| `logo/fluidnet-mark-outline.svg`, `-dark` | Thin uses: watermarks, plot corners |
| `logo/fluidnet-lockup.svg`, `-dark` | Mark + FLUIDNET wordmark (live text: outline before print) |
| `logo/favicon.svg` | App icon / favicon |

Keep the jet orange (#FF5A1F). The thermal-spectrum jet is reserved for splash and marketing.

## Type

- Wordmark and display lines: **Archivo**, width 125 (Expanded), weight 800, uppercase.
- Everything in the UI, including section labels: **Geist** 400/500/600. Labels are 11 px, 500, uppercase, 0.04em tracking.
- Numbers, units and code only: **Geist Mono**.

All three are SIL OFL fonts from Google Fonts.

## Colour

One flat graphite ground, soft text and no pure white. Colour is reserved for fluids and data.

| Token | Hex | Use |
| --- | --- | --- |
| ground | #191919 | app, sidebar, inspector |
| card | #1F1F1F | cards, modals (border #333333) |
| field | #252525 | inputs |
| active | #2A2A2A | selected nav item, active tab |
| divider | #262626 | panel dividers |
| text | #D4D4D4 | primary text |
| secondary | #8C8C8C | descriptions, nav |
| brand | #FF5A1F | logo jet |

The primary action (Run) is the only place for the **thermal spectrum** ring:
`#2BB8F0 → #BFE9FF → #FFE3A3 → #FFC21F → #FF5A1F → #E0245E → #8B5CF6`, rotating, with a soft halo, and greyed out when disabled. Use at most one per screen.

`theme.css` is a standalone version of these tokens and classes for other surfaces, such as docs or a landing page.
