# PoolTrace — Brand Guide (v4)

White-theme, near-monochrome identity with one accent. Hand-built geometric vector; no gradients, no text in the mark.

The product name is **PoolTrace** — one word, camel case. In the wordmark never write “Pool Trace”, “POOLTRACE” or “pooltrace”.

## Concept
**An observation lens (open ring) holding Solana's three slanted liquidity layers, with a single violet signal orbiting in the ring's gap.**
Ring = observation. Bars = pool liquidity layers. Dot = the one thing we're watching (survival after launch).

## Colour
| Token | Hex | Use |
|---|---|---|
| background | `#FFFFFF` | Page background |
| surface | `#F6F6F8` | Cards, table headers, inputs |
| border | `#E7E7EB` | Hairlines, dividers |
| ink | `#0A0A0B` | Logo, headings, primary text |
| ink-secondary | `#3F3F46` | Body text |
| muted | `#6B6B76` | Captions, labels (5.3:1 on white) |
| **accent** | `#6C47FF` | The one accent: orbit dot, primary button, links, focus ring, one highlighted chart series |
| accent-soft | `#F1EDFF` | Selected rows, subtle highlight |
| success | `#0A8559` | **Active** pools only (4.7:1) |
| danger | `#DC2F3C` | **Inactive/fading** pools, net LP outflow only |

Dark-surface counterparts (accent `#9B84FF`, success `#34D399`, danger `#F87178`) are in `colors/palette.json`.
Rule of thumb: ~90% white and ink neutrals, ~10% accent. Never use accent and success next to each other for the same meaning.

Tailwind: paste `colors/tokens.css` into your global CSS (works with Tailwind v4 `@theme`), or use `colors/tailwind.config.snippet.js` for v3. Utilities such as `bg-background`, `text-ink`, `text-muted`, `border-border`, `bg-accent`, `text-success`, `bg-danger-soft` then work.

## Typography
**Geist** (SIL OFL, free; `next/font/google` → `Geist`, `Geist_Mono`). Inter is an acceptable fallback.
- Wordmark: Geist SemiBold, −3% tracking, as a single word (“PoolTrace”). No eyebrow or descriptor in the lockup — the mark plus the name is enough.
- UI: Geist Medium 500. Body: Regular 400. Numbers/addresses/tables: Geist Mono with `tabular-nums`.
- The wordmark in all SVGs is **outlined to paths** — no font install needed.

## Logo files (`logo/`)
- `mark.svg` primary (ink + violet dot) · `mark-dark.svg` for dark backgrounds · `mark-mono-black.svg` / `mark-mono-white.svg` for one-colour print, stamps, watermarks.
- `lockup-horizontal*.svg` (default for headers) and `lockup-stacked*.svg` (square-ish spaces); each in light, `-dark`, `-mono-black`, `-mono-white`.
- `logo/png/` — the same 12 variants at 512 / 1024 / 2048 px (width) with **true alpha** (corners are `0,0,0,0`). PNGs include ~6% padding; SVGs are cropped tight.

Prefer SVG in the app (`<Image src="/logo/mark.svg">`).

## Clear space and minimum size
- Clear space = **1/4 of the mark's height** (≈ two orbit-dot widths) on every side; for lockups, use the cap-height of “PoolTrace” ×1.
- Minimum size: mark **16 px** (use `favicon.svg`, the heavier small-size drawing, below 32 px); horizontal lockup **128 px** wide; stacked lockup **96 px** wide.

## App icons (`app-icons/`)
`app-icon-white-*` / `app-icon-ink-*` (1024, 512, 192, 180; rounded tile, transparent corners) · `apple-touch-icon.png` (180, full-bleed, opaque — iOS rounds it itself) · `icon-192/512.png` and `icon-maskable-192/512.png` for the PWA manifest · `favicon.ico` (16/32/48) · `favicon.svg` (auto-switches to white ink in dark browser tabs) · `site.webmanifest` and `HEAD-SNIPPET.html`.

## Social (`social/`)
`og-image.png` 1200×630 — white, horizontal PoolTrace lockup, tagline “Which Solana pools survive after launch?”. SVG source alongside.

## Do
- Keep the mark on white, `#F6F6F8`, or ink; use `mark-dark` on ink.
- Use the violet only once per composition when possible.
- Leave generous whitespace; align to a 4/8 px grid.
- Write the name as **PoolTrace**.

## Don't
- Don't recolour the ring or bars, add gradients, glows or shadows.
- Don't add a second accent colour, or use the violet for success/danger states.
- Don't stretch, rotate, outline or put the mark on busy imagery.
- Don't close the ring gap or move the dot.
- Don't place the light mark on dark backgrounds (use `mark-dark`).
- Don't add a tagline or descriptor into the logo lockup.
- Don't split or all-cap the wordmark.

## Attribution
Data attribution to CoinGecko and Solana references follow their own guidelines; this kit contains no third-party marks. The bars' slant is a generic geometric motif, redrawn from scratch — it is not the Solana logo file. Review Solana Foundation brand guidelines before using the Solana name/marks in anything beyond descriptive text.
