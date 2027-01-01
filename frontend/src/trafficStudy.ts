// PDF page numbers for the AM and PM movement tables, respectively.
const firstPage: Record<string, number> = {
  "mcbean-valencia": 67,
  "mcbean-magic": 70,
  "wiley-lyons": 73,
  "orchard-lyons": 79,
  "orchard-wiley": 82,
  "newhall-lyons": 88,
};
export function trafficStudy(id: string) {
  const first = firstPage[id.replace(/-(am|pm)$/, "")];
  if (!first) return;
  const page = first + (id.endsWith("-pm") ? 1 : 0);
  return {
    page,
    url:
      "https://santaclarita.gov/wp-content/uploads/sites/42/migration/Appendix%20E_TIS_11-20.pdf#page=" +
      page,
  };
}
