import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { generateMarcRecord, type MarcRecord } from "@/lib/marc.functions";
import {
  downloadMrc,
  downloadMrcBatch,
  formatMarcDisplay,
  suggestFilename,
} from "@/lib/marc-builder";
import { MarcEditor } from "@/components/MarcEditor";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import {
  BookMarked,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
});

interface Upload {
  dataUrl: string;
  name: string;
}

type Status = "idle" | "pending" | "done" | "error";

interface BookEntry {
  id: string;
  front: Upload | null;
  back: Upload | null;
  status: Status;
  error?: string;
  record?: MarcRecord;
}

function newEntry(): BookEntry {
  return {
    id: crypto.randomUUID(),
    front: null,
    back: null,
    status: "idle",
  };
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function Dropzone({
  label,
  hint,
  upload,
  onSet,
  onClear,
}: {
  label: string;
  hint: string;
  upload: Upload | null;
  onSet: (u: Upload) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const handleFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        toast.error("Please choose an image file.");
        return;
      }
      const dataUrl = await readFile(file);
      onSet({ dataUrl, name: file.name });
    },
    [onSet],
  );

  return (
    <div className="flex flex-col">
      <span className="mb-2 text-sm font-medium text-foreground">{label}</span>
      {upload ? (
        <div className="group relative overflow-hidden rounded-xl border border-border bg-card">
          <img
            src={upload.dataUrl}
            alt={label}
            className="h-44 w-full object-contain bg-muted/40"
          />
          <button
            onClick={onClear}
            className="absolute right-2 top-2 rounded-full bg-background/80 p-1.5 text-foreground shadow-sm backdrop-blur transition hover:bg-background"
            aria-label="Remove image"
          >
            <X className="h-4 w-4" />
          </button>
          <p className="truncate border-t border-border px-3 py-2 text-xs text-muted-foreground">
            {upload.name}
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`flex h-44 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 text-center transition ${
            drag
              ? "border-primary bg-primary/5"
              : "border-border bg-card hover:border-primary/60 hover:bg-secondary/40"
          }`}
        >
          <ImagePlus className="h-7 w-7 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">
            Click or drop an image
          </span>
          <span className="text-xs text-muted-foreground">{hint}</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}

function StatusBadge({ status }: { status: Status }) {
  if (status === "pending")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
        <Loader2 className="h-3 w-3 animate-spin" /> Cataloging…
      </span>
    );
  if (status === "done")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
        <CheckCircle2 className="h-3 w-3" /> Done
      </span>
    );
  if (status === "error")
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive">
        <X className="h-3 w-3" /> Failed
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
      Not generated
    </span>
  );
}

