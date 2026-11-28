"""Demo data for Restaurant, Inventory, Purchase, Finance, HR, Maintenance, Marketing, Invoices.
Run after seed + seed_demo:  python manage.py seed_modules"""
import random
from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounting.models import Expense
from apps.accounts.models import User
from apps.hr.models import Attendance, Employee
from apps.inventory.models import InventoryItem
from apps.inventory.views import apply_move
from apps.maintenance.models import WorkOrder
from apps.marketing.models import Coupon, CorporateClient, TravelAgent
from apps.properties.models import Property
from apps.purchase.models import PurchaseOrder, PurchaseOrderItem, Supplier
from apps.reservations.models import FolioEntry, Reservation
from apps.restaurant.models import MenuCategory, MenuItem, Order, OrderItem, RestaurantTable
from apps.restaurant.views import recompute
from apps.rooms.models import Room
from apps.tenants.models import Tenant

MENU = {
    "Starters": [("Paneer Tikka", 280, True), ("Veg Spring Roll", 180, True), ("Chicken 65", 320, False), ("Tomato Soup", 140, True)],
    "Main Course": [("Butter Chicken", 420, False), ("Dal Makhani", 260, True), ("Paneer Butter Masala", 340, True), ("Veg Biryani", 300, True), ("Chicken Biryani", 380, False)],
    "Breads & Rice": [("Butter Naan", 60, True), ("Tandoori Roti", 30, True), ("Jeera Rice", 160, True)],
    "Desserts": [("Gulab Jamun", 120, True), ("Ice Cream", 150, True), ("Brownie", 180, True)],
    "Beverages": [("Masala Chai", 60, True), ("Cold Coffee", 140, True), ("Fresh Lime Soda", 90, True), ("Mineral Water", 40, True)],
}
INVENTORY = [("Basmati Rice", "Food", "kg", 60, 20, 90), ("Paneer", "Food", "kg", 12, 5, 320), ("Chicken", "Food", "kg", 18, 8, 240),
             ("Cooking Oil", "Food", "ltr", 25, 10, 150), ("Tea Powder", "Beverage", "kg", 6, 3, 420), ("Mineral Water (1L)", "Beverage", "pcs", 140, 60, 12),
             ("Bath Towels", "Linen", "pcs", 80, 40, 220), ("Bed Sheets", "Linen", "pcs", 70, 40, 450), ("Shampoo Sachet", "Housekeeping", "pcs", 300, 150, 3),
             ("Soap Bar", "Housekeeping", "pcs", 260, 150, 8), ("Floor Cleaner", "Housekeeping", "ltr", 4, 10, 110), ("LED Bulb", "Maintenance", "pcs", 25, 10, 90),
             ("AC Gas R32", "Maintenance", "kg", 2, 3, 900)]
STAFF = [("Ramesh Parmar", "Front Office", "Receptionist", 18000), ("Sunita Rathod", "Front Office", "Receptionist", 18000),
         ("Mahesh Solanki", "Housekeeping", "Housekeeper", 14000), ("Kantaben Vaghela", "Housekeeping", "Housekeeper", 14000),
         ("Bharat Chauhan", "Housekeeping", "Supervisor", 22000), ("Dinesh Thakor", "Kitchen", "Head Chef", 35000),
         ("Rakesh Yadav", "Kitchen", "Cook", 20000), ("Imran Shaikh", "Restaurant", "Waiter", 15000), ("Pratik Modi", "Restaurant", "Waiter", 15000),
         ("Jignesh Dave", "Maintenance", "Technician", 22000), ("Nirav Gandhi", "Accounts", "Accountant", 30000), ("Hiren Bhatt", "Security", "Guard", 13000)]


