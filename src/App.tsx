// App.tsx
import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Outlet } from "react-router-dom";
import { Toaster } from "sonner";
import SkeletonReaction from "./components/SkeletonReaction";
import ConnectionBanner from "./components/ConnectionBanner";
import RateLimitGate from "./components/RateLimitGate";
import PageErrorBoundary from "./components/PageErrorBoundary";
import Footer from "./components/Footer";

const { BASE_URL } = import.meta.env;

const ScanQr = lazy(() => import("./pages/scanqr/ScanQr"));
const NotFound = lazy(() => import("./pages/notfound/NotFound"));
const SendLink = lazy(() => import("./pages/link/SendLink"));
const SquareReceipt = lazy(() => import("./pages/square/SquareReceipt"));
const Kiosk = lazy(() => import("./pages/kiosk/Kiosk"));
const LocationQr = lazy(() => import("./pages/kiosk/LocationQr"));

// Layout of the QR review pages (unchanged by kiosk mode).
const SiteLayout = () => (
  <>
    <ConnectionBanner />
    <RateLimitGate />
    <div className="min-h-dvh flex flex-col">
      <Suspense fallback={<SkeletonReaction />}>
        <main className="flex-1">
          <Outlet />
        </main>
        <Footer />
      </Suspense>
    </div>
  </>
);

const App = () => {
  return (
    <BrowserRouter basename={BASE_URL}>
      <Toaster position="top-center" richColors />
      <Routes>
        {/* Declared before /:slug so "kiosk" is never read as a QR slug. The
            kiosk has its own full-screen layout and handles offline/429 itself. */}
        <Route
          path="/kiosk"
          element={
            <Suspense fallback={null}>
              <Kiosk />
            </Suspense>
          }
        />
        {/* Kiosk screen with one Square store's QR code. */}
        <Route
          path="/kiosk/:locationCode"
          element={
            <PageErrorBoundary>
              <Suspense fallback={null}>
                <LocationQr />
              </Suspense>
            </PageErrorBoundary>
          }
        />
        <Route element={<SiteLayout />}>
          {/* A personal link from a send: survey, QR code or kiosk. */}
          <Route path="/l/:token" element={<SendLink />} />
          {/* The static link printed on a store's Square receipts. */}
          <Route
            path="/s/:locationCode"
            element={
              <PageErrorBoundary>
                <SquareReceipt />
              </PageErrorBoundary>
            }
          />
          <Route path="/:slug" element={<ScanQr />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export default App;
