import { useActionState, useState, useTransition } from "react";
import {
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    getAdditionalUserInfo,
    signInWithPopup,
} from "firebase/auth";
import type { AuthError } from "firebase/auth";
import { auth, googleProvider } from "@/firebase/firebase";
import { initializeDefaultCategories } from "@/services/categoryService";
import { createUserProfile } from "@/services/userService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FcGoogle } from "react-icons/fc";

interface LoginProps {
    onSuccess?: () => void;
}

export default function Login({ onSuccess }: LoginProps) {
    const [isSignUp, setIsSignUp] = useState(false);
    const [isPendingGoogle, startGoogleTransition] = useTransition();

    const getErrorMessage = (code: string) => {
        switch (code) {
            case "auth/invalid-credential":
            case "auth/user-not-found":
            case "auth/wrong-password":
                return "That email and password combination didn’t work.";
            case "auth/email-already-in-use":
                return "An account with this email already exists.";
            case "auth/weak-password":
                return "Choose a password with at least 6 characters.";
            default:
                return "We couldn’t complete that request. Please try again.";
        }
    };

    const [errorMessage, formAction, isPendingForm] = useActionState(
        async (_previousState: string | null, formData: FormData) => {
            const email = String(formData.get("email") ?? "").trim();
            const password = String(formData.get("password") ?? "");
            const firstName = String(formData.get("firstName") ?? "").trim();

            try {
                if (isSignUp) {
                    const credential = await createUserWithEmailAndPassword(auth, email, password);
                    await createUserProfile({ firstName, email });
                    await initializeDefaultCategories();
                    await credential.user.getIdToken(true);
                } else {
                    await signInWithEmailAndPassword(auth, email, password);
                }
                onSuccess?.();
                return null;
            } catch (err) {
                const authError = err as AuthError;
                return getErrorMessage(authError.code ?? "");
            }
        },
        null
    );

    const handleGoogleSignIn = () => {
        startGoogleTransition(async () => {
            try {
                const credential = await signInWithPopup(auth, googleProvider);
                if (getAdditionalUserInfo(credential)?.isNewUser) {
                    const firstName = credential.user.displayName?.trim().split(/\s+/)[0] ?? "";
                    await createUserProfile({ firstName, email: credential.user.email ?? "" });
                    await initializeDefaultCategories();
                }
                onSuccess?.();
            } catch (err) {
                const authError = err as AuthError;
                if (authError.code !== "auth/popup-closed-by-user") {
                    console.error("Google sign-in failed", authError);
                }
            }
        });
    };

    const isPending = isPendingForm || isPendingGoogle;

    return (
        <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f5f4f0] px-5 py-12 text-[#20221f]">
            <div className="pointer-events-none absolute -right-32 -top-40 h-[30rem] w-[30rem] rounded-full bg-[#d7e2d2] opacity-70 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-48 -left-40 h-[32rem] w-[32rem] rounded-full bg-[#eee1cf] opacity-70 blur-3xl" />
            <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/70 bg-white shadow-[0_32px_100px_-48px_rgba(44,51,42,0.45)] md:min-h-[630px] md:grid-cols-[1.02fr_0.98fr]">
                <section className="relative hidden flex-col justify-between overflow-hidden bg-[#263b32] p-12 text-[#f5f4ed] md:flex">
                    <div className="absolute -right-20 top-32 h-72 w-72 rounded-full border border-white/10" />
                    <div className="absolute -right-4 top-48 h-52 w-52 rounded-full border border-white/10" />
                    <div className="absolute -bottom-32 -left-24 h-80 w-80 rounded-full bg-[#82927a]/20 blur-2xl" />
                    <a href="/" className="relative flex items-center gap-3 text-sm font-semibold tracking-[0.18em]">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#d8e4d0] text-lg font-bold text-[#263b32]">d.</span>
                        DOUGHBRO
                    </a>
                    <div className="relative max-w-sm">
                        <p className="mb-5 text-xs font-semibold uppercase tracking-[0.24em] text-[#c4d2bd]">Money, with a little more meaning.</p>
                        <h1 className="text-5xl font-medium leading-[1.08] tracking-[-0.045em]">Make room for what matters.</h1>
                        <p className="mt-6 max-w-xs text-base leading-7 text-white/65">A calmer way to understand your spending and feel good about where it goes.</p>
                    </div>
                    <p className="relative text-xs tracking-wide text-white/45">Your next chapter starts with one small step.</p>
                </section>

                <section className="flex items-center justify-center px-6 py-12 sm:px-12 md:px-14">
                    <div className="w-full max-w-sm">
                        <a href="/" className="mb-12 flex items-center gap-2.5 text-xs font-semibold tracking-[0.18em] md:hidden">
                            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#263b32] text-base font-bold text-white">d.</span>
                            DOUGHBRO
                        </a>
                        <div className="mb-9">
                            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#73816f]">{isSignUp ? "A fresh start" : "Welcome back"}</p>
                            <h2 className="text-3xl font-semibold tracking-[-0.04em]">{isSignUp ? "Create your account" : "Good to see you."}</h2>
                            <p className="mt-2 text-sm leading-6 text-[#777b73]">{isSignUp ? "A clearer picture of your money is just ahead." : "Sign in to pick up where you left off."}</p>
                        </div>

                        {errorMessage && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{errorMessage}</div>}

                        <form action={formAction} className="space-y-4">
                            {isSignUp && <label className="block space-y-2 text-sm font-medium">First name<Input name="firstName" autoComplete="given-name" placeholder="Jamie" required className="h-12 rounded-xl border border-[#e7e8e2] bg-[#fbfbf9] px-4 text-sm placeholder:text-[#a3a69e] focus-visible:border-[#84977e]" /></label>}
                            <label className="block space-y-2 text-sm font-medium">Email address<Input name="email" type="email" autoComplete="email" placeholder="you@example.com" required className="h-12 rounded-xl border border-[#e7e8e2] bg-[#fbfbf9] px-4 text-sm placeholder:text-[#a3a69e] focus-visible:border-[#84977e]" /></label>
                            <label className="block space-y-2 text-sm font-medium">Password<Input name="password" type="password" autoComplete={isSignUp ? "new-password" : "current-password"} placeholder="At least 6 characters" minLength={isSignUp ? 6 : undefined} required className="h-12 rounded-xl border border-[#e7e8e2] bg-[#fbfbf9] px-4 text-sm placeholder:text-[#a3a69e] focus-visible:border-[#84977e]" /></label>
                            <Button type="submit" className="mt-2 h-12 w-full rounded-xl bg-[#263b32] text-sm font-semibold text-white hover:bg-[#344b40]" disabled={isPending}>{isPendingForm ? "Please wait…" : isSignUp ? "Create account" : "Sign in"}<span aria-hidden="true" className="ml-2">→</span></Button>
                        </form>

                        <div className="my-6 flex items-center gap-4 text-[11px] font-medium uppercase tracking-[0.12em] text-[#a0a39b]"><span className="h-px flex-1 bg-[#ecece7]" />or continue with<span className="h-px flex-1 bg-[#ecece7]" /></div>
                        <Button type="button" variant="outline" className="h-12 w-full rounded-xl border-[#e7e8e2] bg-white text-sm font-medium hover:bg-[#fafaf7]" onClick={handleGoogleSignIn} disabled={isPending}><FcGoogle className="mr-2 h-4 w-4" />{isPendingGoogle ? "Connecting…" : "Google"}</Button>

                        <p className="mt-8 text-center text-sm text-[#777b73]">{isSignUp ? "Already have an account?" : "New to DoughBro?"}{" "}<button type="button" className="font-semibold text-[#263b32] underline decoration-[#c3cdbd] underline-offset-4 hover:decoration-[#263b32]" onClick={() => setIsSignUp(!isSignUp)}>{isSignUp ? "Sign in" : "Create an account"}</button></p>
                        <p className="mt-10 text-center text-[11px] leading-5 text-[#a0a39b]">By continuing, you agree to use DoughBro to build a healthier relationship with your money.</p>
                    </div>
                </section>
            </div>
        </main>
    );
}
