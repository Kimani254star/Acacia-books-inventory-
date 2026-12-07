# Sidebar text fix

- acacia-appearance.js: the sidebar text colour (the one you pick, or the automatic dark/light one chosen from the sidebar colour) now overrides the cream default text in style.css. Before, a light sidebar colour kept the pale cream text, so the menu was hard to read. sw.js cache version v5.

# Acacia Inventory changes (inventory submodules now match Books)

- Sidebar now follows the Books Inventory Hub, in the same order and with the same names: Stock, Transits (was Movement), Assessment (new), Price List, Amendments, Bundle Items, Bulk Adjustments, Packages, Shipments.
- Assessment shows the same adjustment records as Amendments (as in Books). It does not keep a second copy, so nothing can get out of step.
- Transits, Amendments, Bundle Items, Shipments and Packages tables use the Books column headers instead of a raw field dump (for example Transit No., Date, Item, SKU, From, To, Quantity, Dispatched By, Received By, Status).
- Price List is built like Books: every stock item with Rank, Item, Selling Price, Buying Price, Margin %, Markup % and Effective Date, and a saved price-list entry overrides the stock price. Prices are still changed with the form on the page.
- Files changed: script.js, sw.js (cache version v4), CHANGES.md. Stock, Dashboard and Appearance are untouched.
- Not tested against a live Supabase company: open each tab with real data before deploying.

# Acacia Inventory changes (7 Dec 2026)

- Home page: removed the embedded landing page from acacia-books.vercel.app (404 DEPLOYMENT_NOT_FOUND). The app's own home page with Log in / Create account shows instead.
- New Dashboard (first item in the sidebar and the page you land on after login), same format as the CRM dashboard: greeting, 7D / 30D / 90D / 12M / Custom range, Export and Add item buttons, lime Stock value card, Items in stock, Low stock and Stock movements cards, Stock activity chart (this period vs previous), dark Stock by warehouse panel with healthy-stock %, Low stock alerts, Recent activity, Top items by value, Operations overview and Quick actions.
- Files changed: index.html, script.js (dashboard added inside the existing file, no new JS), sw.js (cache version).
- Stock, Movement, Price List, Amendments, Bundle Items, Bulk Adjustments, Packages, Shipments and Appearance pages are untouched.
