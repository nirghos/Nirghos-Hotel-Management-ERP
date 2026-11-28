"""Creates a demo hotel: python manage.py seed"""
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import Role, User
from apps.guests.models import Guest
from apps.properties.models import Property, TaxRule
from apps.reservations import services
from apps.rooms.models import Room, RoomType
from apps.tenants.models import Tenant

_ALL = ["dashboard.*", "reservations.*", "rooms.*", "guests.*", "frontdesk.*", "housekeeping.*", "properties.*", "reports.*",
        "restaurant.*", "inventory.*", "purchase.*", "finance.*", "invoices.*", "hr.*", "maintenance.*", "marketing.*"]
ROLES = {
    "Owner": ["*"],
    "Manager": _ALL,
    "Receptionist": ["dashboard.view", "reservations.*", "guests.*", "frontdesk.*", "rooms.view", "housekeeping.view", "properties.view",
                     "invoices.*", "restaurant.view", "restaurant.create", "restaurant.update", "marketing.view"],
    "Housekeeping": ["housekeeping.*", "rooms.view", "properties.view", "maintenance.view", "maintenance.create"],
    "Accountant": ["dashboard.view", "finance.*", "invoices.*", "purchase.view", "purchase.pay", "reports.*", "hr.view", "properties.view", "reservations.view"],
    "Restaurant": ["restaurant.*", "inventory.view", "properties.view"],
}


class Command(BaseCommand):
    def handle(self, *a, **k):
        t, _ = Tenant.objects.get_or_create(slug="demo-hotel", defaults={"name": "Demo Hotel Pvt Ltd"})
        roles = {n: Role.objects.get_or_create(tenant=t, name=n, defaults={"permissions": p})[0] for n, p in ROLES.items()}
        p, created = Property.objects.get_or_create(tenant=t, code="NH", defaults={
            "name": "Nirghos Grand", "city": "Ahmedabad", "state": "Gujarat", "phone": "9999999999"})
        owner, new = User.objects.get_or_create(username="admin", defaults={
            "tenant": t, "role": roles["Owner"], "first_name": "Hotel", "last_name": "Owner", "default_property": p})
        if new:
            owner.set_password("Admin@12345")
            owner.save()
        if not created:
            self.stdout.write("Demo already seeded.")
            return
        TaxRule.objects.create(tenant=t, property=p, name="GST 12%", min_rate=0, max_rate=7500, percent=12)
        TaxRule.objects.create(tenant=t, property=p, name="GST 18%", min_rate=7500.01, max_rate=None, percent=18)
        types = {n: RoomType.objects.create(tenant=t, property=p, name=n, base_rate=r, max_adults=a)
                 for n, r, a in [("Standard", 2500, 2), ("Deluxe King", 4200, 2), ("Double", 3200, 3), ("Suite", 8500, 4)]}
        plan = [("Deluxe King", "1"), ("Standard", "1"), ("Suite", "1"), ("Standard", "1"), ("Standard", "1"),
                ("Deluxe King", "1"), ("Double", "1"), ("Standard", "1"), ("Standard", "2"), ("Deluxe King", "2"),
                ("Double", "2"), ("Standard", "2")]
        rooms = [Room.objects.create(tenant=t, property=p, room_type=types[n], floor=f, number=str(101 + i))
                 for i, (n, f) in enumerate(plan)]
        Room.objects.filter(number="108").update(status="maintenance", status_note="AC Repair")
        today = timezone.localdate()
        guests = [Guest.objects.create(tenant=t, name=n, phone=ph) for n, ph in [
            ("Sarah Johnson", "9810000001"), ("Smith Family", "9810000002"), ("Marcus Oliver", "9810000003"),
            ("Priya Shah", "9810000004"), ("Rahul Mehta", "9810000005")]]
        spec = [(0, [0], -1, 3, True, 1000), (1, [2], -2, 6, True, 0), (2, [5], -1, 1, True, 4200),
                (3, [1], 0, 2, False, 500), (4, [6], 1, 3, False, 0), (0, [9], 2, 5, False, 0)]
        for gi, ri, d0, d1, checkin, adv in spec:
            res = services.create_reservation(owner, p, {
                "guest": guests[gi], "check_in_date": today + timedelta(days=d0), "check_out_date": today + timedelta(days=d1),
                "adults": 2, "rooms": [{"room": rooms[i].id} for i in ri], "advance_amount": adv,
                "source": "website", "allow_past": True})
            if checkin:
                services.check_in(res)
        self.stdout.write(self.style.SUCCESS("Seeded. Login: admin / Admin@12345 (change it!)"))
