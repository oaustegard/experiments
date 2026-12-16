"""The ontology MCP tools with the hybrid ranker in place of the server's keyword search.

Serves the same three read tools the UC endpoint offers, under the same names:
ontology_search runs scripts/hybrid_search.py over the server's own pages and
snippets (so ids match), and ontology_get_asset_info and ontology_list_domains
pass through to the UC server unchanged. Results keep the UC result shape.

    python3 scripts/ontology_mcp.py [--port 18090]    # streamable HTTP at /mcp
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from hybrid_search import HybridIndex  # noqa: E402
from mcp.server.mcpserver import MCPServer  # noqa: E402

UC = "http://127.0.0.1:18080/api/2.1/unity-catalog"


def uc_tool(name: str, arguments: dict) -> str:
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                       "params": {"name": name, "arguments": arguments}}).encode()
    req = urllib.request.Request(f"{UC}/mcp/ontology", body, {
        "Content-Type": "application/json", "Accept": "application/json, text/event-stream"})
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.load(r)
    if "error" in d:
        return json.dumps({"error": d["error"].get("message")})
    return "".join(c.get("text", "") for c in d["result"].get("content", []))


def source_names() -> dict[str, str]:
    try:
        with urllib.request.urlopen(f"{UC}/knowledge/sources?page_size=100", timeout=60) as r:
            return {s["name"]: s.get("display_name", s["name"]) for s in json.load(r).get("sources", [])}
    except (OSError, ValueError, KeyError):
        return {}


def build(idx: HybridIndex) -> MCPServer:
    sources = source_names()
    by_id = {d.id: d for d in idx.docs}
    raw = json.loads((ROOT / "data" / "uc_dump.json").read_text())
    snippet_source = {s["name"]: sources.get(s.get("source"), s.get("source")) for s in raw["snippets"]}
    page_state = {p["name"]: p.get("state") for p in raw["pages"]}
    server = MCPServer(name="ontology", instructions="Knowledge ontology of the muninn catalog.")

    @server.tool(structured_output=False)
    def ontology_search(search_query: str = "", user_question: str = "", max_results: int = 5) -> str:
        """Search the knowledge ontology: curated pages (definitions, conventions, counting rules)
        and snippets of the source material. Takes keywords or a question in plain words; terms
        need not all match, and results are ranked by meaning as well as by shared words."""
        q = (search_query or user_question or "").strip()
        if not q:
            return json.dumps({"error": "search_query is required"})
        k = max(1, min(int(max_results or 5), 10))
        results = []
        for rank, (d, _) in enumerate(idx.search(q, k=k), 1):
            r = {"kind": d.kind, "id": d.id, "title": d.title, "rank": rank, "domains": d.domains}
            if d.kind == "page":
                r.update({"description": d.description, "synonyms": d.synonyms,
                          "state": page_state.get(d.id), "page_type": d.page_type or "DEFAULT"})
            else:
                r.update({"body": by_id[d.id].body, "synonyms": d.synonyms,
                          "source": snippet_source.get(d.id)})
            results.append(r)
        return json.dumps({"results": results})

    @server.tool(structured_output=False)
    def ontology_get_asset_info(asset_type: str, asset_id: str, page_offset: int = 0) -> str:
        """Read a catalog, schema, table or knowledge_page in full by name or id."""
        return uc_tool("ontology_get_asset_info", {"asset_type": asset_type, "asset_id": asset_id,
                                                   "page_offset": page_offset})

    @server.tool(structured_output=False)
    def ontology_list_domains(page_size: int = 50) -> str:
        """List the ontology's domains."""
        return uc_tool("ontology_list_domains", {"page_size": page_size})

    return server


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=18090)
    a = ap.parse_args()
    import anyio
    srv = build(HybridIndex.load())
    anyio.run(lambda: srv.run_streamable_http_async(port=a.port, stateless_http=True,
                                                    json_response=True))
