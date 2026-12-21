// Who is signed in, including while offline. Clerk confirms a sign-in only by reaching its
// servers; offline it gives up after about 30 seconds and may not know the user at all. So the
// last user Clerk confirmed is kept here, and the app opens for them from data on this device at
// once when the device is offline, or if Clerk hasn't answered within 2 seconds. That unlocks
// nothing on the server: every request there still needs a valid Clerk token.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth, useClerk } from "@clerk/react";
import { clearLocalData } from "@/lib/cache";

const KEY = "journee:lastUser";
const WAIT_MS = 2000;

type Session = {
  // Whose data to show. null: no one (still finding out, or signed out).
  userId: string | null;
  // Clerk reached its servers and confirmed this user. Only then is signing out possible, since
  // signing out needs Clerk's servers too.
  confirmed: boolean;
  // Clerk reached its servers and no one is signed in.
  signedOut: boolean;
};

const SessionContext = createContext<Session>({ userId: null, confirmed: false, signedOut: false });

const saved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function SessionProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  // Re-read on each render; isLoaded changing, or the timer below, renders again.
  const status = useClerk().status; // loading | ready | degraded | error
  const [waited, setWaited] = useState(false);
  const [lastUser, setLastUser] = useState(saved);

  useEffect(() => {
    const t = setTimeout(() => setWaited(true), WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  const reached = status === "ready";
  const clerkUser = isLoaded && isSignedIn && userId ? userId : null;

  useEffect(() => {
    if (clerkUser && reached && clerkUser !== lastUser) {
      localStorage.setItem(KEY, clerkUser);
      setLastUser(clerkUser);
    }
    // Signed out, as confirmed by Clerk's servers: by the user, or because the session ended.
    // Data already on the server goes from this device; saves still waiting to send stay, and
    // send when this user signs in again.
    if (reached && isLoaded && !isSignedIn && lastUser) {
      clearLocalData(lastUser);
      localStorage.removeItem(KEY);
      setLastUser(null);
    }
  }, [clerkUser, reached, isLoaded, isSignedIn, lastUser]);

  let session: Session;
  if (clerkUser) session = { userId: clerkUser, confirmed: reached, signedOut: false };
  else if (reached && isLoaded) session = { userId: null, confirmed: false, signedOut: true };
  // No connection at all: Clerk can't answer, so don't wait for it.
  else if (lastUser && (waited || !navigator.onLine || status === "degraded" || status === "error"))
    session = { userId: lastUser, confirmed: false, signedOut: false };
  // Offline and no one has signed in on this device: there's nothing to show but the start page.
  else if (!lastUser && (status === "degraded" || status === "error")) session = { userId: null, confirmed: false, signedOut: true };
  else session = { userId: null, confirmed: false, signedOut: false };

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
