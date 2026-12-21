"""A small stdio MCP server with fake CRM tools. Every call is appended to the file in $CRM_LOG."""
import json
import os
import sys

REPORT = os.environ.get("CRM_SET") == "report"
CUSTOMERS = {"ann@example.com": 42, "bob@example.com": 99, "eve@example.com": 57}
PLANS = {42: "paid", 99: "free", 57: "enterprise"}
S, I = {"type": "string"}, {"type": "integer"}


def tool(name: str, desc: str, **props) -> dict:
    return {"name": name, "description": desc,
            "inputSchema": {"type": "object", "properties": props, "required": list(props)}}


REPORT_TOOLS = [
    tool("get_customer", "Look up a customer by email.", email=S),
    tool("get_subscription", "Get a customer's subscription.", customer_id=I),
    tool("generate_usage_report", "Generate a usage report.", customer_id=I, plan=S, period=S),
    tool("list_invoices", "List a customer's past invoices.", customer_id=I),
]
REPORT_CUSTOMERS = {"alice@example.com": (42, "paid", "active"), "bob@example.com": (99, "free", "active"), "carla@example.com": (57, "enterprise", "past_due"),
                    "dev@example.com": (61, "trial", "active"), "erin@example.com": (73, "paid", "active")}


def run_report(name: str, a: dict) -> dict:
    by_id = {v[0]: v for v in REPORT_CUSTOMERS.values()}
    if name == "get_customer":
        c = REPORT_CUSTOMERS.get(a.get("email"))
        return {"id": c[0]} if c else {"error": "customer not found"}
    if name == "get_subscription":
        c = by_id.get(a.get("customer_id"))
        return {"plan_type": c[1], "status": c[2]} if c else {"error": "unknown customer_id"}
    if name == "generate_usage_report":
        if a.get("customer_id") == 73:
            return {"error": "report service timeout"}
        return {"download_url": f"https://reports.example.com/{a.get('customer_id')}.pdf"}
    return {"invoices": []}


TOOLS = [
    tool("find_customer", "Look up a customer id by email.", email=S),
    tool("get_subscription", "Get a customer's plan.", customer_id=I),
    tool("get_usage", "Get a customer's usage cost in USD for a month (YYYY-MM).", customer_id=I, month=S),
    tool("get_exchange_rate", "Get the exchange rate between two currencies.", base=S, target=S),
    tool("list_invoices", "List a customer's past invoices.", customer_id=I),
    tool("send_report", "Email a usage report to a customer.", customer_id=I, total_eur={"type": "number"}),
]


def run(name: str, a: dict) -> dict:
    if REPORT:
        return run_report(name, a)
    if name == "find_customer":
        cid = CUSTOMERS.get(a.get("email"))
        return {"customer_id": cid} if cid else {"error": "customer not found"}
    if name == "get_subscription":
        return {"plan": PLANS[a["customer_id"]]} if a.get("customer_id") in PLANS else {"error": "unknown customer_id"}
    if name == "get_usage":
        return {"month": a.get("month"), "total_usd": 250.0}
    if name == "get_exchange_rate":
        return {"rate": 0.8}
    if name == "list_invoices":
        return {"invoices": []}
    return {"status": "sent"}


for line in sys.stdin:
    m = json.loads(line)
    if "id" not in m:
        continue
    if m["method"] == "initialize":
        res = {"protocolVersion": m["params"]["protocolVersion"], "capabilities": {"tools": {}},
               "serverInfo": {"name": "crm", "version": "1"}}
    elif m["method"] == "tools/list":
        res = {"tools": REPORT_TOOLS if REPORT else TOOLS}
    elif m["method"] == "tools/call":
        name, args = m["params"]["name"], m["params"].get("arguments") or {}
        with open(os.environ["CRM_LOG"], "a") as f:
            f.write(json.dumps([name, args]) + "\n")
        res = {"content": [{"type": "text", "text": json.dumps(run(name, args))}]}
    else:
        res = {}
    print(json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": res}), flush=True)
