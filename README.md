# Nirghos Hotel Management ERP
*Manage Your Hotel. Simplify Everything.*

| Folder | What |
|---|---|
| `BE/` | Django 4.2 + DRF API (JWT, multi-tenant, RBAC). Made for PythonAnywhere. |
| `FE/` | Next.js 16 + TypeScript + Tailwind + TanStack Query |
| `PLAN.md` | Full plan, decisions and roadmap |
| `documentation/` | Deployment notes |

Run locally:
```
cd BE && pip install -r requirements.txt && python manage.py migrate && python manage.py seed && python manage.py runserver
cd FE && npm install && npm run dev      # http://localhost:3000  (admin / Admin@12345)
```
Tests: `cd BE && python manage.py test`
Built so far (Phase 1-2): tenancy + RBAC, rooms, guests, reservations with conflict-safe booking, timeline, front desk, folio/payments, housekeeping board, dashboard.