function Index() {
  const [books, setBooks] = useState<BookEntry[]>([newEntry()]);
  const [running, setRunning] = useState(false);

  const generate = useServerFn(generateMarcRecord);

  const patch = (id: string, changes: Partial<BookEntry>) =>
    setBooks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...changes } : b)),
    );

  const addBook = () => setBooks((prev) => [...prev, newEntry()]);
  const removeBook = (id: string) =>
    setBooks((prev) => (prev.length === 1 ? prev : prev.filter((b) => b.id !== id)));

  const readyBooks = books.filter((b) => b.front);
  const completed = books.filter((b) => b.status === "done" && b.record);

  const handleGenerateAll = async () => {
    const targets = books.filter((b) => b.front);
    if (targets.length === 0) {
      toast.error("Add at least one front cover to generate.");
      return;
    }
    setRunning(true);
    // Mark all queued targets as pending up front.
    setBooks((prev) =>
      prev.map((b) =>
        b.front ? { ...b, status: "pending", error: undefined } : b,
      ),
    );

    let ok = 0;
    let failed = 0;
    // Process sequentially to stay within AI rate limits.
    for (const book of targets) {
      try {
        const result = await generate({
          data: { frontImage: book.front!.dataUrl, backImage: book.back?.dataUrl },
        });
        patch(book.id, { status: "done", record: result });
        ok++;
      } catch (err) {
        patch(book.id, {
          status: "error",
          error: err instanceof Error ? err.message : "Something went wrong.",
        });
        failed++;
      }
    }

    setRunning(false);
    if (failed === 0) toast.success(`Generated ${ok} MARC record${ok === 1 ? "" : "s"}.`);
    else toast.warning(`Generated ${ok}, ${failed} failed. Review below.`);
  };

  const downloadAll = () => {
    const recs = completed.map((b) => b.record!);
    if (recs.length === 0) return;
    downloadMrcBatch(recs, `covercat-batch-${recs.length}-records.mrc`);
  };

  return (
    <div className="min-h-screen bg-background">
      <Toaster richColors position="top-center" />

      {/* Header */}
      <header className="border-b border-border bg-card/60">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <BookMarked className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl leading-none tracking-tight">CoverCat</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Book covers → MARC 21 records
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {/* Hero */}
        <section className="mb-8 max-w-2xl">
          <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Batch-catalog books from their covers.
          </h2>
          <p className="mt-3 text-base text-muted-foreground">
            Add one cover pair per book, then generate complete, RDA-compliant
            MARC 21 records for the whole batch in one run — each fully editable
            and downloadable as a{" "}
            <code className="font-mono text-sm">.mrc</code> file for your ILS.
          </p>
        </section>

        {/* Batch action bar */}
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card/60 p-4">
          <div className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{books.length}</span>{" "}
            book{books.length === 1 ? "" : "s"} in batch •{" "}
            <span className="font-medium text-foreground">{readyBooks.length}</span>{" "}
            ready •{" "}
            <span className="font-medium text-foreground">{completed.length}</span>{" "}
            generated
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" onClick={addBook} disabled={running} className="gap-2">
              <Plus className="h-4 w-4" />
              Add book
            </Button>
            {completed.length > 0 && (
              <Button variant="outline" onClick={downloadAll} className="gap-2">
                <Download className="h-4 w-4" />
                Download all ({completed.length})
              </Button>
            )}
            <Button
              onClick={handleGenerateAll}
              disabled={running || readyBooks.length === 0}
              className="gap-2"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Cataloging…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate all ({readyBooks.length})
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Book entries */}
        <div className="space-y-6">
          {books.map((book, idx) => (
            <Card key={book.id} className="p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-foreground">
                    {idx + 1}
                  </span>
                  <StatusBadge status={book.status} />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeBook(book.id)}
                  disabled={running || books.length === 1}
                  className="gap-1.5 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Remove
                </Button>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <Dropzone
                  label="Front cover"
                  hint="Title, author, series"
                  upload={book.front}
                  onSet={(u) => patch(book.id, { front: u })}
                  onClear={() => patch(book.id, { front: null })}
                />
                <Dropzone
                  label="Back cover (optional)"
                  hint="Blurb, ISBN, publisher"
                  upload={book.back}
                  onSet={(u) => patch(book.id, { back: u })}
                  onClear={() => patch(book.id, { back: null })}
                />
              </div>

              {book.status === "error" && (
                <p className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
                  {book.error}
                </p>
              )}

              {book.status === "done" && book.record && (
                <div className="mt-6 border-t border-border pt-6">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <h3 className="text-lg">MARC 21 record</h3>
                    <Button
                      onClick={() =>
                        downloadMrc(book.record!, suggestFilename(book.record!))
                      }
                      className="gap-2"
                    >
                      <Download className="h-4 w-4" />
                      Download .mrc
                    </Button>
                  </div>

                  <MarcEditor
                    record={book.record}
                    onChange={(r) => patch(book.id, { record: r })}
                  />

                  <div className="mt-6">
                    <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Preview
                    </h4>
                    <pre className="overflow-x-auto rounded-lg border border-border bg-secondary/40 p-4 font-mono text-xs leading-relaxed text-foreground">
                      {formatMarcDisplay(book.record)}
                    </pre>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>

        {/* How the whole app works */}
        <section className="mt-12 rounded-xl border border-border bg-card/60 p-6">
          <h2 className="text-lg font-semibold text-foreground">
            How CoverCat works
          </h2>
          <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li>
              <span className="font-medium text-foreground">1. Upload cover images.</span>{" "}
              Add the front cover (required) and back cover (optional) for each
              book. The front is the primary source for title, author, series, and
              design; the back helps with ISBN, publisher, price, and a summary
              blurb. Images are read locally in your browser and sent to the
              server as data URLs.
            </li>
            <li>
              <span className="font-medium text-foreground">2. AI vision cataloger reads the covers.</span>{" "}
              An AI model trained on bibliographic cataloging inspects the images,
              extracts visible metadata, and maps it to MARC 21 fields — title,
              author, publisher, publication date, physical description, ISBN,
              subject headings, and notes.
            </li>
            <li>
              <span className="font-medium text-foreground">3. Build a full MARC 21 record.</span>{" "}
              The app assembles a standards-aware record with a 24-character
              Leader, control fields like 008, and RDA/AACR2-style data fields
              (245, 100, 264, 300, 336/337/338, 650, etc.). Subfields and ISBD
              punctuation are applied automatically where they can be justified
              from the images.
            </li>
            <li>
              <span className="font-medium text-foreground">4. Review and edit.</span>{" "}
              The generated record appears as an editable MARC table. You can
              change any tag, indicator, or subfield, and the live preview and
              downloaded file update immediately.
            </li>
            <li>
              <span className="font-medium text-foreground">5. Export as a .mrc file.</span>{" "}
              Download one record at a time, or batch-download every completed
              record as a single concatenated{" "}
              <code className="font-mono text-xs">.mrc</code> file ready to import
              into your ILS (Koha, Sierra, Polaris, etc.).
            </li>
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">
            No account is needed and nothing is saved — each session is a
            one-off cataloging run. AI-generated records are a starting point,
            so always verify the output against the physical book before adding
            it to your catalog.
          </p>
        </section>

        {/* How batch processing works */}
        <section className="mt-12 rounded-xl border border-border bg-card/60 p-6">
          <h2 className="text-lg font-semibold text-foreground">
            How batch processing works
          </h2>
          <ol className="mt-4 space-y-3 text-sm text-muted-foreground">
            <li>
              <span className="font-medium text-foreground">1. Build your batch.</span>{" "}
              Each numbered card is one book. Upload its front cover (required)
              and back cover (optional). Use{" "}
              <span className="font-medium text-foreground">Add book</span> to
              queue as many titles as you like, and{" "}
              <span className="font-medium text-foreground">Remove</span> to drop
              any card you don't need.
            </li>
            <li>
              <span className="font-medium text-foreground">2. Generate all at once.</span>{" "}
              <span className="font-medium text-foreground">Generate all</span>{" "}
              sends every book that has a front cover to the AI cataloger. Records
              are processed <span className="font-medium text-foreground">one
              at a time</span> in order — this keeps each request accurate and
              stays within AI rate limits. Each card shows its own live status
              (Cataloging → Done or Failed), so you can watch progress as the run
              proceeds.
            </li>
            <li>
              <span className="font-medium text-foreground">3. Review and edit per book.</span>{" "}
              A completed card expands into its full MARC editor and a live
              preview. Edits are independent per record, so you can fine-tune one
              title without affecting the others.
            </li>
            <li>
              <span className="font-medium text-foreground">4. Export.</span>{" "}
              Download any single record with{" "}
              <span className="font-medium text-foreground">Download .mrc</span>,
              or grab the entire batch as one concatenated{" "}
              <code className="font-mono text-xs">.mrc</code> file with{" "}
              <span className="font-medium text-foreground">Download all</span> —
              standard MARC files hold many records back-to-back, so a single
              import loads the whole batch into your ILS.
            </li>
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">
            If a book fails (blurry image, rate limit, or exhausted credits), only
            that card is marked as failed — the rest still complete. Fix the
            image or wait a moment, then run{" "}
            <span className="font-medium text-foreground">Generate all</span>{" "}
            again to reprocess.
          </p>
        </section>
      </main>

      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        AI-generated records are a starting point — always review against the
        book before importing.
      </footer>
    </div>
  );
}
