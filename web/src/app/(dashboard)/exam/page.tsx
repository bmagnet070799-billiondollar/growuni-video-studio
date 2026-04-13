"use client";

import Link from "next/link";
import { PlusCircle, GraduationCap } from "lucide-react";
import { Card, EmptyState, Section } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { cn, getStatusDisplay } from "@/lib/utils";
import type { JobStatus, ExamCategory } from "@/types";

interface MockExamJob {
  id: string;
  topic: string;
  examCategory: ExamCategory;
  subjectCategory: string;
  status: JobStatus;
  durationSec: number;
  createdAt: string;
}

const MOCK_EXAM_JOBS: MockExamJob[] = [
  {
    id: "e1",
    topic: "Article 370 — Constitutional Analysis",
    examCategory: "UPSC",
    subjectCategory: "Polity",
    status: "READY_TO_DOWNLOAD",
    durationSec: 240,
    createdAt: "2 hours ago",
  },
  {
    id: "e2",
    topic: "Fundamental Rights — Articles 12 to 35",
    examCategory: "UPSC",
    subjectCategory: "Polity",
    status: "QC_PENDING",
    durationSec: 300,
    createdAt: "4 hours ago",
  },
  {
    id: "e3",
    topic: "Indian Ocean: Strategic Importance",
    examCategory: "UPSC",
    subjectCategory: "Geography",
    status: "LIPSYNC_PENDING",
    durationSec: 180,
    createdAt: "6 hours ago",
  },
  {
    id: "e4",
    topic: "Newton's Laws of Motion — JEE Level",
    examCategory: "JEE",
    subjectCategory: "Physics",
    status: "PUBLISHED",
    durationSec: 240,
    createdAt: "Yesterday",
  },
  {
    id: "e5",
    topic: "Cell Biology — Mitosis vs Meiosis",
    examCategory: "NEET",
    subjectCategory: "Biology",
    status: "FAILED",
    durationSec: 300,
    createdAt: "Yesterday",
  },
];

export default function ExamPage() {
  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <div className="flex items-center justify-between">
        <Section
          title="Exam Videos"
          description={`${MOCK_EXAM_JOBS.length} exam videos in production or completed`}
        />
        <Link href="/exam/new">
          <Button
            variant="primary"
            size="sm"
            icon={<PlusCircle className="h-3.5 w-3.5" />}
          >
            New Exam Video
          </Button>
        </Link>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-4 gap-3">
        {(
          [
            { label: "Total", count: 5, color: "text-foreground" },
            { label: "In Production", count: 2, color: "text-warning" },
            { label: "Ready", count: 1, color: "text-success" },
            { label: "Published", count: 1, color: "text-accent" },
          ] as const
        ).map(({ label, count, color }) => (
          <Card key={label} className="flex flex-col items-center py-3">
            <span className={cn("text-2xl font-bold", color)}>{count}</span>
            <span className="text-xs text-muted">{label}</span>
          </Card>
        ))}
      </div>

      {/* List */}
      {MOCK_EXAM_JOBS.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="h-6 w-6" />}
          title="No exam videos yet"
          description="Create your first exam video to get started."
          action={
            <Link href="/exam/new">
              <Button variant="primary" size="sm">
                New Exam Video
              </Button>
            </Link>
          }
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-border">
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">Topic</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">Exam</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">Duration</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted">Status</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {MOCK_EXAM_JOBS.map((job) => {
                const { label, variant } = getStatusDisplay(job.status);
                return (
                  <tr key={job.id} className="hover:bg-surface-elevated transition-colors">
                    <td className="px-4 py-3">
                      <div>
                        <p className="font-medium text-foreground">{job.topic}</p>
                        <p className="text-xs text-muted">{job.subjectCategory}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="info">{job.examCategory}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted">
                      {Math.round(job.durationSec / 60)} min
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={variant} dot>{label}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-muted">
                      {job.createdAt}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
