import type { ResearchMode } from "@vendorgraph/shared";
import { ArrowRight, MapPin } from "lucide-react";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  Field,
  InlineAlert,
  Input,
  Kbd,
  List,
  Row,
  Section,
  SegmentedControl,
  Textarea,
} from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";

const MODES: Array<{
  value: ResearchMode;
  label: string;
  meta: string;
  summary: string;
}> = [
  {
    value: "QUICK",
    label: "Quick",
    meta: "60 cr",
    summary: "Up to 60 credits · 1 round",
  },
  {
    value: "STANDARD",
    label: "Standard",
    meta: "200 cr",
    summary: "Up to 200 credits · 2 rounds",
  },
  {
    value: "DEEP",
    label: "Deep",
    meta: "500 cr",
    summary: "Up to 500 credits · 3 rounds",
  },
];

const EXAMPLES = [
  {
    label: "Market opportunity in Jaipur",
    category: "Market",
    question: "What is the Bisleri distribution and retail landscape in Jaipur?",
    location: "Jaipur",
  },
  {
    label: "Company technology footprint",
    category: "VendorGraph",
    question: "What third-party web technology providers does razorpay.com use?",
    location: "",
  },
  {
    label: "Product pricing comparison",
    category: "Commerce",
    question: "Compare Tata Salt 1 kg prices on Blinkit, Amazon and Flipkart",
    location: "Jaipur",
  },
  {
    label: "Competitor landscape",
    category: "Competition",
    question: "Compare quick-commerce grocery delivery coverage and pricing in Jaipur",
    location: "Jaipur",
  },
  {
    label: "Emerging technology research",
    category: "Academic",
    question: "What are the latest advances in solar panel recycling methods?",
    location: "",
  },
];

export function AskPage() {
  const navigate = useNavigate();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [question, setQuestion] = useState("");
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState<ResearchMode>("QUICK");
  const [freshData, setFreshData] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );

  const submitResearch = async () => {
    if (!question.trim() || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createResearch({
        question: question.trim(),
        mode,
        location: location.trim() || undefined,
        freshData: freshData || undefined,
      });
      navigate(`/research/${res.id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({
          message:
            err instanceof Error
              ? err.message
              : "Couldn't start the research. Check the server is running.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitResearch();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void submitResearch();
    }
  };

  const selectedMode = MODES.find((m) => m.value === mode) ?? MODES[0]!;

  return (
    <div className="max-w-[820px] mx-auto pt-2 md:pt-8">
      <header>
        <div className="text-[11px] leading-4 font-mono uppercase tracking-[0.06em] text-text-3 mb-2">
          VendorGraph / Research
        </div>
        <h1 className="text-[30px] sm:text-[34px] leading-[38px] sm:leading-[42px] font-semibold text-text tracking-[-0.02em]">
          What are we looking into?
        </h1>
        <p className="text-[15px] leading-6 text-text-2 mt-2 max-w-[60ch]">
          Investigate companies, markets, products, and emerging opportunities
          through evidence-backed research.
        </p>
      </header>

      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        <Field label="Research question" htmlFor="ask-question">
          <div
            ref={(el) => {
              const ta = el?.querySelector("textarea");
              if (ta) textareaRef.current = ta;
            }}
          >
            <Textarea
              id="ask-question"
              minRows={3}
              maxRows={10}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g., What is the Bisleri distribution and retail landscape in Jaipur?"
              required
              minLength={3}
            />
          </div>
        </Field>

        {error ? (
          <InlineAlert
            tone="danger"
            message={error.message}
            code={error.code}
            onRetry={() => void submitResearch()}
          />
        ) : null}

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4 flex-1">
            <Field label="Depth" className="shrink-0">
              <SegmentedControl
                aria-label="Research depth"
                value={mode}
                onChange={setMode}
                options={MODES}
              />
            </Field>

            <Field
              label="Location (optional)"
              htmlFor="ask-location"
              className="flex-1 max-w-xs"
            >
              <div className="relative">
                <MapPin
                  className="w-4 h-4 text-text-3 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <Input
                  id="ask-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Jaipur, India"
                  className="pl-9"
                />
              </div>
            </Field>
          </div>

          <Button
            type="submit"
            variant="primary"
            loading={submitting}
            disabled={question.trim().length < 3}
            icon={<ArrowRight className="w-4 h-4" strokeWidth={1.75} />}
          >
            <span>Run research</span>
            <Kbd className="hidden sm:inline-flex bg-accent-fg/15 border-accent-fg/25 text-accent-fg">
              ⌘↵
            </Kbd>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-[12px] leading-4 font-mono text-text-3 tabular-nums">
          <div className="flex items-center gap-4">
            <span>{selectedMode.summary}</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-text-2 hover:text-text select-none">
              <input
                type="checkbox"
                checked={freshData}
                onChange={(e) => setFreshData(e.target.checked)}
                className="accent-accent rounded-sm"
              />
              <span>Fresh data</span>
            </label>
          </div>
          <span>{question.trim().length} chars</span>
        </div>
      </form>

      <Section
        title="Example research prompts"
        description="Select a prompt to populate the composer."
        divider
      >
        <List>
          {EXAMPLES.map((ex) => (
            <Row
              key={ex.label}
              onClick={() => {
                setQuestion(ex.question);
                setLocation(ex.location);
                textareaRef.current?.focus();
              }}
              trailing={
                <span className="hidden sm:inline font-mono text-[11px] text-text-3">
                  {ex.category}
                </span>
              }
            >
              <div className="min-w-0">
                <div className="text-[15px] leading-6 font-medium text-text">
                  {ex.label}
                </div>
                <div className="text-[13px] leading-5 text-text-2 truncate">
                  {ex.question}
                </div>
              </div>
            </Row>
          ))}
        </List>
      </Section>
    </div>
  );
}
