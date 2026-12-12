"""Largest direct-payment programs by place of performance, FY2025, from the live USAspending API.
Shows that Medicare Parts A/B/D dominate "direct payments" in states that host Medicare claims
contractors or plan headquarters. Usage: python3 -I dp_by_program.py MN ND WI"""
import sys, json, urllib.request
for st in sys.argv[1:]:
    body = {"filters": {"time_period": [{"start_date": "2024-10-01", "end_date": "2025-09-30"}],
                        "award_type_codes": ["06", "10"],
                        "place_of_performance_locations": [{"country": "USA", "state": st}]},
            "limit": 5, "page": 1}
    req = urllib.request.Request("https://api.usaspending.gov/api/v2/search/spending_by_category/cfda/",
                                 data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    for r in json.load(urllib.request.urlopen(req, timeout=120))["results"]:
        print(st, r["code"], r["name"], f"${r['amount'] / 1e9:,.2f}B")
