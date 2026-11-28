# Nirghos Hotel Management ERP — Master Plan

Tagline: **Manage Your Hotel. Simplify Everything.**

## 1. Decisions (and changes from your original plan)

| Topic | Your plan | What I will do | Why |
|---|---|---|---|
| Backend host | PythonAnywhere | Django 4.2 LTS + DRF, WSGI | Same as your other Nirghos ERPs |
| Database | PostgreSQL | **SQLite locally, MySQL on PythonAnywhere** (env switch). Models avoid Postgres-only features | PythonAnywhere has MySQL (Postgres is paid-only) |
| Redis / Celery / Channels | yes | **Not in v1.** Live updates via polling (TanStack Query refetch); scheduled jobs via management commands + PythonAnywhere scheduled tasks | PythonAnywhere cannot run Redis/websocket workers |
| Multi-tenant | yes | Shared DB, `tenant` FK on every business row, enforced in a base QuerySet/ViewSet | Simple, safe, cheap |
| Double-booking | transactional | `transaction.atomic` + `select_for_update` on room + date-overlap check | Works on MySQL & SQLite |
| Frontend | Next.js + shadcn | Next.js (App Router) + TS + Tailwind + TanStack Query/Table + RHF + Zod + Recharts + lucide + framer-motion | Same stack as your Restaurant ERP |
| Design | Navy/Emerald | Brand colors + layout from your screenshot (soft cards, big room numbers, status dots, dashed "Ready" slots, pill filters) | You liked that screenshot |
| API style | `/api/v1/...` | same, camelCase off (snake_case JSON) | Simple |

## 2. Architecture

```
Browser (Next.js, Vercel/any host) --HTTPS/JWT--> Django REST API (PythonAnywhere) --> MySQL
```
Modular monolith. Each Django app = one module. Every request: JWT -> user -> `tenant` -> all queries filtered by tenant; permissions via role -> permission codes (`rooms.view`, `reservations.create`...).

## 3. Backend apps (BE/apps/)

| App | Contents |
|---|---|
| core | Base models (Tenant-scoped, timestamps, soft delete), pagination, permissions, audit log, error format |
| tenants | Tenant, Subscription plan, module activation (Super Admin) |
| accounts | User, Role, Permission, login history, JWT auth, profile |
| properties | Property/branch, tax config, policies, check-in/out times |
| rooms | RoomType, Room, Amenity, Floor, status, maintenance flag, rate plans/seasonal pricing |
| guests | Guest, documents, preferences, VIP, notes, loyalty |
| reservations | Reservation, ReservationRoom, availability search, conflict-safe booking, cancel/modify/no-show, audit history |
| frontdesk | Check-in, check-out, room change, folio, folio transactions, payments, deposits |
| housekeeping | Tasks, board states, assignments, inspection, lost & found |
| billing | Invoice, items, tax (CGST/SGST/IGST), credit note, receipts, PDF |
| restaurant | Tables, menu, orders, KOT, room-charge posting |
| inventory / purchase | Items, stock moves, suppliers, PO, GRN |
| accounting | Chart of accounts, double-entry journal, reports |
| hr | Employees, attendance, shifts, leave, payroll |
| maintenance | Work orders, equipment |
| marketing | Corporate clients, agents, promos, coupons |
| notifications | In-app, email; SMS/WhatsApp adapters (need provider credentials) |
| reports | Occupancy, ADR, RevPAR, revenue, GST, exports (Excel/PDF) |
| channels / booking_engine | OTA adapters (need Booking.com/Agoda approval), public booking API |
| superadmin | Platform admin endpoints |

## 4. Frontend (FE/src/)

```
app/(auth)/login
app/(app)/dashboard | front-desk | reservations(+calendar,new,[id]) | rooms | guests(+[id]) |
          housekeeping | restaurant | inventory | purchase | finance | invoices | employees |
          maintenance | marketing | reports | users | settings
app/(superadmin)/admin/...
components/ui (Button, Card, Badge, Input, Select, Dialog, Drawer, Table, Skeleton, Empty)
components/layout (AppSidebar, AppHeader, PageHeader, Breadcrumbs, PropertySwitcher)
components/shared (StatCard, ChartCard, DataTable, StatusBadge, RoomCard, BookingCard, ...)
lib/ (api client w/ refresh, auth store, permissions, formatters)
```

## 5. Design system
Navy `#142B4A` (nav/brand), Emerald `#15966A` (primary actions), Mint `#DDF3E8`, Gold `#D9A441`, bg `#F5F7F8`, border `#E7ECEF`, text `#172B45` / `#718096`.
Fonts: Plus Jakarta Sans (headings), Inter (UI), Noto Sans Gujarati. Rounded-2xl cards, tabular numbers, status = dot + label (never color alone).
Signature screens: **Room Command Center**, **Reservation Timeline**, **Smart Front Desk**, **Business Dashboard**.

## 6. Additions I recommend (not in your plan)
1. Night audit / day close (rolls date, posts room charges, locks the day).
2. Rate plans (EP/CP/MAP/AP, seasonal and weekday pricing).
3. Folio routing & split (company vs guest pays).
4. Guest ID capture + C-Form (foreigner reporting) & police register export for India.
5. Housekeeping mobile view with one-tap status.
6. Idempotent payments & immutable audit log.
7. Daily owner WhatsApp/email summary.
8. Backup/export per tenant.
9. Demo data seed command + demo tenant.

## 7. Roadmap
| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation: tenancy, auth/RBAC, properties, design system, layout, login, dashboard | **this build** |
| 2 | Rooms, guests, reservations + timeline, front desk, folio, housekeeping board | **this build (core)** |
| 3 | Restaurant/POS, maintenance | next |
| 4 | Inventory, purchase, accounting, GST invoices | next |
| 5 | HR, payroll, CRM/loyalty, marketing | next |
| 6 | Booking engine, payment gateway, SMS/WhatsApp, OTA | needs credentials/approvals |
| 7 | Reports & exports | next |
| 8 | Super Admin & subscriptions | next |
| 9 | Tests, deployment, backups | continuous |

## 8. Deployment
- BE → PythonAnywhere (`nirghos.pythonanywhere.com` style web app, virtualenv, MySQL, WSGI file, static mapping).
- FE → Vercel/Netlify (or PythonAnywhere can't run Node) with `NEXT_PUBLIC_API_URL`.
- Code → GitHub `nirghos/Nirghos-Hotel-Management-ERP` (BE/ FE/ documentation).
- Secrets only in `.env` (git-ignored). **Do not keep passwords in repo/chat.**
