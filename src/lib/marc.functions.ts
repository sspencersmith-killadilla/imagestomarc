import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const SubfieldSchema = z.object({
  code: z.string(),
  value: z.string(),
});

const DataFieldSchema = z.object({
  tag: z.string(),
  ind1: z.string(),
  ind2: z.string(),
  subfields: z.array(SubfieldSchema),
});

const ControlFieldSchema = z.object({
  tag: z.string(),
  value: z.string(),
});

export const MarcRecordSchema = z.object({
  leader: z.string(),
  controlFields: z.array(ControlFieldSchema),
  dataFields: z.array(DataFieldSchema),
});

export type MarcRecord = z.infer<typeof MarcRecordSchema>;

const InputSchema = z.object({
  frontImage: z.string().min(1),
  backImage: z.string().optional(),
});

const jsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    leader: { type: "string" },
    controlFields: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          tag: { type: "string" },
          value: { type: "string" },
        },
        required: ["tag", "value"],
      },
    },
    dataFields: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          tag: { type: "string" },
          ind1: { type: "string" },
          ind2: { type: "string" },
          subfields: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                code: { type: "string" },
                value: { type: "string" },
              },
              required: ["code", "value"],
            },
          },
        },
        required: ["tag", "ind1", "ind2", "subfields"],
      },
    },
  },
  required: ["leader", "controlFields", "dataFields"],
} as const;

const SYSTEM_PROMPT = `You are an expert professional library cataloger. Given photographs of the front and back covers (and any visible spine, title page, or copyright details) of a book, produce a complete, high-quality MARC 21 bibliographic record following AACR2 / RDA descriptive cataloging conventions.

Requirements:
- Return a valid Leader (24 characters). Use record status 'n' (new), type 'a' (language material), bibliographic level 'm' (monograph). Positions 10-11 must be '22', and positions 20-23 must be '4500'. Leave the length/base-address digits as zeros; they will be recomputed. Example: "00000nam a2200000 a 4500".
- Generate control field 008 (40 characters) with a plausible date of entry, publication date, place code, language ('eng' unless clearly otherwise), and appropriate fixed-field values. Include 006/007 only if clearly warranted.
- Provide 020 (ISBN, strip hyphens in $a but keep readable), 040 (cataloging source, $a with "$beng$erda"), 100/110 (main entry — personal or corporate author, inverted "Surname, Forename"), 245 (title statement with $a, $b subtitle, $c statement of responsibility, correct indicators and non-filing count), 250 (edition), 264 (production/publication, ind2 '1' with $a place $b publisher $c date), 300 (physical description — estimate pages/dimensions reasonably), 336/337/338 (RDA content/media/carrier: "text","unmediated","volume" for a normal print book), 490 + 830 (series if present), 500 (general notes), 504 (bibliography note if applicable), 520 (summary from back-cover blurb), 650 (LC subject headings, ind2 '0'), and 700 (added entries for co-authors, editors, illustrators) as warranted.
- Use RDA relationship designators in $e where appropriate (e.g. "author.", "illustrator.").
- Only include fields you can reasonably justify from the images. Do NOT invent an ISBN or specific data you cannot see; omit the field instead.
- Punctuation must follow ISBD conventions.
Return ONLY the structured JSON.`;

export const generateMarcRecord = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Missing LOVABLE_API_KEY");

    const content: Array<Record<string, unknown>> = [
      {
        type: "text",
        text: "Catalog this book from the cover image(s) and produce a complete MARC 21 record.",
      },
      { type: "image_url", image_url: { url: data.frontImage } },
    ];
    if (data.backImage) {
      content.push({ type: "image_url", image_url: { url: data.backImage } });
    }

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": apiKey,
      },
      body: JSON.stringify({
        model: "openai/gpt-5.5",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "marc_record",
            strict: true,
            schema: jsonSchema,
          },
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      if (res.status === 429)
        throw new Error("Rate limit reached. Please wait a moment and try again.");
      if (res.status === 402)
        throw new Error("AI credits exhausted. Add credits in Settings to continue.");
      throw new Error(`AI request failed (${res.status}): ${text.slice(0, 300)}`);
    }

    const json = await res.json();
    const raw = json?.choices?.[0]?.message?.content;
    if (!raw) throw new Error("The AI returned an empty response. Try again.");

    let parsed: unknown;
    try {
      parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      throw new Error("Could not parse the generated record. Try again.");
    }

    return MarcRecordSchema.parse(parsed);
  });
