"use client";

import { useState } from "react";
import { UserCircle2, Plus, Mic, Video, AlertCircle, Loader2 } from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn, timeAgo } from "@/lib/utils";
import { useAvatars, useToggleAvatarActive } from "@/hooks/useAvatars";
import type { Avatar, VoiceSettings } from "@/types";

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AvatarsPage() {
  const { data: avatars = [], isLoading, error } = useAvatars();

  const active   = avatars.filter((a) => a.isActive).length;
  const inactive = avatars.filter((a) => !a.isActive).length;

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div className="flex items-center justify-between">
        <Section
          title="Avatars"
          description={
            isLoading
              ? "Loading…"
              : `${avatars.length} avatars · ${active} active · ${inactive} inactive`
          }
        />
        <Button
          variant="primary"
          size="sm"
          icon={<Plus className="h-3.5 w-3.5" />}
          disabled
          title="Add avatar via Firestore console — coming soon"
        >
          Add Avatar
        </Button>
      </div>

      {/* Error */}
      {error && (
        <Card className="flex items-center gap-2 border-error/40 bg-error/5 px-4 py-3">
          <AlertCircle className="h-4 w-4 text-error flex-shrink-0" />
          <p className="text-sm text-error">
            Failed to load avatars: {error.message}
          </p>
        </Card>
      )}

      {/* Content */}
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-muted">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-sm">Loading avatars…</span>
        </div>
      ) : avatars.length === 0 ? (
        <EmptyState
          icon={<UserCircle2 className="h-6 w-6" />}
          title="No avatars configured"
          description='Add avatar documents to the "avatars" Firestore collection to get started.'
        />
      ) : (
        <div className="flex flex-col gap-3">
          {avatars.map((avatar) => (
            <AvatarCard key={avatar.id} avatar={avatar} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Avatar Card ──────────────────────────────────────────────────────────────

function AvatarCard({ avatar }: { avatar: Avatar }) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useToggleAvatarActive();

  const languages = avatar.language ?? avatar.supportedLanguages ?? [];
  const totalJobs = avatar.totalJobsCreated ?? 0;

  async function handleToggle() {
    toggle.mutate({ avatarId: avatar.id, isActive: !avatar.isActive });
  }

  return (
    <Card className="flex flex-col gap-0 p-0 overflow-hidden">
      {/* Header row */}
      <div className="flex items-center gap-4 p-4">
        {/* Avatar icon */}
        <div
          className={cn(
            "flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full",
            avatar.isActive
              ? "bg-accent/10 text-accent"
              : "bg-surface-hover text-muted"
          )}
        >
          <UserCircle2 className="h-6 w-6" />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground">{avatar.name}</span>
            {avatar.isDefault && (
              <Badge variant="info">Default</Badge>
            )}
            <Badge variant={avatar.isActive ? "success" : "default"}>
              {avatar.isActive ? "Active" : "Inactive"}
            </Badge>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            {avatar.gender && <span className="capitalize">{avatar.gender}</span>}
            {languages.length > 0 && (
              <>
                <span>·</span>
                <span>{languages.join(", ")}</span>
              </>
            )}
            {totalJobs > 0 && (
              <>
                <span>·</span>
                <span>{totalJobs} videos</span>
              </>
            )}
            {avatar.lastUsedAt && (
              <>
                <span>·</span>
                <span>Last used {timeAgo(avatar.lastUsedAt)}</span>
              </>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-shrink-0 items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "Hide" : "Details"}
          </Button>
          <Button
            variant={avatar.isActive ? "outline" : "secondary"}
            size="sm"
            loading={toggle.isPending && toggle.variables?.avatarId === avatar.id}
            onClick={handleToggle}
          >
            {avatar.isActive ? "Deactivate" : "Activate"}
          </Button>
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-surface-border bg-surface-elevated px-4 py-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Integration IDs */}
            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Integration IDs
              </p>
              <IntegrationRow
                icon={<Video className="h-3.5 w-3.5" />}
                label="HeyGen Avatar ID"
                value={avatar.heygenAvatarId}
              />
              <IntegrationRow
                icon={<Mic className="h-3.5 w-3.5" />}
                label="ElevenLabs Voice ID"
                value={avatar.elevenlabsVoiceId}
              />
              {avatar.raskVoiceId && (
                <IntegrationRow
                  icon={<Mic className="h-3.5 w-3.5" />}
                  label="Rask Voice ID"
                  value={avatar.raskVoiceId}
                />
              )}
            </div>

            {/* Voice settings */}
            <div className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Voice Settings
              </p>
              {avatar.voiceSettings ? (
                <VoiceSettingsDisplay settings={avatar.voiceSettings} />
              ) : (
                <p className="text-xs text-muted">No voice settings configured</p>
              )}
            </div>
          </div>

          {avatar.description && (
            <p className="mt-4 text-xs text-muted italic">{avatar.description}</p>
          )}
        </div>
      )}
    </Card>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function IntegrationRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-muted">{icon}</span>
      <div>
        <p className="text-[11px] font-medium text-muted">{label}</p>
        <p className="mt-0.5 font-mono text-xs text-foreground break-all">{value}</p>
      </div>
    </div>
  );
}

function VoiceSettingsDisplay({ settings }: { settings: VoiceSettings }) {
  const rows = [
    { label: "Stability",    value: settings.stability?.toFixed(2) ?? "—"         },
    { label: "Similarity",   value: settings.similarity_boost?.toFixed(2) ?? "—"  },
    { label: "Style",        value: settings.style?.toFixed(2) ?? "—"             },
    { label: "Speaker Boost", value: settings.use_speaker_boost ? "On" : "Off"    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2">
      {rows.map(({ label, value }) => (
        <div key={label} className="rounded-md bg-surface px-3 py-2">
          <p className="text-[11px] text-muted">{label}</p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">{value}</p>
        </div>
      ))}
    </div>
  );
}
