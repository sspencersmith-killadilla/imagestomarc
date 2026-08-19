import { useMemo } from "react";
import type { MarcRecord } from "@/lib/marc.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Plus, Trash2, X } from "lucide-react";

interface Props {
  record: MarcRecord;
  onChange: (record: MarcRecord) => void;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

export function MarcEditor({ record, onChange }: Props) {
  const update = (mutate: (r: MarcRecord) => void) => {
    const next = clone(record);
    mutate(next);
    onChange(next);
  };

  const sortedFields = useMemo(
    () => record.dataFields.map((f, i) => ({ f, i })),
    [record.dataFields],
  );

  return (
    <div className="space-y-6">
      {/* Leader */}
      <div className="space-y-1.5">
        <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
          Leader (LDR)
        </Label>
        <Input
          value={record.leader}
          onChange={(e) => update((r) => (r.leader = e.target.value))}
          className="font-mono text-sm"
          spellCheck={false}
        />
      </div>

      {/* Control fields */}
      {record.controlFields.length > 0 && (
        <div className="space-y-3">
          {record.controlFields.map((cf, ci) => (
            <div key={ci} className="flex items-center gap-2">
              <Input
                value={cf.tag}
                onChange={(e) =>
                  update((r) => (r.controlFields[ci].tag = e.target.value))
                }
                className="w-16 shrink-0 text-center font-mono text-sm font-medium"
                spellCheck={false}
              />
              <Input
                value={cf.value}
                onChange={(e) =>
                  update((r) => (r.controlFields[ci].value = e.target.value))
                }
                className="flex-1 font-mono text-sm"
                spellCheck={false}
              />
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => update((r) => r.controlFields.splice(ci, 1))}
                aria-label="Delete field"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Data fields */}
      <div className="space-y-4">
        {sortedFields.map(({ f, i }) => (
          <div
            key={i}
            className="rounded-lg border border-border bg-secondary/40 p-3"
          >
            <div className="flex items-center gap-2">
              <Input
                value={f.tag}
                onChange={(e) =>
                  update((r) => (r.dataFields[i].tag = e.target.value))
                }
                className="w-16 shrink-0 bg-card text-center font-mono text-sm font-semibold"
                spellCheck={false}
                aria-label="Tag"
              />
              <Input
                value={f.ind1}
                onChange={(e) =>
                  update((r) => (r.dataFields[i].ind1 = e.target.value))
                }
                maxLength={1}
                className="w-10 shrink-0 bg-card text-center font-mono text-sm"
                aria-label="Indicator 1"
              />
              <Input
                value={f.ind2}
                onChange={(e) =>
                  update((r) => (r.dataFields[i].ind2 = e.target.value))
                }
                maxLength={1}
                className="w-10 shrink-0 bg-card text-center font-mono text-sm"
                aria-label="Indicator 2"
              />
              <div className="flex-1" />
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => update((r) => r.dataFields.splice(i, 1))}
                aria-label="Delete field"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>

            <div className="mt-3 space-y-2 pl-2">
              {f.subfields.map((sf, si) => (
                <div key={si} className="flex items-center gap-2">
                  <span className="font-mono text-sm text-accent-foreground">$</span>
                  <Input
                    value={sf.code}
                    onChange={(e) =>
                      update(
                        (r) => (r.dataFields[i].subfields[si].code = e.target.value),
                      )
                    }
                    maxLength={1}
                    className="w-10 shrink-0 bg-card text-center font-mono text-sm"
                    aria-label="Subfield code"
                  />
                  <Input
                    value={sf.value}
                    onChange={(e) =>
                      update(
                        (r) => (r.dataFields[i].subfields[si].value = e.target.value),
                      )
                    }
                    className="flex-1 bg-card text-sm"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      update((r) => r.dataFields[i].subfields.splice(si, 1))
                    }
                    aria-label="Remove subfield"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1 text-xs text-muted-foreground"
                onClick={() =>
                  update((r) =>
                    r.dataFields[i].subfields.push({ code: "a", value: "" }),
                  )
                }
              >
                <Plus className="h-3.5 w-3.5" /> Subfield
              </Button>
            </div>
          </div>
        ))}
      </div>

      <Button
        variant="outline"
        className="w-full gap-1.5"
        onClick={() =>
          update((r) =>
            r.dataFields.push({
              tag: "500",
              ind1: " ",
              ind2: " ",
              subfields: [{ code: "a", value: "" }],
            }),
          )
        }
      >
        <Plus className="h-4 w-4" /> Add field
      </Button>
    </div>
  );
}
