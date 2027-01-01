import { useCallback, useEffect, useState } from "react";

export const repo = "https://github.com/adverbb/flow-traffic-intelligence";
const remote =
  "https://raw.githubusercontent.com/adverbb/flow-traffic-intelligence/main/frontend/public/research.json";
const cacheKey = "flow-research-v1";
export const modes = {
  FIXED: "Fixed",
  ADAPTIVE: "Adaptive",
  MAX_PRESSURE: "Max pressure",
};
export type Mode = keyof typeof modes;
export type Row = { mode: Mode; share: number; trials: number[][] };
export type Profile = { firstSeed: number; date: string | null; rows: Row[] };
export type Study = {
  title: string;
  source: string;
  metric: string;
  rows: { name: string; count: number; value: number; wait: number | null }[];
};
export type Feed = {
  version: 1;
  reference: Record<string, Profile>;
  latest: Record<string, Profile>;
  archive: Study[];
};
const profiles = ["AM-75", "PM-75", "AM-100", "PM-100", "AM-125", "PM-125"];
const validNumber = (x: number) => Number.isFinite(x) && x >= 0;
function validate(data: Feed): Feed {
  if (
    data.version !== 1 ||
    !data.latest ||
    Array.isArray(data.latest) ||
    typeof data.latest !== "object" ||
    !profiles.every((k) => Object.hasOwn(data.reference, k)) ||
    !Array.isArray(data.archive) ||
    !data.archive.length
  )
    throw Error("Unexpected research format");
  for (const group of [data.reference, data.latest]) {
    for (const [key, p] of Object.entries(group)) {
      const full = key.endsWith("-100");
      if (
        !profiles.includes(key) ||
        !Number.isSafeInteger(p.firstSeed) ||
        !Array.isArray(p.rows) ||
        p.rows.length !== (full ? 15 : 7) ||
        (group === data.latest
          ? !p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)
          : p.date !== null)
      )
        throw Error("Incomplete profile");
      const seen = new Set<string>();
      for (const row of p.rows) {
        const id = row.mode + "-" + row.share;
        if (
          seen.has(id) ||
          !Object.hasOwn(modes, row.mode) ||
          ![0, 25, 50, 75, 100].includes(row.share) ||
          (!full && row.mode !== "FIXED" && row.share !== 0) ||
          !Array.isArray(row.trials) ||
          row.trials.length !== 10 ||
          !row.trials.every(
            (t) =>
              Array.isArray(t) &&
              t.length === 6 &&
              t.every(validNumber) &&
              t[0] > 0,
          )
        )
          throw Error("Invalid trials");
        seen.add(id);
      }
      p.rows.sort(
        (a, b) =>
          Object.keys(modes).indexOf(a.mode) -
            Object.keys(modes).indexOf(b.mode) || a.share - b.share,
      );
    }
  }
  for (const study of data.archive) {
    if (
      typeof study.title !== "string" ||
      typeof study.metric !== "string" ||
      !/^[-a-z0-9]+\.(csv|json)$/.test(study.source) ||
      !Array.isArray(study.rows) ||
      !study.rows.length ||
      !study.rows.every(
        (r) =>
          typeof r.name === "string" &&
          Number.isInteger(r.count) &&
          r.count > 0 &&
          validNumber(r.value) &&
          (r.wait === null || validNumber(r.wait)),
      )
    )
      throw Error("Invalid archive");
  }
  return data;
}
function cached() {
  try {
    return validate(JSON.parse(localStorage.getItem(cacheKey) ?? "null"));
  } catch {
    return null;
  }
}
export function useResearch() {
  const [data, setData] = useState<Feed | null>(cached);
  const [status, setStatus] = useState("Checking for updates…");
  const [refresh, setRefresh] = useState(0);
  const reload = useCallback(() => setRefresh((x) => x + 1), []);
  useEffect(() => {
    let stopped = false,
      busy = false;
    const controller = new AbortController();
    async function load(url: string) {
      const res = await fetch(url, {
        cache: "no-cache",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(12000),
        ]),
      });
      if (!res.ok) throw Error("Unavailable");
      return validate(await res.json());
    }
    async function check() {
      if (busy || document.hidden) return;
      busy = true;
      setStatus("Checking for updates…");
      try {
        const next = await load(remote);
        if (!stopped) {
          setData(next);
          setStatus(
            "Checked GitHub at " +
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
          );
          try {
            localStorage.setItem(cacheKey, JSON.stringify(next));
          } catch {
            /* Storage may be disabled. */
          }
        }
      } catch {
        if (!stopped) setStatus("Update unavailable · showing saved data");
      } finally {
        busy = false;
      }
    }
    load("/research.json")
      .then((local) => {
        if (!stopped) setData((prev) => prev ?? local);
      })
      .catch(() => {});
    void check();
    const timer = setInterval(check, 300000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [refresh]);
  return { data, status, reload };
}
