/** Stands in for @clerk/react in tests only (see vite.config.ts, mode "e2e"). Never part of a production build. */
import type { ReactNode } from "react";

const auth = { isSignedIn: true, isLoaded: true, getToken: async () => "user:e2e" };
export const useAuth = () => auth;
export const ClerkProvider = ({ children }: { children: ReactNode }) => <>{children}</>;
export const Show = ({ when, children }: { when: string; children: ReactNode }) => (when === "signed-in" ? <>{children}</> : null);
export const RedirectToSignIn = () => null;
export const SignIn = () => <p>Sign in</p>;
export const SignUp = () => <p>Sign up</p>;
export const UserButton = () => <span>Test user</span>;
