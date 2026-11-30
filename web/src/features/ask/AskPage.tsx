import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, MapPin } from "lucide-react";
import type { ResearchMode } from "@vendorgraph/shared";
import { Button, ErrorBanner } from "../../components/ui";
import { api, ApiClientError } from "../../lib/api";

const MODES: Array<{
  id: ResearchMode;
  label: string;
  credits: number;
  rounds: string;
}> = [
  { id: "QUICK", label: "Quick", credits: 60, rounds: "1 round · 60 credits" },
  {
    id: "STANDARD",
    label: "Standard",
    credits: 200,
    rounds: "2 rounds · 200 credits",
  },
  { id: "DEEP", label: "Deep", credits: 500, rounds: "3 rounds · 500 credits" },
];

const EXAMPLES = [
  {
    label: "Bisleri distribution in Jaipur",
    question: "What is the Bisleri distribution and retail landscape in Jaipur?",
    location: "Jaipur",
  },
  {
    label: "Tata Salt 1 kg prices",
    question: "Compare Tata Salt 1 kg prices on Blinkit, Amazon and Flipkart",
    location: "Jaipur",
  },
  {
    label: "Razorpay web providers",
    question: "What third-party web technology providers does razorpay.com use?",
    location: "",
  },
  {
    label: "Millet snack demand in India",
    question: "Analyze consumer demand trends for millet snacks in India",
    location: "India",
  },
];

export function AskPage() {
  const navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState<ResearchMode>("STANDARD");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null,
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createResearch({
        question: question.trim(),
        mode,
        location: location.trim() || undefined,
      });
      navigate(`/research/${res.id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({
          message: err instanceof Error ? err.message : "Failed to start research",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 py-4">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold text-zinc-100">
          Ask a research question
        </h1>
        <p className="text-xs text-zinc-400">
          Evidence-graded intelligence across web search, maps, quick commerce,
          news, and market data. Unsupported questions are flagged inline.
        </p>
      </div>

      {error ? (
        <ErrorBanner code={error.code} message={error.message} />
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="border border-zinc-800 bg-zinc-900/30 rounded p-4 space-y-4"
      >
        <div>
          <label
            htmlFor="ask-question"
            className="block text-xs font-medium text-zinc-300 mb-1.5"
          >
            Research question
          </label>
          <textarea
            id="ask-question"
            rows={3}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g., What is the Bisleri distribution and retail landscape in Jaipur?"
            className="w-full bg-zinc-950 border border-zinc-800 rounded px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            required
            minLength={3}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <span className="block text-xs font-medium text-zinc-300 mb-1.5">
              Depth & budget
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-2 py-1.5 rounded border text-left transition-colors ${
                    mode === m.id
                      ? "border-indigo-500 bg-indigo-950/40 text-zinc-100"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                  }`}
                >
                  <div className="text-xs font-medium">{m.label}</div>
                  <div className="text-[10px] font-mono text-zinc-400">
                    {m.credits} cr
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="ask-location"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Location (optional)
            </label>
            <div className="relative">
              <MapPin className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
              <input
                id="ask-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Jaipur, India"
                className="w-full bg-zinc-950 border border-zinc-800 rounded pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80">
          <span className="text-[11px] font-mono text-zinc-400">
            {MODES.find((m) => m.id === mode)?.rounds}
          </span>
          <Button type="submit" disabled={submitting || question.trim().length < 3}>
            {submitting ? "Starting..." : "Run research"}
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </form>

      <div className="space-y-2">
        <div className="text-xs font-medium text-zinc-400">
          Example questions
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              onClick={() => {
                setQuestion(ex.question);
                setLocation(ex.location);
              }}
              className="text-left border border-zinc-800 bg-zinc-900/20 hover:bg-zinc-900/60 hover:border-zinc-700 rounded p-2.5 transition-colors"
            >
              <div className="text-xs font-medium text-zinc-200">
                {ex.label}
              </div>
              <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                {ex.question}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
