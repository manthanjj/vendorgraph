import { Search, Settings, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  Button,
  DataTable,
  Drawer,
  EmptyState,
  EvidenceLabel,
  Field,
  IconButton,
  InlineAlert,
  Input,
  Kbd,
  List,
  PageHeader,
  ProgressSteps,
  Row,
  Section,
  SegmentedControl,
  Select,
  Skeleton,
  StatusDot,
  Textarea,
  ThemeToggle,
  Tooltip,
  useToast,
} from "../../components/ui";

const SAMPLE_ROWS = [
  { id: "sd.google_search_light", name: "Google Light Search", credits: 5, rate: "99.1%" },
  { id: "sd.bing_search", name: "Bing Search", credits: 5, rate: "98.9%" },
  { id: "sd.google_maps_search", name: "Google Maps Search", credits: 5, rate: "98.6%" },
];

export function UiShowcasePage() {
  const [mode, setMode] = useState<"quick" | "standard" | "deep">("quick");
  const [notes, setNotes] = useState("How can I start a Bisleri water distribution business in Jaipur?");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { pushToast } = useToast();

  return (
    <div className="max-w-[960px] mx-auto px-4 md:px-8 py-8">
      <PageHeader
        eyebrow="Design System"
        title="Component Showcase"
        description="All shared UI primitives rendered with CSS design tokens across light and dark themes."
        actions={
          <div className="w-56">
            <ThemeToggle />
          </div>
        }
      />

      <Section title="Buttons & Icon Buttons" description="Primary, secondary, ghost, danger, loading, and 40px icon buttons.">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Run research</Button>
          <Button variant="secondary">Export Markdown</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="danger" icon={<Trash2 className="w-4 h-4" strokeWidth={1.75} />}>
            Delete
          </Button>
          <Button variant="primary" loading>
            Running
          </Button>
          <Button variant="secondary" size="sm">
            Small
          </Button>
          <IconButton
            aria-label="Search registry"
            tooltip="Search registry"
            variant="secondary"
            icon={<Search className="w-4 h-4" strokeWidth={1.75} />}
          />
          <IconButton
            aria-label="Open settings"
            tooltip="Settings"
            icon={<Settings className="w-4 h-4" strokeWidth={1.75} />}
          />
        </div>
      </Section>

      <Section title="Form Controls" divider>
        <div className="grid gap-6 max-w-xl">
          <Field label="Research mode" hint="Arrow keys switch mode">
            <SegmentedControl
              aria-label="Research mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: "quick", label: "Quick", meta: "60 cr" },
                { value: "standard", label: "Standard", meta: "200 cr" },
                { value: "deep", label: "Deep", meta: "500 cr" },
              ]}
            />
          </Field>
          <Field label="Question" hint="Auto-grows from 3 to 10 rows">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ask a research question..."
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Location" hint="Optional city or region">
              <Input defaultValue="Jaipur, IN" />
            </Field>
            <Field label="Category" error="Please choose a valid category">
              <Select defaultValue="search">
                <option value="search">Search</option>
                <option value="local">Local</option>
                <option value="finance">Finance</option>
              </Select>
            </Field>
          </div>
        </div>
      </Section>

      <Section title="Progress & Evidence Labels" divider>
        <div className="flex flex-col gap-6">
          <ProgressSteps
            steps={[
              { id: "understand", label: "Understand", state: "done" },
              { id: "plan", label: "Plan", state: "done" },
              { id: "budget", label: "Budget", state: "done" },
              { id: "collect", label: "Collect", state: "current" },
              { id: "verify", label: "Verify", state: "upcoming" },
              { id: "report", label: "Report", state: "upcoming" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-5">
            <EvidenceLabel state="OBSERVED" />
            <EvidenceLabel state="OFFICIAL" />
            <EvidenceLabel state="CORROBORATED" />
            <EvidenceLabel state="INFERRED" />
            <EvidenceLabel state="ESTIMATED" />
            <EvidenceLabel state="FORECAST" />
            <EvidenceLabel state="UNVERIFIED" />
            <EvidenceLabel state="CONFLICTING" />
          </div>
        </div>
      </Section>

      <Section title="List & DataTable" divider>
        <div className="flex flex-col gap-8">
          <List>
            <Row
              onClick={() => setDrawerOpen(true)}
              trailing={<span className="font-mono text-[12px] text-text-3 tabular-nums">12 cr</span>}
            >
              <div className="flex items-center gap-2.5">
                <StatusDot tone="success" />
                <span className="text-[15px] text-text">Bisleri water distribution in Jaipur</span>
              </div>
            </Row>
            <Row
              onClick={() => pushToast("Row clicked", "info")}
              trailing={<span className="font-mono text-[12px] text-text-3 tabular-nums">45 cr</span>}
            >
              <div className="flex items-center gap-2.5">
                <StatusDot tone="warning" />
                <span className="text-[15px] text-text">Tata Salt 1 kg across quick commerce</span>
              </div>
            </Row>
          </List>

          <DataTable
            columns={[
              { key: "id", header: "Registry ID", render: (r) => <span className="font-mono text-[12px]">{r.id}</span> },
              { key: "name", header: "Endpoint", render: (r) => r.name },
              { key: "credits", header: "Credits", numeric: true, render: (r) => r.credits },
              { key: "rate", header: "30d Success", numeric: true, render: (r) => r.rate },
            ]}
            rows={SAMPLE_ROWS}
            getRowKey={(r) => r.id}
          />
        </div>
      </Section>

      <Section title="Feedback, Drawer, Toast & Misc" divider>
        <div className="flex flex-col gap-6">
          <InlineAlert
            tone="danger"
            message="Couldn't start the research. Check the server is running."
            code="INTERNAL_ERROR"
            onRetry={() => pushToast("Retried request", "warning")}
          />
          <EmptyState
            icon={<Search className="w-5 h-5" strokeWidth={1.75} />}
            description="No saved reports match your current filter."
            action={
              <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(true)}>
                Open Drawer
              </Button>
            }
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => setDrawerOpen(true)}>
              Open Evidence Drawer
            </Button>
            <Button
              variant="secondary"
              onClick={() => pushToast("Saved to history", "success")}
            >
              Show Toast
            </Button>
            <Tooltip content="Keyboard shortcut">
              <span>
                <Kbd>⌘ K</Kbd>
              </span>
            </Tooltip>
          </div>
          <div className="grid gap-2 max-w-md">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        </div>
      </Section>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Claim Evidence"
        subtitle="OBSERVED · 2 sources"
      >
        <div className="flex flex-col gap-4">
          <EvidenceLabel state="OBSERVED" />
          <p className="text-[15px] leading-6 text-text">
            Drawer uses <code className="font-mono text-[13px]">--surface</code>, a single soft shadow, Esc to close, and focus trapping.
          </p>
          <Button variant="primary" onClick={() => setDrawerOpen(false)}>
            Done
          </Button>
        </div>
      </Drawer>
    </div>
  );
}
