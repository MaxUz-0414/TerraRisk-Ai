# Frontend Design

| | |
|---|---|
| **Owner** | Anvarjon Gulomov (Frontend). Accountable: Abduraimboy Murodullaev. Consulted: Barsha (pricing, checkout, profile, login pages), Ramuna (chat widget, results content), Farhad (admin dashboard data) |
| **Version / date** | 1.0, 19 November 2026 |
| **Code** | `4-Implementation/templates/`, `4-Implementation/static/`, `core/team.py`, `core/context_processors.py`, `core/templatetags/risk_tags.py`, `package.json`, `tailwind.config.js` |

## 1. What the user sees

| Page | Template | Notes |
|---|---|---|
| Landing (visitors) | `landing.html`, `components/home.html` | hero, three persona cards (each opens sign-up with that persona selected), how it works, the team section (from `core/team.py`) |
| Home (signed-in users) | `components/home.html` + `static/css/home.css` | stats, recent analyses with place names, "needs attention", tips for the user's persona, searches left, shortcuts |
| Map platform | `platform.html` + `static/js/map.js`, `static/css/platform.css` | search a place, draw a polygon, rectangle or pin, 3 to 5 km buffer ring, place names on the map, *Run AI Diagnosis* |
| Results | `dashboard.html` + `static/js/dashboard.js`, `static/css/results.css` | a different page per persona: verdict, four satellite pictures (true colour, vegetation, heat, water), "why this score", checklist, advice; investors also get flags and what-if scenarios |
| Saved parcels | `saved.html` | list, open, delete, PDF download |
| Pricing and checkout | `pricing.html`, `checkout.html` | plans served by the billing service (Barsha) |
| Account | `registration/login.html`, `signup.html`, `profile.html` | email is the username (Barsha) |
| Support, Terms, Privacy | `support.html`, `terms.html`, `privacy.html` | FAQ from the chatbot service |
| Errors | `404.html`, `500.html` | |
| Admin dashboard | `admin/terra_index.html`, `admin/base_site.html` + `static/js/admin-dashboard.js`, `static/css/admin-dashboard.css`, `admin-brand.css` | numbers come from `core/dashboard.py` (Farhad) |
| Chat assistant (every page) | `components/chat_widget.html` + `static/js/chat.js` | messages kept in `sessionStorage` so the conversation survives page changes |

Shared parts: `base.html` (layout, fonts, navbar, messages, footer, chat widget), `components/` (navbar, footer, form field,
risk pill, messages).

## 2. Technology and why

| Choice | Reason |
|---|---|
| Django templates, server-rendered pages | one place owns the interface (the website); no separate front-end build is required to run the project |
| Tailwind CSS, **pre-built** into `static/css/tailwind.css` | fast on the map page; rebuild with `npm install` then `npm run build:css` only after adding new Tailwind classes. `TAILWIND_CDN=True` in `.env` switches to the CDN while developing |
| Plain CSS for the parts that must work without Tailwind (`app.css`, `home.css`, `results.css`, `platform.css`) | navbar, footer, chat, toasts, the map page and the results page do not depend on the compiled file |
| Leaflet 1.9.4 + Leaflet-Geoman (drawing) | the map and drawing tools; maps load from unpkg |
| Esri World Imagery with Esri place-name and road label layers (default, free, no key); Google Map Tiles when `GOOGLE_MAPS_API_KEY` is set | place names on the map; Google's terms require attribution and forbid caching tiles |
| Chart.js 4.4.4 on the results page; plain JavaScript + SVG on the admin dashboard | no chart library is needed for the admin page |

## 3. Design rules in the code

- **Map performance:** the buffer ring is a 90-point polygon, not a circle (Leaflet cannot clip circles); satellite tiles stop at zoom 17 and are stretched beyond (`maxNativeZoom`); no CSS filters or shadows on map layers.
- **Results per persona:** the page is built from the stored `parcel.features` and persona view at display time, so older saved parcels keep opening.
- **Honesty in the UI:** the results page and the PDF say "Demo" whenever demo data was used; scores are described as screening indices.
- **Colour use:** status is always shown with a word or icon, not by colour alone; the admin dashboard follows a colour-blind-safe palette (comment at the top of `admin-dashboard.css`).
- **Accessibility basics:** labelled buttons (`aria-label`), `aria-live` chat log, dialog role on the chat panel.
- **Static files** are served by nginx with a 7-day expiry; versioned query strings (`?v=3`) are used when a script or style changes.

## 4. Interfaces with the rest of the system

| Page action | Endpoint | Owner of the endpoint |
|---|---|---|
| search / reverse geocode | `GET /api/places/search/`, `/api/places/reverse/`, `/api/map/config/` | Abduraimboy |
| run an analysis | `POST /api/analyze/` | Abduraimboy (billing step: Barsha) |
| satellite picture | `GET /parcels/<id>/satellite/<layer>/` | Abduraimboy (picture: Sayem) |
| chat | `POST /chat/` | Abduraimboy (bot: Ramuna) |
| live service panel | `GET /admin/dashboard/live/` | Farhad |

## 5. Known gaps (see the RTM)

The maps were never drawn by real Leaflet in a browser in the build environment (GAP-04); team photos are not added yet
(`static/img/team/` has only a README, the page shows initials); a favicon is missing.
