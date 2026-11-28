"""Rich demo data for client presentations: python manage.py seed && python manage.py seed_demo
Adds 8 rooms, 18 guests, 14 days of past stays with payments, in-house guests, arrivals, departures,
future bookings, a cancellation, a no-show and housekeeping/maintenance states."""
import random
from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import User
from apps.guests.models import Guest
from apps.properties.models import Property
from apps.reservations import services
from apps.reservations.models import FolioEntry, Reservation
from apps.rooms.models import Room, RoomType
from apps.tenants.models import Tenant

GUESTS = [
    ("Rajesh Patel", "9825011111", "Patel Textiles", False), ("Anjali Desai", "9824022222", "", True),
    ("Vikram Singh", "9898033333", "Singh & Co", False), ("Neha Kapoor", "9879044444", "", False),
    ("Amit Trivedi", "9925055555", "Trivedi Infra", True), ("Pooja Nair", "9726066666", "", False),
    ("Karan Malhotra", "9099077777", "", False), ("Sneha Joshi", "9825088888", "Joshi Pharma", False),
    ("David Miller", "9100099999", "", True), ("Emma Wilson", "9100010101", "", False),
    ("Farhan Qureshi", "9833012121", "", False), ("Meera Iyer", "9444013131", "Iyer Consulting", False),
    ("Harsh Shah", "9825014141", "", False), ("Divya Menon", "9847015151", "", False),
    ("Suresh Reddy", "9848016161", "Reddy Constructions", False), ("Kavita Bhatt", "9879017171", "", False),
    ("Arjun Verma", "9810018181", "", False), ("Ritu Agarwal", "9811019191", "", False),
]
SOURCES = ["walk_in", "phone", "website", "booking_com", "agoda", "corporate", "travel_agent", "expedia"]
EXTRAS = [("food", "Restaurant dinner"), ("food", "Breakfast"), ("laundry", "Laundry"), ("minibar", "Minibar"), ("transport", "Airport pickup")]


