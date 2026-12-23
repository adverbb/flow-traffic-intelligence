# Release readiness review

Review performed December 22, 2026 on Windows using Java 24.0.1 (release target 21), Maven 3.9.11, Node 24, pnpm 11.25.0 and installed Chrome. The project was created in a previously empty workspace with no inherited commits or remotes.

| Check | Observed outcome |
|---|---|
| Engine JUnit | 7 tests passed; routing equivalence, deterministic replay, vehicle accounting, closure recovery, malformed XML and communication fallback |
| Spring integration | 3 tests passed; API parameterized paths, scenario round trip, comparison job, lane variant, socket publish and reconnect |
| Browser interaction | 1 Playwright test passed; initialize/run/pause, close/reopen road, ring diagrams, controlled comparison, CSV download |
| Build | Maven clean verify and React/TypeScript production build succeeded |
| Static checks | TypeScript strict mode and unused-symbol checks, Google Java Format and Prettier checks passed |
| Dependency advisories | OSV scan found advisories in the initial Spring dependency graph. Upgraded to Spring Boot 4.2.1 and reran the scan: 55 runtime Maven packages, zero reported advisory matches. pnpm audit reported no known vulnerabilities. |
| Sensitive content | Staged tree scanned with Gitleaks; no findings. Removed raw OSM editor metadata and extraneous POI tags, redacted user-specific Maven cache paths from benchmark transcript, excluded logs, keys, dependency caches and experiment data via .gitignore. |
| Experimental reproducibility | Urban comparison CSV reproduced byte-for-byte at row level; OSM invariant check repeated after trimming source data. |
| Screenshots | Captured running application from local production builds. Browser page error collector was empty for the screenshot runs. |

Security scanning is limited to known advisory databases and secret patterns; container image scanning and PostgreSQL runtime integration require a Docker-capable host. The default service binds to localhost. The Compose proxy rate limits API traffic and the backend limits jobs, workloads, file uploads and WebSocket clients. The code is suitable for public review as a research prototype; see PROJECT_STATUS.md and the technical report for outstanding deployment and modeling work.

The initial release review also found and corrected stale WebSocket generation handling, map viewport sizing, Spring MVC request/path parameter binding, unused imports, and overly broad OSM extract contents. Tests cover the repaired normal entry points.

## Interactive optimization overhaul — December 23, 2026

- Java: 11 engine JUnit tests and four Spring Boot API integration tests passed. Maven clean install succeeded.
- Frontend: strict TypeScript/unused-symbol checks, Prettier and production build passed. The complete scenario-library, live-demand, congestion-inspection, optimization, paired-comparison, ring, save/load and export browser workflow passed.
- Security: 55 Maven runtime packages were queried in OSV with zero findings; pnpm audit reported no known vulnerabilities. The public source tree is scanned again before release.
- Screenshot runs used actual local engine data and reported no browser page or console errors after adding the application favicon.
- Raw paired experiment and rendering results are included. No claim is made that all algorithms outperform baseline traffic.
- Remaining unverified deployment work includes Docker/PostGIS integration and container-image scanning. The upgrade is documented in [OVERHAUL_REPORT.md](OVERHAUL_REPORT.md).
