import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { AskPage } from "./features/ask/AskPage";
import { HistoryPage } from "./features/history/HistoryPage";
import { IntegrationsPage } from "./features/integrations/IntegrationsPage";
import { ResearchPage } from "./features/research/ResearchPage";
import { SettingsPage } from "./features/settings/SettingsPage";
import { GraphPage } from "./features/vendorgraph/GraphPage";
import { VendorGraphPage } from "./features/vendorgraph/VendorGraphPage";

export function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Routes>
          <Route path="/" element={<AskPage />} />
          <Route path="/research/:id" element={<ResearchPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/vendorgraph" element={<VendorGraphPage />} />
          <Route path="/vendorgraph/graph" element={<GraphPage />} />
          <Route path="/integrations" element={<IntegrationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </BrowserRouter>
  );
}
