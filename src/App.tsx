import { BrowserRouter, Routes, Route, Outlet, Navigate } from "react-router-dom";
import { useEffect } from "react";
import { Show, RedirectToSignIn, useAuth } from "@clerk/react";
import { startSync } from "@/lib/outbox";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/toaster";
import Navbar from "@/components/navbar/navigation-menu";
import Landing from "@/routes/Landing";
import SignInPage from "@/routes/SignInPage";
import SignUpPage from "@/routes/SignUpPage";
import Trips from "@/routes/Trips";
import Dates from "@/routes/Dates";
import Day from "@/routes/Day";
import Chat from "@/routes/Chat";

// Sends day entries saved on this device while offline, or left from an earlier visit.
function Sync() {
  const { userId, getToken } = useAuth();
  useEffect(() => {
    if (userId) startSync(userId, () => getToken());
  }, [userId, getToken]);
  return null;
}

function ProtectedLayout() {
  return (
    <Show when="signed-in" fallback={<RedirectToSignIn />}>
      <Sync />
      <Outlet />
    </Show>
  );
}

export default function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <BrowserRouter>
        <div className="flex h-dvh w-screen flex-col overflow-hidden">
          <Show when="signed-in">
            <Navbar />
          </Show>
          <div className="min-h-0 flex-1 overflow-y-auto pb-[60px] sm:pb-0">
            <Routes>
              <Route
                path="/"
                element={
                  <Show when="signed-in" fallback={<Landing />}>
                    <Navigate to="/trips" replace />
                  </Show>
                }
              />
              <Route path="/sign-in/*" element={<SignInPage />} />
              <Route path="/sign-up/*" element={<SignUpPage />} />
              <Route element={<ProtectedLayout />}>
                <Route path="/trips" element={<Trips />} />
                <Route path="/dates" element={<Dates />} />
                <Route path="/day" element={<Day />} />
                <Route path="/chat" element={<Chat />} />
                <Route path="/chat/:id" element={<Chat />} />
              </Route>
            </Routes>
          </div>
        </div>
        <Toaster />
      </BrowserRouter>
    </ThemeProvider>
  );
}