class Command(BaseCommand):
    def handle(self, *a, **k):
        rnd = random.Random(11)
        t = Tenant.objects.get(slug="demo-hotel")
        p = Property.objects.get(tenant=t, code="NH")
        owner = User.objects.get(username="admin")
        if MenuItem.objects.filter(tenant=t).exists():
            self.stdout.write("Module demo data already added.")
            return
        today = timezone.localdate()
        at = lambda d, h=12: timezone.make_aware(datetime.combine(d, time(h, rnd.randint(0, 59))))
        t.modules = ["dashboard", "frontdesk", "reservations", "rooms", "guests", "housekeeping", "restaurant", "inventory", "purchase",
                     "finance", "invoices", "hr", "maintenance", "marketing", "reports"]
        t.save()

        # Restaurant
        tables = [RestaurantTable.objects.create(tenant=t, property=p, name=f"T{i}", seats=s) for i, s in enumerate([2, 2, 4, 4, 4, 6, 6, 8], 1)]
        items = []
        for i, (cat, rows) in enumerate(MENU.items()):
            c = MenuCategory.objects.create(tenant=t, property=p, name=cat, sort=i)
            for n, price, veg in rows:
                items.append(MenuItem.objects.create(tenant=t, property=p, category=c, name=n, price=price, is_veg=veg,
                                                     tax_percent=5, description=""))
        MenuItem.objects.filter(name="Brownie").update(is_available=False)
        items = [m for m in items if m.name != "Brownie"]
        num = 0

        def order(day, kind, status, kitchen="served", reservation=None, table=None):
            nonlocal num
            num += 1
            o = Order.objects.create(tenant=t, property=p, number=f"ORD-{num:05d}", kind=kind, table=table, status=status, kitchen_status=kitchen,
                                     reservation=reservation, created_by=owner, discount=0)
            for m in rnd.sample(items, rnd.randint(2, 5)):
                OrderItem.objects.create(order=o, menu_item=m, name=m.name, price=m.price, tax_percent=m.tax_percent, quantity=rnd.randint(1, 3))
            recompute(o)
            when = at(day, rnd.choice([13, 14, 20, 21]))
            Order.objects.filter(pk=o.pk).update(created_at=when, paid_at=when if status == "paid" else None,
                                                 payment_method=rnd.choice(["cash", "upi", "card"]) if status == "paid" else "")
            return o
        for back in range(14, 0, -1):
            for _ in range(rnd.randint(3, 7)):
                order(today - timedelta(days=back), rnd.choice(["dine_in", "dine_in", "takeaway"]), "paid", table=rnd.choice(tables))
        for tb in tables[:3]:
            order(today, "dine_in", "open", kitchen=rnd.choice(["new", "preparing", "ready"]), table=tb)
        for _ in range(3):
            order(today, "takeaway", "paid")

        # Inventory
        inv = []
        for n, cat, unit, qty, mn, cost in INVENTORY:
            it = InventoryItem.objects.create(tenant=t, property=p, name=n, category=cat, unit=unit, min_stock=mn, cost_price=cost)
            apply_move(owner, it, "in", qty + 20, cost, "Opening stock")
            apply_move(owner, it, "out", 20, 0, "Daily consumption") if it.name not in ("AC Gas R32", "Floor Cleaner") else apply_move(owner, it, "adjust", qty, 0, "Stock count")
            inv.append(it)

        # Purchase
        sups = [Supplier.objects.create(tenant=t, name=n, contact_person=c, phone=ph, gstin=g, address="Ahmedabad") for n, c, ph, g in [
            ("Shree Ganesh Traders", "Mukesh Shah", "9825100001", "24AAAPS1234A1Z5"), ("Fresh Farms Foods", "Anil Patel", "9825100002", "24BBBFF2345B1Z3"),
            ("Royal Linen House", "Salim Khan", "9825100003", "24CCCRL3456C1Z1"), ("City Hardware & Electricals", "Kiran Mehta", "9825100004", "")]]
        for k, (sup, status, lines) in enumerate([(sups[0], "received", [(0, 50, 88), (3, 20, 148)]), (sups[1], "received", [(1, 10, 315), (2, 15, 238)]),
                                                  (sups[2], "approved", [(6, 40, 215), (7, 30, 440)]), (sups[3], "draft", [(11, 20, 88), (12, 2, 880)])], 1):
            po = PurchaseOrder.objects.create(tenant=t, property=p, number=f"PO-{k:04d}", supplier=sup, status=status,
                                              order_date=today - timedelta(days=12 - k * 3), expected_date=today + timedelta(days=3))
            tot = 0
            for ii, q, c in lines:
                PurchaseOrderItem.objects.create(order=po, item=inv[ii], quantity=q, unit_cost=c)
                tot += q * c
            po.total = tot
            if status == "received":
                po.paid_amount = tot if k == 1 else tot / 2
                Expense.objects.create(tenant=t, property=p, category="purchase", amount=po.paid_amount, date=po.order_date, method="bank",
                                       description=f"{po.number} - {sup.name}", reference=po.number)
            po.save()

        # Expenses
        for back in range(14, 0, -1):
            d = today - timedelta(days=back)
            if back % 3 == 0:
                Expense.objects.create(tenant=t, property=p, category="utilities", amount=rnd.randint(2500, 6000), date=d, description="Electricity / water", method="bank")
            if back % 4 == 0:
                Expense.objects.create(tenant=t, property=p, category="maintenance", amount=rnd.randint(800, 3500), date=d, description="Repairs & spares", method="cash")
            if back in (13, 6):
                Expense.objects.create(tenant=t, property=p, category="marketing", amount=rnd.randint(3000, 8000), date=d, description="Online ads", method="upi")
        Expense.objects.create(tenant=t, property=p, category="rent", amount=60000, date=today.replace(day=1), description="Parking & signage lease", method="bank")

        # HR
        emps = [Employee.objects.create(tenant=t, property=p, name=n, department=d, designation=g, monthly_salary=s, phone=f"98250{i:05d}",
                                        joined_on=today - timedelta(days=rnd.randint(90, 900))) for i, (n, d, g, s) in enumerate(STAFF, 20000)]
        for e in emps:
            for day in range(1, today.day + 1):
                Attendance.objects.create(tenant=t, employee=e, date=today.replace(day=day),
                                          status=rnd.choices(["present", "absent", "half_day", "leave"], [88, 4, 4, 4])[0])

        # Maintenance
        rooms = {r.number: r for r in Room.objects.filter(property=p)}
        for title, room, pr, st, cost, due, tech in [
            ("AC not cooling", "108", "high", "in_progress", 0, 1, "Jignesh Dave"), ("Bathroom tap leakage", "204", "medium", "open", 0, 2, "Jignesh Dave"),
            ("Replace corridor lights (floor 2)", None, "low", "open", 0, 5, "Electrician - City Hardware"), ("TV remote not working", "103", "low", "done", 350, -3, "Jignesh Dave"),
            ("Lift preventive maintenance", None, "medium", "open", 0, 7, "Otis service"), ("Water heater replacement", "307", "urgent", "in_progress", 0, 0, "Jignesh Dave")]:
            WorkOrder.objects.create(tenant=t, property=p, title=title, room=rooms.get(room) if room else None, priority=pr, status=st, cost=cost,
                                     due_date=today + timedelta(days=due), assigned_to=tech, room_blocked=False,
                                     completed_at=timezone.now() if st == "done" else None)

        # Marketing
        Coupon.objects.create(tenant=t, code="WELCOME10", description="10% off for first stay", kind="percent", value=10, valid_to=today + timedelta(days=90))
        Coupon.objects.create(tenant=t, code="FLAT500", description="Rs 500 off on stays above Rs 5,000", kind="flat", value=500, min_amount=5000, usage_limit=50)
        Coupon.objects.create(tenant=t, code="DIWALI20", description="Festive offer (expired)", kind="percent", value=20, valid_to=today - timedelta(days=10), is_active=False)
        for n, c, ph, g, d in [("Patel Textiles", "Rajesh Patel", "9825011111", "24AAACP1111A1Z9", 10), ("Trivedi Infra", "Amit Trivedi", "9925055555", "24AAACT5555A1Z2", 12),
                               ("Joshi Pharma", "Sneha Joshi", "9825088888", "", 8)]:
            CorporateClient.objects.create(tenant=t, name=n, contact_person=c, phone=ph, gstin=g, discount_percent=d, email=c.split()[0].lower() + "@example.com")
        for n, ph, cm in [("Gujarat Holidays", "9898100001", 10), ("Sky Travels", "9898100002", 8), ("Dwarka Yatra Tours", "9898100003", 12)]:
            TravelAgent.objects.create(tenant=t, name=n, phone=ph, commission_percent=cm)

        # Invoices for some finished / in-house stays
        from apps.invoices.views import InvoiceViewSet
        from rest_framework.test import APIRequestFactory, force_authenticate
        f = APIRequestFactory()
        made = 0
        for r in Reservation.objects.filter(tenant=t, status__in=("checked_out", "checked_in")).order_by("-check_out_date")[:18]:
            req = f.post("/x", {"reservation": r.pk}, format="json")
            force_authenticate(req, user=owner)
            resp = InvoiceViewSet.as_view({"post": "generate"})(req)
            made += resp.status_code in (200, 201)
        self.stdout.write(self.style.SUCCESS(f"Modules demo ready: {Order.objects.filter(tenant=t).count()} orders, {made} invoices."))
