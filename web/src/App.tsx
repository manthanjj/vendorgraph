import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { Skeleton, ToastProvider } from "./components/ui";
import { AskPage } from "./features/ask/AskPage";

const ResearchPage = lazy(() =>
  import("./features/research/ResearchPage").then((m) => ({
    default: m.ResearchPage,
  })),
);
const HistoryPage = lazy(() =>
  import("./features/history/HistoryPage").then((m) => ({
    default: m.HistoryPage,
  })),
);
const IntegrationsPage = lazy(() =>
  import("./features/integrations/IntegrationsPage").then((m) => ({
    default: m.IntegrationsPage,
  })),
);
const SettingsPage = lazy(() =>
  import("./features/settings/SettingsPage").then((m) => ({
    default: m.SettingsPage,
  })),
);
const VendorGraphPage = lazy(() =>
  import("./features/vendorgraph/VendorGraphPage").then((m) => ({
    default: m.VendorGraphPage,
  })),
);
const GraphPage = lazy(() =>
  import("./features/vendorgraph/GraphPage").then((m) => ({
    default: m.GraphPage,
  })),
);
const UiShowcasePage = lazy(() =>
  import("./features/dev/UiShowcasePage").then((m) => ({
    default: m.UiShowcasePage,
  })),
);

function RouteFallback() {
  return (
    <div className="max-w-[960px] mx-auto space-y-6 pt-4">
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-4 w-96" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <AppShell>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<AskPage />} />
              <Route path="/research/:id" element={<ResearchPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/vendorgraph" element={<VendorGraphPage />} />
              <Route path="/vendorgraph/graph" element={<GraphPage />} />
              <Route path="/integrations" element={<IntegrationsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/dev/ui" element={<UiShowcasePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AppShell>
      </BrowserRouter>
    </ToastProvider>
  );
}
