from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import Role, User
from apps.properties.models import Property, TaxRule
from apps.rooms.models import Room, RoomType
from apps.tenants.models import Tenant


def make_tenant(slug):
    t = Tenant.objects.create(name=slug, slug=slug)
    role = Role.objects.create(tenant=t, name="Owner", permissions=["*"])
    u = User.objects.create_user(f"u-{slug}", password="Pass@12345", tenant=t, role=role)
    p = Property.objects.create(tenant=t, name=slug, code=slug[:3].upper())
    TaxRule.objects.create(tenant=t, property=p, min_rate=0, max_rate=None, percent=12)
    rt = RoomType.objects.create(tenant=t, property=p, name="Std", base_rate=1000)
    rooms = [Room.objects.create(tenant=t, property=p, room_type=rt, number=str(n)) for n in (101, 102)]
    return t, u, p, rooms


class BookingFlowTests(APITestCase):
    def setUp(self):
        self.t, self.u, self.p, self.rooms = make_tenant("alpha")
        self.client.force_authenticate(self.u)
        self.today = timezone.localdate()

    def book(self, room, d0=1, d1=3, **extra):
        return self.client.post("/api/v1/reservations/", {
            "property": self.p.id, "new_guest": {"name": "Test Guest"},
            "check_in_date": self.today + timedelta(days=d0), "check_out_date": self.today + timedelta(days=d1),
            "rooms": [{"room": room.id}], **extra}, format="json")

    def test_totals_and_tax(self):
        r = self.book(self.rooms[0])
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(str(r.data["room_total"]), "2000.00")
        self.assertEqual(str(r.data["tax_total"]), "240.00")
        self.assertEqual(str(r.data["total"]), "2240.00")

    def test_double_booking_blocked_but_back_to_back_allowed(self):
        self.assertEqual(self.book(self.rooms[0], 1, 3).status_code, 201)
        self.assertEqual(self.book(self.rooms[0], 2, 4).status_code, 400)
        self.assertEqual(self.book(self.rooms[0], 3, 5).status_code, 201)

    def test_checkout_requires_payment(self):
        r = self.book(self.rooms[0], 0, 2).data
        base = f"/api/v1/reservations/{r['id']}/"
        self.assertEqual(self.client.post(base + "check-in/").status_code, 200)
        self.assertEqual(self.client.post(base + "check-out/").status_code, 400)
        self.assertEqual(self.client.post(base + "add-payment/", {"amount": "2240", "method": "cash"}).status_code, 201)
        self.assertEqual(self.client.post(base + "check-out/").status_code, 200)
        self.rooms[0].refresh_from_db()
        self.assertEqual(self.rooms[0].status, "dirty")

    def test_tenant_isolation(self):
        _, other_user, _, other_rooms = make_tenant("beta")
        r = self.book(self.rooms[0]).data
        self.client.force_authenticate(other_user)
        self.assertEqual(self.client.get(f"/api/v1/reservations/{r['id']}/").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/rooms/").data["count"], 2)
        # cannot book another tenant's room
        resp = self.client.post("/api/v1/reservations/", {
            "property": self.p.id, "new_guest": {"name": "x"}, "check_in_date": self.today + timedelta(days=1),
            "check_out_date": self.today + timedelta(days=2), "rooms": [{"room": self.rooms[1].id}]}, format="json")
        self.assertEqual(resp.status_code, 404)

    def test_permissions(self):
        role = Role.objects.create(tenant=self.t, name="HK", permissions=["housekeeping.*"])
        hk = User.objects.create_user("hk", password="Pass@12345", tenant=self.t, role=role)
        self.client.force_authenticate(hk)
        self.assertEqual(self.client.get("/api/v1/reservations/").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/housekeeping/board/").status_code, 200)

    def test_dashboard_and_login(self):
        self.client.force_authenticate(None)
        r = self.client.post("/api/v1/auth/login/", {"username": "u-alpha", "password": "Pass@12345"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("access", r.data)
        self.client.force_authenticate(self.u)
        d = self.client.get("/api/v1/reports/dashboard/")
        self.assertEqual(d.status_code, 200)
        self.assertEqual(d.data["rooms"]["total"], 2)
