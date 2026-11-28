from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounting.models import Expense
from apps.inventory.models import InventoryItem
from apps.marketing.models import Coupon
from apps.reservations.tests import make_tenant
from apps.restaurant.models import MenuCategory, MenuItem


class ModuleTests(APITestCase):
    def setUp(self):
        self.t, self.u, self.p, self.rooms = make_tenant("gamma")
        self.client.force_authenticate(self.u)
        cat = MenuCategory.objects.create(tenant=self.t, property=self.p, name="Main")
        self.dish = MenuItem.objects.create(tenant=self.t, property=self.p, category=cat, name="Dal", price=100, tax_percent=5)

    def test_pos_order_totals_and_room_posting(self):
        o = self.client.post("/api/v1/restaurant/orders/", {"property": self.p.id, "kind": "room_service",
                             "items": [{"menu_item": self.dish.id, "quantity": 2}]}, format="json")
        self.assertEqual(o.status_code, 201, o.data)
        self.assertEqual(str(o.data["total"]), "210.00")
        today = timezone.localdate()
        r = self.client.post("/api/v1/reservations/", {"property": self.p.id, "new_guest": {"name": "G"}, "check_in_date": today,
                             "check_out_date": today + timedelta(days=1), "rooms": [{"room": self.rooms[0].id}]}, format="json").data
        self.client.post(f"/api/v1/reservations/{r['id']}/check-in/")
        post = self.client.post(f"/api/v1/restaurant/orders/{o.data['id']}/post-to-room/", {"reservation": r["id"]}, format="json")
        self.assertEqual(post.status_code, 200, post.data)
        folio = self.client.get(f"/api/v1/reservations/{r['id']}/folio/").data
        self.assertEqual(str(folio["extra_charges"]), "210.00")
        # closed order cannot be paid again
        self.assertEqual(self.client.post(f"/api/v1/restaurant/orders/{o.data['id']}/pay/", {"method": "cash"}, format="json").status_code, 400)

    def test_stock_cannot_go_negative_and_po_receive(self):
        item = InventoryItem.objects.create(tenant=self.t, property=self.p, name="Rice", unit="kg")
        out = self.client.post("/api/v1/inventory/moves/", {"item": item.id, "kind": "out", "quantity": "5"}, format="json")
        self.assertEqual(out.status_code, 400)
        sup = self.client.post("/api/v1/purchase/suppliers/", {"name": "S"}, format="json").data
        po = self.client.post("/api/v1/purchase/orders/", {"property": self.p.id, "supplier": sup["id"], "order_date": str(timezone.localdate()),
                              "items": [{"item": item.id, "quantity": "10", "unit_cost": "50"}]}, format="json").data
        self.assertEqual(str(po["total"]), "500.00")
        self.assertEqual(self.client.post(f"/api/v1/purchase/orders/{po['id']}/receive/").status_code, 400)  # not approved yet
        self.client.post(f"/api/v1/purchase/orders/{po['id']}/approve/")
        self.assertEqual(self.client.post(f"/api/v1/purchase/orders/{po['id']}/receive/").status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.quantity, Decimal("10"))
        self.assertEqual(self.client.post(f"/api/v1/purchase/orders/{po['id']}/pay/", {"amount": "600"}, format="json").status_code, 400)
        self.assertEqual(self.client.post(f"/api/v1/purchase/orders/{po['id']}/pay/", {"amount": "500"}, format="json").status_code, 200)
        self.assertEqual(Expense.objects.filter(tenant=self.t).count(), 1)

    def test_coupon_invoice_and_reports(self):
        Coupon.objects.create(tenant=self.t, code="TEN", kind="percent", value=10)
        today = timezone.localdate()
        r = self.client.post("/api/v1/reservations/", {"property": self.p.id, "new_guest": {"name": "G"}, "check_in_date": today,
                             "check_out_date": today + timedelta(days=2), "rooms": [{"room": self.rooms[0].id}], "coupon": "ten"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(str(r.data["discount"]), "200.00")
        bad = self.client.post("/api/v1/reservations/", {"property": self.p.id, "new_guest": {"name": "G"}, "check_in_date": today,
                               "check_out_date": today + timedelta(days=2), "rooms": [{"room": self.rooms[1].id}], "coupon": "nope"}, format="json")
        self.assertEqual(bad.status_code, 400)
        self.client.post(f"/api/v1/reservations/{r.data['id']}/check-in/")
        inv = self.client.post("/api/v1/invoices/generate/", {"reservation": r.data["id"]}, format="json")
        self.assertEqual(inv.status_code, 201, inv.data)
        self.assertEqual(Decimal(inv.data["cgst"]) + Decimal(inv.data["sgst"]), Decimal(r.data["tax_total"]))
        again = self.client.post("/api/v1/invoices/generate/", {"reservation": r.data["id"]}, format="json")
        self.assertEqual(again.data["number"], inv.data["number"])
        for name in ["bookings", "occupancy", "revenue", "restaurant", "gst", "expenses", "stock", "payroll"]:
            self.assertEqual(self.client.get(f"/api/v1/reports/run/{name}/").status_code, 200, name)
        self.assertEqual(self.client.get("/api/v1/reports/run/bookings/?export=csv")["Content-Type"].split(";")[0], "text/csv")
        self.assertEqual(self.client.get("/api/v1/finance/summary/").status_code, 200)

    def test_isolation_of_new_modules(self):
        from apps.reservations.tests import make_tenant as mk
        _, other, _, _ = mk("delta")
        self.client.post("/api/v1/purchase/suppliers/", {"name": "Mine"}, format="json")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get("/api/v1/purchase/suppliers/").data["count"], 0)
        self.assertEqual(self.client.get("/api/v1/restaurant/menu/").data["count"], 0)