class Command(BaseCommand):
    def handle(self, *a, **k):
        rnd = random.Random(7)
        t = Tenant.objects.get(slug="demo-hotel")
        p = Property.objects.get(tenant=t, code="NH")
        owner = User.objects.get(username="admin")
        if Room.objects.filter(property=p).count() > 12:
            self.stdout.write("Demo data already added.")
            return
        types = {rt.name: rt for rt in RoomType.objects.filter(property=p)}
        for n, ty in [("301", "Standard"), ("302", "Standard"), ("303", "Standard"), ("304", "Deluxe King"),
                      ("305", "Deluxe King"), ("306", "Double"), ("307", "Suite"), ("308", "Suite")]:
            Room.objects.create(tenant=t, property=p, room_type=types[ty], number=n, floor="3")
        rooms = list(Room.objects.filter(property=p).exclude(number="108"))  # 108 stays in maintenance
        guests = [Guest.objects.create(tenant=t, name=n, phone=ph, company=c, is_vip=v, id_type="Aadhaar",
                                       id_number=str(rnd.randint(10**11, 10**12 - 1)), email=n.split()[0].lower() + "@example.com")
                  for n, ph, c, v in GUESTS]
        today = timezone.localdate()
        at = lambda d, h: timezone.make_aware(datetime.combine(d, time(h, rnd.randint(0, 59))))

        def book(ci, co, room, status, paid_fraction=1.0, extras=0):
            try:
                res = services.create_reservation(owner, p, {
                    "guest": rnd.choice(guests), "check_in_date": ci, "check_out_date": co, "adults": rnd.choice([1, 2, 2, 3]),
                    "children": rnd.choice([0, 0, 1]), "rooms": [{"room": room.id}], "source": rnd.choice(SOURCES),
                    "allow_past": True})
            except Exception:
                return None
            created = at(ci - timedelta(days=rnd.randint(1, 6)), 11)
            Reservation.objects.filter(pk=res.pk).update(created_at=created)
            if status in ("checked_in", "checked_out"):
                services.check_in(res, force=True)
                Reservation.objects.filter(pk=res.pk).update(checked_in_at=at(ci, 13))
                for _ in range(extras):
                    cat, desc = rnd.choice(EXTRAS)
                    services.post_folio(owner, res, "charge", rnd.choice([450, 800, 1200, 350, 1500]), category=cat, description=desc)
                res.refresh_from_db()
                due = res.balance
                pay = round(float(due) * paid_fraction, 2)
                if pay > 0:
                    services.post_folio(owner, res, "payment", pay, method=rnd.choice(["cash", "upi", "card", "upi"]), category="payment")
                if status == "checked_out":
                    res.refresh_from_db()
                    services.check_out(res, allow_balance=True)
                    Reservation.objects.filter(pk=res.pk).update(checked_out_at=at(co, 11))
                # backdate payments to the stay so revenue charts have history
                for e in res.folio.all():
                    if e.category == "advance":
                        when = at(ci, 14)
                    elif status == "checked_out":
                        when = at(co, 11)
                    else:  # in-house: payments came in on a day during the stay, mostly before today
                        when = at(ci + timedelta(days=rnd.randint(0, max((today - ci).days - 1, 0))), 12)
                    FolioEntry.objects.filter(pk=e.pk).update(created_at=when)
            return res

        # 14 days of history
        for back in range(14, 0, -1):
            day = today - timedelta(days=back)
            for room in rnd.sample(rooms, rnd.randint(4, 8)):
                book(day, day + timedelta(days=rnd.choice([1, 2, 2, 3])), room, "checked_out", extras=rnd.choice([0, 1, 2]))
        # in-house now (some departing today)
        free = [r for r in rooms if not r.reservation_rooms.filter(reservation__status__in=("confirmed", "checked_in")).exists()]
        rnd.shuffle(free)
        for r in free[:5]:
            book(today - timedelta(days=rnd.randint(1, 3)), today + timedelta(days=rnd.randint(1, 4)), r, "checked_in", rnd.choice([0.6, 1.0, 1.0]), 2)
        for r in free[5:7]:
            book(today - timedelta(days=2), today, r, "checked_in", rnd.choice([1.0, 0.6]), 2)  # departing today
        # arrivals today and the next days
        for r in free[7:10]:
            res = book(today, today + timedelta(days=rnd.randint(1, 3)), r, "confirmed")
            if res:
                services.post_folio(owner, res, "payment", 1000, method="upi", category="advance", description="Advance payment")
        for off in range(1, 11):
            for r in rnd.sample(rooms, 2):
                book(today + timedelta(days=off), today + timedelta(days=off + rnd.randint(1, 4)), r, "confirmed")
        # cancelled and no-show examples
        c = book(today + timedelta(days=5), today + timedelta(days=7), rnd.choice(rooms), "confirmed")
        if c:
            Reservation.objects.filter(pk=c.pk).update(status="cancelled", cancel_reason="Guest changed plans")
        n = book(today - timedelta(days=1), today + timedelta(days=1), rnd.choice(rooms), "confirmed")
        if n:
            Reservation.objects.filter(pk=n.pk).update(status="no_show")

        # housekeeping / maintenance states (set last so they are not overwritten by check-outs)
        hk = User.objects.filter(tenant=t, username="housekeeping").first()
        vacant = [r for r in Room.objects.filter(property=p).exclude(number="108")
                  if not r.reservation_rooms.filter(reservation__status="checked_in").exists()]
        rnd.shuffle(vacant)
        for r, st in zip(vacant[:2], ["dirty", "dirty"]):
            Room.objects.filter(pk=r.pk).update(status=st)
        Room.objects.filter(pk=vacant[2].pk).update(status="cleaning", housekeeper=hk)
        Room.objects.filter(pk=vacant[3].pk).update(status="inspected")
        Room.objects.filter(number="307").exclude(reservation_rooms__reservation__status="checked_in").update(status="out_of_order", status_note="Plumbing repair")
        occupied_ids = list(Room.objects.filter(property=p, reservation_rooms__reservation__status="checked_in").values_list("pk", flat=True))
        Room.objects.filter(pk__in=occupied_ids).update(status="available")  # stay-over rooms are not "dirty"
        vac_ids = [r.pk for r in vacant[4:]]
        Room.objects.filter(pk__in=vac_ids).exclude(status__in=("maintenance", "out_of_order")).update(status="available")
        self.stdout.write(self.style.SUCCESS(
            f"Demo data ready: {Room.objects.filter(property=p).count()} rooms, {Guest.objects.filter(tenant=t).count()} guests, "
            f"{Reservation.objects.filter(tenant=t).count()} reservations."))
