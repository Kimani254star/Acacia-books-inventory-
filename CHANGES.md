# Acacia Inventory changes (7 Dec 2026)

- Home page: removed the embedded landing page from acacia-books.vercel.app (404 DEPLOYMENT_NOT_FOUND). The app's own home page with Log in / Create account shows instead.
- New Dashboard (first item in the sidebar and the page you land on after login), same format as the CRM dashboard: greeting, 7D / 30D / 90D / 12M / Custom range, Export and Add item buttons, lime Stock value card, Items in stock, Low stock and Stock movements cards, Stock activity chart (this period vs previous), dark Stock by warehouse panel with healthy-stock %, Low stock alerts, Recent activity, Top items by value, Operations overview and Quick actions.
- Files changed: index.html, script.js (dashboard added inside the existing file, no new JS), sw.js (cache version).
- Stock, Movement, Price List, Amendments, Bundle Items, Bulk Adjustments, Packages, Shipments and Appearance pages are untouched.
