import { BrowserRouter, Routes, Route } from "react-router-dom";
import { lazy, Suspense } from "react";
import { OscalProvider } from "./context/OscalContext";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import Layout from "./components/Layout";
import AnalyticsPageTracker from "./components/AnalyticsPageTracker";
import { getOscalMountBase } from "./utils/basePath";

const HomePage = lazy(() => import("./pages/HomePage"));
const CatalogPage = lazy(() => import("./pages/CatalogPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const ComponentDefinitionPage = lazy(() => import("./pages/ComponentDefinitionPage"));
const SspPage = lazy(() => import("./pages/SspPage"));
const AssessmentPlanPage = lazy(() => import("./pages/AssessmentPlanPage"));
const AssessmentResultsPage = lazy(() => import("./pages/AssessmentResultsPage"));
const PoamPage = lazy(() => import("./pages/PoamPage"));
const HowItWorksPage = lazy(() => import("./pages/HowItWorksPage"));
const DocsSspPage = lazy(() => import("./pages/DocsSspPage"));
const PrivacyPolicyPage = lazy(() => import("./pages/PrivacyPolicyPage"));

export default function App() {
  const basename = getOscalMountBase() || undefined;
  return (
    <ThemeProvider>
    <AuthProvider>
    <OscalProvider>
    <BrowserRouter basename={basename}>
      <AnalyticsPageTracker />
      <Suspense fallback={<div role="status" className="page-loading">Loading page…</div>}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="catalog" element={<CatalogPage />} />
            <Route path="catalogs" element={<CatalogPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="profiles" element={<ProfilePage />} />
            <Route path="component-definition" element={<ComponentDefinitionPage />} />
            <Route path="component-definitions" element={<ComponentDefinitionPage />} />
            <Route path="ssp" element={<SspPage />} />
            <Route path="system-security-plans" element={<SspPage />} />
            <Route path="assessment-plan" element={<AssessmentPlanPage />} />
            <Route path="assessment-plans" element={<AssessmentPlanPage />} />
            <Route path="assessment-results" element={<AssessmentResultsPage />} />
            <Route path="poam" element={<PoamPage />} />
            <Route path="plans-of-action-and-milestones" element={<PoamPage />} />
            <Route path="how-it-works" element={<HowItWorksPage />} />
            <Route path="docs" element={<HowItWorksPage />} />
            <Route path="docs/ssp" element={<DocsSspPage />} />
            <Route path="privacy" element={<PrivacyPolicyPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
    </OscalProvider>
    </AuthProvider>
    </ThemeProvider>
  );
}
