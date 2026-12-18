# Acacia Inventory changes (7 Dec 2026)

- Home page: removed the embedded landing page from acacia-books.vercel.app (404 DEPLOYMENT_NOT_FOUND). The app's own home page with Log in / Create account shows instead.
- New Dashboard (first item in the sidebar and the page you land on after login), same format as the CRM dashboard: greeting, 7D / 30D / 90D / 12M / Custom range, Export and Add item buttons, lime Stock value card, Items in stock, Low stock and Stock movements cards, Stock activity chart (this period vs previous), dark Stock by warehouse panel with healthy-stock %, Low stock alerts, Recent activity, Top items by value, Operations overview and Quick actions.
- Files changed: index.html, script.js (dashboard added inside the existing file, no new JS), sw.js (cache version).
- Stock, Movement, Price List, Amendments, Bundle Items, Bulk Adjustments, Packages, Shipments and Appearance pages are untouched.

## Dashboard period filter
- The period pills on the dashboard are now a dropdown: This financial year, Last financial year, Year to date, This month, Last month, This quarter, Last quarter, Last 30 days, Last 90 days, Last 12 months, This week, Today, All time, Custom range. From/To dates beside it show the selected range; editing them switches to Custom range.
- Financial year starts in October (set window.ACX_FISCAL_START_MONTH to 1-12 to change it); quarters follow the financial year. The default view is unchanged.
- File changed: script.js.

## Sections now match the Books Inventory submodule (11 Dec 2026)
- Order is now Stock, Transits, Assessment, Price List, Amendments, Bundle Items, Bulk Adjustments, Packages, Shipments (same as Books).
- "Movement" is now "Transits" (same data key, `movements`).
- New Assessment section reads the same `stockTakes` records the Books Assessment tab saves, so stock takes made in Books show here.
- Files changed: script.js (module list), sw.js (cache version v6). Not tested against live Supabase.

## Sidebar text colour
- Left sidebar items (Dashboard, Stock, Transits... and the SETTINGS label) were stuck on pale cream from style.css, unreadable on a light sidebar colour. Appearance now out-ranks that rule, so the text follows the Sidebar text colour, or auto-contrasts (dark on light, light on dark) when only the sidebar colour is set.
- File changed: acacia-appearance.js (+ sw.js cache v7).

## Appearance font list (18 Dec 2026)
- Settings > Appearance > Font now shows your chosen fonts grouped by first letter (A, B, C ... Y), each name previewed in its own typeface. Web fonts (Inter, Lato, Merriweather, Montserrat, Noto Sans/Serif, Nunito, Open Sans, Playfair Display, Poppins, Quicksand, Roboto, Roboto Mono) load automatically; the rest use the font installed on the device with a safe fallback.
- Files changed: acacia-appearance.js (+ sw.js cache v8).

## One script file (18 Dec 2026)
- acacia-theme (with session), appearance, actions, whatsnew, support, sidebar, signout and help are merged into one file: acacia-all.js, loaded once in <head> of index.html. The old separate files were removed and sw.js now caches acacia-all.js (cache v9).
- Appearance settings (sidebar selectors) are set inside acacia-all.js, and the What's new and Support chat code is bundled instead of being loaded on demand.
- acacia-bridge.js is not loaded by this app, so it was left out of the merge and kept as is.

## Left sidebar text always readable (18 Dec 2026)
- If the sidebar text colour is too close to the sidebar background (dark text on the dark green sidebar), Appearance now switches to light or dark text automatically. Your saved choice is not changed; Reset appearance also restores the default. File: acacia-all.js (+ sw.js cache v10).

## Appearance now overrides the sidebar colour (18 Dec 2026)
- Sidebar colour, sidebar text colour and the right bar were ignored: acacia-all.js loads before style.css, and style.css pins `aside.w-60` to forest green with !important, so it won on order. Appearance rules are now prefixed with `html body` (higher specificity) and the Appearance <style> is kept last in <head>.
- Files: acacia-all.js (+ sw.js cache v11).
