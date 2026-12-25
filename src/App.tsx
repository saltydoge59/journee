import { BrowserRouter, Routes, Route, Outlet, Navigate } from "react-router-dom";
import { useEffect } from "react";
import { RedirectToSignIn, useAuth } from "@clerk/react";
import { startSync } from "@/lib/outbox";
import { keepForOffline } from "@/lib/cache";
import { SessionProvider, useSession } from "@/lib/session";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toaster";
import Navbar from "@/components/navbar/navigation-menu";
import BlurFade from "@/components/ui/blur-fade";
import LoadingState from "@/components/LoadingState";
import EmptyState from "@/components/EmptyState";
import { OfflineBanner, HomeScreenHint } from "@/components/OfflineNotice";
import { useOnline } from "@/hooks/use-online";
import type { ReactNode } from "react";
import Landing from "@/routes/Landing";
import SignInPage from "@/routes/SignInPage";
import SignUpPage from "@/routes/SignUpPage";
import Trips from "@/routes/Trips";
import Dates from "@/routes/Dates";
import Day from "@/routes/Day";
import Chat from "@/routes/Chat";

// Sends day entries saved on this device while offline, or left from an earlier visit.
function Sync() {
  const { userId } = useSession();
  const { getToken } = useAuth();
  useEffect(() => {
    if (userId) startSync(userId, () => getToken());
  }, [userId, getToken]);
  // Every trip, entry and photo, kept on this device while the app is open online.
  useEffect(() => {
    if (userId) keepForOffline(userId);
  }, [userId]);
  // Ask the browser not to clear this device's copy of the journal when storage runs low.
  useEffect(() => {
    if (userId) navigator.storage?.persist?.().catch(() => undefined);
  }, [userId]);
  return null;
}

// For pages that need the server (Ask uses the AI model on the server).
function OnlineOnly({ what, children }: { what: string; children: ReactNode }) {
  if (useOnline()) return children;
  return <EmptyState title={`${what} needs a connection. Your trips are still here to read and write.`} />;
}

// While finding out who is signed in: up to 2 seconds when Clerk can't be reached.
const Opening = () => (
  <BlurFade delay={0.15} className="h-full">
    <LoadingState label="Opening your journal" />
  </BlurFade>
);

// Signed in, or opening offline for the user last signed in here (see src/lib/session.tsx).
function ProtectedLayout() {
  const { userId, signedOut } = useSession();
  if (signedOut) return <RedirectToSignIn />;
  if (!userId) return <Opening />;
  return (
    <>
      <Sync />
      <Outlet />
    </>
  );
}

function Home() {
  const { userId, signedOut } = useSession();
  if (userId) return <Navigate to="/trips" replace />;
  return signedOut ? <Landing /> : <Opening />;
}

function SignedInNavbar() {
  if (!useSession().userId) return null;
  return (
    <>
      <Navbar />
      <OfflineBanner />
      <HomeScreenHint />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <SessionProvider>
      <BrowserRouter>
        <div className="flex h-dvh w-screen flex-col overflow-hidden">
          <SignedInNavbar />
          <div className="min-h-0 flex-1 overflow-y-auto pb-[60px] sm:pb-0">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/sign-in/*" element={<SignInPage />} />
              <Route path="/sign-up/*" element={<SignUpPage />} />
              <Route element={<ProtectedLayout />}>
                <Route path="/trips" element={<Trips />} />
                <Route path="/dates" element={<Dates />} />
                <Route path="/day" element={<Day />} />
                <Route path="/chat" element={<OnlineOnly what="Ask"><Chat /></OnlineOnly>} />
                <Route path="/chat/:id" element={<OnlineOnly what="Ask"><Chat /></OnlineOnly>} />
              </Route>
            </Routes>
          </div>
        </div>
        <Toaster />
      </BrowserRouter>
      </SessionProvider>
    </ThemeProvider>
  );
}
