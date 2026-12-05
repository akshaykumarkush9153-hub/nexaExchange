"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Database, Download, FileJson, RotateCcw, ShieldAlert, Upload } from "lucide-react";
import { Button, Field, Input } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { restoreBackupAction, removeDemoDataAction } from "@/app/actions/settings";

const downloadClass =
  "inline-flex h-8.5 items-center justify-center gap-2 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink transition hover:border-[#c8d6cd] hover:bg-[#f8faf8]";

export function DataPanel({ demoTransactionCount }: { demoTransactionCount: number }) {
  const router = useRouter();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [json, setJson] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [restoring, setRestoring] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [removingDemo, setRemovingDemo] = useState(false);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      JSON.parse(text);
      setJson(text);
      setFileName(file.name);
      setConfirmation("");
    } catch {
      toast.error("Invalid backup file", "Choose the JSON file exported from NexaExchange.");
      setJson(null);
      setFileName("");
    }
  };

  const restore = async () => {
    if (!json) return;
    setRestoring(true);
    try {
      const result = await restoreBackupAction({ json, confirmation });
      if (!result.ok) {
        toast.error("Restore failed", result.error);
        return;
      }
      toast.success("Backup restored", result.message);
      setJson(null);
      setFileName("");
      setConfirmation("");
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setRestoring(false);
    }
  };

  const removeDemo = async () => {
    setRemovingDemo(true);
    try {
      const result = await removeDemoDataAction();
      if (!result.ok) {
        toast.error("Could not remove demo data", result.error);
        return;
      }
      toast.success(result.message ?? "Demo data removed");
      setDemoOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error", "Please try again.");
    } finally {
      setRemovingDemo(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs leading-relaxed text-ink-soft">
          Download a full copy of your business data. The JSON backup restores into any NexaExchange account;
          the SQLite file is a complete database snapshot you can keep offline.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/api/backup/json" download className={downloadClass}>
            <FileJson size={15} /> Download JSON backup
          </a>
          <a href="/api/backup/db" download className={downloadClass}>
            <Database size={15} /> Download SQLite database
          </a>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-[#f8faf8] p-3.5">
        <p className="flex items-center gap-2 text-xs font-bold text-ink">
          <Upload size={14} className="text-brand" /> Restore from JSON backup
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-mute">
          Restoring replaces all customers, transactions, cash movements and expenses in this account with the
          backup contents. Download a fresh backup first.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => pickFile(event.target.files?.[0])}
          />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={restoring}>
            <Download size={14} /> Choose backup file
          </Button>
          {fileName ? <span className="truncate text-xs font-semibold text-ink-soft">{fileName}</span> : null}
        </div>
        {json ? (
          <div className="mt-3 space-y-2.5">
            <Field
              label="Type RESTORE to confirm"
              htmlFor="restore-confirm"
              hint="This cannot be undone."
            >
              <Input
                id="restore-confirm"
                value={confirmation}
                autoComplete="off"
                placeholder="RESTORE"
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </Field>
            <Button
              variant="danger"
              size="sm"
              loading={restoring}
              disabled={confirmation.trim().toUpperCase() !== "RESTORE"}
              onClick={restore}
            >
              <RotateCcw size={14} /> Restore account data
            </Button>
          </div>
        ) : null}
      </div>

      {demoTransactionCount > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
          <p className="flex items-center gap-2 text-xs font-bold text-amber-900">
            <ShieldAlert size={14} /> Demo data
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-800">
            {demoTransactionCount > 0
              ? `${demoTransactionCount} sample transaction${demoTransactionCount === 1 ? "" : "s"} are marked as demo data. Remove them before you start recording real exchanges.`
              : "No sample transactions remain. Accounts marked with sample data can still be cleaned up here."}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3 border-amber-300 text-amber-900 hover:bg-amber-100"
            onClick={() => setDemoOpen(true)}
            disabled={demoTransactionCount === 0}
          >
            Remove demo data
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={demoOpen}
        onClose={() => setDemoOpen(false)}
        onConfirm={removeDemo}
        loading={removingDemo}
        title="Remove demo data?"
        confirmLabel="Remove demo data"
        description={`This permanently deletes ${demoTransactionCount} sample transaction${
          demoTransactionCount === 1 ? "" : "s"
        } along with their demo cash movements, expenses and customers. Your own records are kept.`}
      />
    </div>
  );
}
