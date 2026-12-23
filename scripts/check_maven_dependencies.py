"""Query OSV for Maven runtime dependencies produced by dependency:list."""
import json
import re
import sys
import urllib.request
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit("Usage: python scripts/check_maven_dependencies.py <dependency-list>")
lines = Path(sys.argv[1]).read_text(encoding="utf-8-sig").splitlines()
queries = []
for line in lines:
    match = re.match(r"\s+([^:\s]+):([^:\s]+):jar:([^:\s]+):(compile|runtime)", line)
    if not match:
        continue
    group, artifact, version, scope = match.groups()
    if group != "dev.flow":
        queries.append(
            {"package": {"ecosystem": "Maven", "name": f"{group}:{artifact}"},
             "version": version}
        )

if not queries:
    raise SystemExit("No Maven dependencies parsed")

request = urllib.request.Request(
    "https://api.osv.dev/v1/querybatch",
    data=json.dumps({"queries": queries}).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)
with urllib.request.urlopen(request, timeout=30) as response:
    results = json.load(response)["results"]

if len(results) != len(queries):
    raise SystemExit("OSV response count does not match queried packages")
findings = [
    {"package": query["package"]["name"], "version": query["version"],
     "vulnerabilities": [vulnerability["id"] for vulnerability in result["vulns"]]}
    for query, result in zip(queries, results)
    if result.get("vulns")
]
print(json.dumps({"scanner": "OSV querybatch", "packages": len(queries), "findings": findings}, indent=2))
sys.exit(1 if findings else 0)
