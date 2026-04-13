"use client";

import { useState, useEffect } from "react";
import {
  Save,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { Card, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { useSettings, useUpdateSettings } from "@/hooks/useAnalytics";
import type { StudioSettings } from "@/types";

// ─── Constants ────────────────────────────────────────────────────────────────

const INTERVAL_OPTIONS = [
  { value: "15", label: "Every 15 minutes" },
  { value: "30", label: "Every 30 minutes" },
  { value: "60", label: "Every hour"       },
];

const MIN_SCORE_OPTIONS = [
  { value: "50", label: "50 — Any relevance"        },
  { value: "60", label: "60 — Moderately relevant"  },
  { value: "70", label: "70 — Highly relevant"      },
  { value: "80", label: "80 — Exam-critical only"   },
];

const API_KEY_FIELDS: {
  key: keyof StudioSettings["apiKeys"];
  label: string;
  placeholder: string;
}[] = [
  { key: "anthropic",          label: "Anthropic API Key",       placeholder: "sk-ant-…"   },
  { key: "elevenlabs",         label: "ElevenLabs API Key",      placeholder: "el_…"       },
  { key: "heygen",             label: "HeyGen API Key",          placeholder: "hg_…"       },
  { key: "heygenWebhookSecret", label: "HeyGen Webhook Secret", placeholder: "whsec_…"    },
  { key: "synclabs",           label: "Sync Labs API Key",       placeholder: "sl_…"       },
  { key: "rask",               label: "Rask.ai API Key",         placeholder: "rask_…"     },
  { key: "newsapi",            label: "NewsAPI Key",             placeholder: "newsapi_…"  },
];

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { data: settings, isLoading, error } = useSettings();
  const updateSettings = useUpdateSettings();

  // Local editable copies of each section
  const [apiKeys, setApiKeys] = useState<Partial<StudioSettings["apiKeys"]>>({});
  const [newsIngestion, setNewsIngestion] = useState<StudioSettings["newsIngestion"]>({
    intervalMin: 15,
    minScore: 70,
    autoApproveAbove: 85,
    autoApproveEnabled: false,
    maxItemsPerRun: 10,
  });
  const [cloudRun, setCloudRun] = useState<StudioSettings["cloudRun"]>({
    url: "",
    apiKey: "",
  });
  const [aws, setAws] = useState<StudioSettings["aws"]>({
    accessKeyId: "",
    secretAccessKey: "",
    region: "ap-south-1",
    bucket: "growuni-video-studio",
  });
  const [cloudfront, setCloudfront] = useState<StudioSettings["cloudfront"]>({
    distributionDomain: "",
  });

  // Populate from Firestore on first load
  useEffect(() => {
    if (!settings) return;
    if (settings.newsIngestion)  setNewsIngestion(settings.newsIngestion);
    if (settings.cloudRun)       setCloudRun(settings.cloudRun);
    if (settings.aws)            setAws(settings.aws);
    if (settings.cloudfront)     setCloudfront(settings.cloudfront);
    // API keys stay empty (never pre-fill secrets into the form)
  }, [settings]);

  // ── Save handlers ──────────────────────────────────────────────────────────

  async function saveApiKeys() {
    // Only write fields that have been touched (non-empty)
    const toSave: Partial<StudioSettings["apiKeys"]> = {};
    for (const [k, v] of Object.entries(apiKeys)) {
      if (v && (v as string).trim()) {
        (toSave as Record<string, string>)[k] = (v as string).trim();
      }
    }
    if (Object.keys(toSave).length === 0) return;
    await updateSettings.mutateAsync({ apiKeys: toSave as StudioSettings["apiKeys"] });
    setApiKeys({});
  }

  async function saveNewsSettings() {
    await updateSettings.mutateAsync({ newsIngestion });
  }

  async function saveInfraSettings() {
    await updateSettings.mutateAsync({ cloudRun, aws, cloudfront });
  }

  // ── UI ────────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Loading settings…</span>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3 max-w-xl">
        <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
        <p className="text-sm text-error">
          Failed to load settings: {error.message}.
          Check that the <code>settings/studio</code> Firestore document exists.
        </p>
      </Card>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {/* API Keys */}
      <div className="flex flex-col gap-4">
        <Section
          title="API Keys"
          description="Stored in Firestore — read by Cloud Functions at runtime"
        />

        {!settings && (
          <Card className="flex items-center gap-2 border-warning/40 bg-warning/5 px-4 py-3">
            <AlertCircle className="h-4 w-4 text-warning" />
            <p className="text-sm text-warning">
              No settings document found. Enter your API keys below to create it.
            </p>
          </Card>
        )}

        <Card className="flex flex-col gap-5">
          {API_KEY_FIELDS.map((field) => {
            const hasExisting = Boolean(
              settings?.apiKeys?.[field.key]
            );
            return (
              <ApiKeyRow
                key={field.key}
                label={field.label}
                placeholder={field.placeholder}
                hasExistingValue={hasExisting}
                value={(apiKeys[field.key] as string) ?? ""}
                onChange={(val) =>
                  setApiKeys((prev) => ({ ...prev, [field.key]: val }))
                }
              />
            );
          })}

          <div className="border-t border-surface-border pt-3 flex items-center justify-between">
            <p className="text-xs text-muted">
              Leave fields blank to keep existing values unchanged.
            </p>
            <Button
              variant="primary"
              size="sm"
              loading={updateSettings.isPending}
              onClick={saveApiKeys}
              icon={<Save className="h-3.5 w-3.5" />}
            >
              Save API Keys
            </Button>
          </div>
        </Card>
      </div>

      {/* News Ingestion */}
      <div className="flex flex-col gap-4">
        <Section
          title="News Ingestion"
          description="Controls the scheduled news fetch Cloud Function"
        />
        <Card className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                Fetch Interval
              </label>
              <Select
                value={String(newsIngestion.intervalMin)}
                onChange={(e) =>
                  setNewsIngestion((p) => ({
                    ...p,
                    intervalMin: Number(e.target.value),
                  }))
                }
                options={INTERVAL_OPTIONS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                Minimum Relevance Score
              </label>
              <Select
                value={String(newsIngestion.minScore)}
                onChange={(e) =>
                  setNewsIngestion((p) => ({
                    ...p,
                    minScore: Number(e.target.value),
                  }))
                }
                options={MIN_SCORE_OPTIONS}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                Max Items per Run
              </label>
              <Input
                type="number"
                min={1}
                max={50}
                value={newsIngestion.maxItemsPerRun}
                onChange={(e) =>
                  setNewsIngestion((p) => ({
                    ...p,
                    maxItemsPerRun: Number(e.target.value),
                  }))
                }
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                Auto-Approve Above Score
              </label>
              <Input
                type="number"
                min={50}
                max={100}
                value={newsIngestion.autoApproveAbove}
                disabled={!newsIngestion.autoApproveEnabled}
                onChange={(e) =>
                  setNewsIngestion((p) => ({
                    ...p,
                    autoApproveAbove: Number(e.target.value),
                  }))
                }
              />
            </div>
          </div>

          {/* Auto-approve toggle */}
          <div className="flex items-center justify-between rounded-lg border border-surface-border px-4 py-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                Auto-Approve High-Score Items
              </p>
              <p className="text-xs text-muted mt-0.5">
                Items scoring above the threshold skip manual review and go
                straight to production.
              </p>
            </div>
            <ToggleButton
              enabled={newsIngestion.autoApproveEnabled}
              onChange={(val) =>
                setNewsIngestion((p) => ({ ...p, autoApproveEnabled: val }))
              }
            />
          </div>

          <div className="flex justify-end border-t border-surface-border pt-3">
            <Button
              variant="primary"
              size="sm"
              loading={updateSettings.isPending}
              onClick={saveNewsSettings}
              icon={<Save className="h-3.5 w-3.5" />}
            >
              Save News Settings
            </Button>
          </div>
        </Card>
      </div>

      {/* Infrastructure */}
      <div className="flex flex-col gap-4">
        <Section
          title="Infrastructure"
          description="Cloud Run, AWS S3, and CloudFront configuration"
        />
        <Card className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="text-sm font-medium text-foreground">
                Cloud Run Service URL
              </label>
              <Input
                type="url"
                placeholder="https://growuni-post-processor-xxx-uc.a.run.app"
                value={cloudRun.url}
                onChange={(e) =>
                  setCloudRun((p) => ({ ...p, url: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="text-sm font-medium text-foreground">
                Cloud Run API Key
              </label>
              <SecretField
                value={cloudRun.apiKey}
                placeholder="Bearer token for Cloud Run"
                onChange={(val) => setCloudRun((p) => ({ ...p, apiKey: val }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                S3 Bucket
              </label>
              <Input
                value={aws.bucket}
                onChange={(e) =>
                  setAws((p) => ({ ...p, bucket: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                AWS Region
              </label>
              <Input
                value={aws.region}
                onChange={(e) =>
                  setAws((p) => ({ ...p, region: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                AWS Access Key ID
              </label>
              <Input
                value={aws.accessKeyId}
                placeholder={
                  settings?.aws?.accessKeyId ? "•••••••••••••••• (set)" : "AKIA…"
                }
                onChange={(e) =>
                  setAws((p) => ({ ...p, accessKeyId: e.target.value }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-foreground">
                AWS Secret Access Key
              </label>
              <SecretField
                value={aws.secretAccessKey}
                placeholder={
                  settings?.aws?.secretAccessKey ? "•••• (set)" : "Enter secret"
                }
                onChange={(val) =>
                  setAws((p) => ({ ...p, secretAccessKey: val }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className="text-sm font-medium text-foreground">
                CloudFront Domain
              </label>
              <Input
                placeholder="dXXXXXXXXXXXXXX.cloudfront.net"
                value={cloudfront.distributionDomain}
                onChange={(e) =>
                  setCloudfront((p) => ({
                    ...p,
                    distributionDomain: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-surface-border pt-3">
            <Button
              variant="primary"
              size="sm"
              loading={updateSettings.isPending}
              onClick={saveInfraSettings}
              icon={<Save className="h-3.5 w-3.5" />}
            >
              Save Infrastructure Settings
            </Button>
          </div>
        </Card>
      </div>

      {/* Mutation error */}
      {updateSettings.isError && (
        <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
          <p className="text-sm text-error">
            Save failed: {(updateSettings.error as Error)?.message}
          </p>
        </Card>
      )}
      {updateSettings.isSuccess && (
        <Card className="flex items-center gap-2 border-success/40 bg-success/5 px-4 py-3">
          <CheckCircle2 className="h-4 w-4 text-success flex-shrink-0" />
          <p className="text-sm text-success">Settings saved successfully.</p>
        </Card>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ApiKeyRow({
  label,
  placeholder,
  hasExistingValue,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  hasExistingValue: boolean;
  value: string;
  onChange: (val: string) => void;
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-foreground">{label}</label>
        {hasExistingValue && (
          <div className="flex items-center gap-1.5 text-xs text-success">
            <CheckCircle2 className="h-3 w-3" />
            Configured
          </div>
        )}
      </div>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          className={cn(
            "w-full h-9 rounded-lg border bg-surface px-3 pr-9 text-sm text-foreground",
            "placeholder:text-muted focus:outline-none focus:ring-1",
            "border-surface-border focus:border-accent focus:ring-accent"
          )}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            hasExistingValue ? "Enter new value to replace…" : placeholder
          }
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
        >
          {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}

function SecretField({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
}) {
  const [show, setShow] = useState(false);

  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        className={cn(
          "w-full h-9 rounded-lg border border-surface-border bg-surface px-3 pr-9",
          "text-sm text-foreground placeholder:text-muted",
          "focus:outline-none focus:ring-1 focus:border-accent focus:ring-accent"
        )}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
      >
        {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

function ToggleButton({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!enabled)}
      className={cn(
        "relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent",
        "transition-colors duration-200 ease-in-out focus:outline-none",
        enabled ? "bg-accent" : "bg-surface-hover"
      )}
      role="switch"
      aria-checked={enabled}
    >
      <span
        className={cn(
          "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow",
          "ring-0 transition duration-200 ease-in-out",
          enabled ? "translate-x-5" : "translate-x-0"
        )}
      />
    </button>
  );
}
