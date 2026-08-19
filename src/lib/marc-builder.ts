import type { MarcRecord } from "./marc.functions";

const FT = 0x1e; // field terminator
const SD = 0x1f; // subfield delimiter
const RT = 0x1d; // record terminator

function pad(num: number, len: number) {
  return num.toString().padStart(len, "0");
}

/** Build a MARC 21 transmission-format (.mrc) binary as a Uint8Array. */
export function buildMarcBinary(record: MarcRecord): Uint8Array {
  const enc = new TextEncoder();

  type Field = { tag: string; bytes: number[] };
  const fields: Field[] = [];

  for (const cf of record.controlFields) {
    const bytes = [...enc.encode(cf.value), FT];
    fields.push({ tag: cf.tag.padEnd(3, " ").slice(0, 3), bytes });
  }

  for (const df of record.dataFields) {
    const ind1 = (df.ind1 || " ").slice(0, 1) || " ";
    const ind2 = (df.ind2 || " ").slice(0, 1) || " ";
    const bytes: number[] = [...enc.encode(ind1 === "" ? " " : ind1), ...enc.encode(ind2 === "" ? " " : ind2)];
    for (const sf of df.subfields) {
      bytes.push(SD, ...enc.encode(sf.code.slice(0, 1)), ...enc.encode(sf.value));
    }
    bytes.push(FT);
    fields.push({ tag: df.tag.padEnd(3, " ").slice(0, 3), bytes });
  }

  // Directory
  let directory = "";
  let start = 0;
  for (const f of fields) {
    directory += f.tag + pad(f.bytes.length, 4) + pad(start, 5);
    start += f.bytes.length;
  }
  const directoryBytes = [...enc.encode(directory), FT];

  const baseAddress = 24 + directoryBytes.length;
  const totalFieldBytes = fields.reduce((n, f) => n + f.bytes.length, 0);
  const recordLength = baseAddress + totalFieldBytes + 1; // + record terminator

  // Leader (24 chars) — normalize provided leader, then overwrite computed positions
  let leader = (record.leader || "").padEnd(24, " ").slice(0, 24);
  const status = leader[5] && leader[5] !== "0" ? leader[5] : "n";
  const type = leader[6] && leader[6] !== "0" ? leader[6] : "a";
  const bibLevel = leader[7] && leader[7] !== "0" ? leader[7] : "m";
  leader =
    pad(recordLength, 5) +
    status +
    type +
    bibLevel +
    (leader.slice(8, 10) || "  ") +
    "22" +
    pad(baseAddress, 5) +
    (leader.slice(17, 20) || "   ") +
    "4500";
  leader = leader.padEnd(24, " ").slice(0, 24);

  const out: number[] = [
    ...enc.encode(leader),
    ...directoryBytes,
    ...fields.flatMap((f) => f.bytes),
    RT,
  ];

  return new Uint8Array(out);
}

/** Human-readable "mnemonic" MARC display, e.g. LC-style. */
export function formatMarcDisplay(record: MarcRecord): string {
  const lines: string[] = [];
  lines.push(`LDR ${record.leader}`);
  for (const cf of record.controlFields) {
    lines.push(`${cf.tag}     ${cf.value.replace(/ /g, "\\")}`);
  }
  for (const df of record.dataFields) {
    const ind1 = df.ind1 === " " || df.ind1 === "" ? "\\" : df.ind1;
    const ind2 = df.ind2 === " " || df.ind2 === "" ? "\\" : df.ind2;
    const sub = df.subfields.map((s) => `$${s.code}${s.value}`).join(" ");
    lines.push(`${df.tag} ${ind1}${ind2} ${sub}`);
  }
  return lines.join("\n");
}

export function downloadMrc(record: MarcRecord, filename: string) {
  const bytes = buildMarcBinary(record);
  const blob = new Blob([bytes as unknown as BlobPart], {
    type: "application/marc",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Download several records concatenated into a single valid .mrc file. */
export function downloadMrcBatch(records: MarcRecord[], filename: string) {
  const parts = records.map((r) => buildMarcBinary(r));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.length;
  }
  const blob = new Blob([merged as unknown as BlobPart], {
    type: "application/marc",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Derive a safe filename base from the record's 245 $a. */
export function suggestFilename(record: MarcRecord): string {
  const title = record.dataFields
    .find((f) => f.tag === "245")
    ?.subfields.find((s) => s.code === "a")?.value;
  const base = (title || "marc-record")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "marc-record";
  return `${base}.mrc`;
}
