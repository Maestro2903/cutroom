import { useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useRef, useState } from "react";
import { ApiError, call, q } from "@/lib/api";
import { BRAND } from "@shared/api";
import { message } from "@/lib/format";
import { stretch, weak } from "@/lib/password";
import { useTitle } from "@/lib/title";
import { Button, Field } from "@/ui";
import { Wordmark } from "@/ui/chrome";

const SHOTS = [["island", 1.9], ["drone", 1.5], ["boat", 2.4], ["rocks", 1.7], ["dusk", 2.6], ["sea", 1.4], ["lamp", 2.2], ["island", 1.6], ["boat", 1.8]] as const;

export function Login() {
  const { next = "/projects" } = useSearch({ from: "/login" });
  const { data: config } = useQuery(q.config);
  const [busy, setBusy] = useState("");
  const [fresh, setFresh] = useState(next.startsWith("/join/"));
  const [wrong, setWrong] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useTitle(fresh ? "Create an account" : "Sign in");
  const go = async (who: string, fn: () => Promise<string>) => {
    setBusy(who);
    setWrong(null);
    try {
      location.href = await fn();
    } catch (e) {
      const code = e instanceof ApiError ? e.status : 0;
      setWrong(who !== "form" ? message(e) : code === 401 ? "That email and password don't match." : code === 422 ? "There's already an account with that email. Sign in instead." : message(e));
      setBusy("");
    }
  };
  const submit = () => {
    const data = new FormData(form.current!);
    const [name, email, password] = ["name", "email", "password"].map((k) => String(data.get(k) ?? ""));
    const bad = fresh ? weak(password!, email!) : null;
    if (bad) return setWrong(bad);
    void go("form", async () => {
      const body = { email: email!.trim(), password: await stretch(email!, password!) };
      await call("POST", fresh ? "/auth/sign-up/email" : "/auth/sign-in/email", fresh ? { ...body, name } : body);
      return next;
    });
  };
  const turn = () => {
    setFresh(!fresh);
    setWrong(null);
  };
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center overflow-hidden px-6">
      <div className="flex w-full max-w-[320px] flex-col pb-36 pt-[clamp(48px,15dvh,168px)]">
        <Link to="/" aria-label={`${BRAND} home`} className="self-center"><Wordmark size={26} /></Link>
        <h1 className="mt-9 text-center text-[28px] leading-8 tracking-[-0.025em]">{fresh ? "Create your account" : "Sign in to Cutroom"}</h1>
        <form ref={form} className="mt-8 space-y-4 [&_input]:!h-11" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {fresh && <Field label="Name" name="name" required maxLength={80} autoComplete="name" autoFocus />}
          <Field label="Email" name="email" type="email" required maxLength={200} autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoFocus={!fresh && matchMedia("(pointer: fine)").matches} />
          <div className="relative [&_input]:pr-11">
            <Field label="Password" name="password" type={shown ? "text" : "password"} required maxLength={200} autoComplete={fresh ? "new-password" : "current-password"} autoCapitalize="none" spellCheck={false} hint={fresh ? "At least 8 characters. It can't be reset yet." : undefined} />
            <button type="button" aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} onClick={() => setShown(!shown)} className="absolute right-1.5 top-[32px] grid size-8 place-items-center rounded-full text-faint transition-colors hover:text-ink">{shown ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          <div>
            <p role="alert" className="-mt-2 mb-3 min-h-[18px] text-[13px] leading-[18px] text-removed">{wrong}</p>
            <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy === "form"} disabled={Boolean(busy)}>{fresh ? "Create account" : "Sign in"}</Button>
          </div>
        </form>
        {(config?.google || config?.demo) && (
          <>
            <p className="my-4 text-center text-[13px] text-faint">or</p>
            <div className="space-y-2.5">
              {config.google && <Button size="lg" className="w-full" busy={busy === "google"} disabled={Boolean(busy)} onClick={() => void go("google", async () => (await call<{ url: string }>("POST", "/auth/sign-in/social", { provider: "google", callbackURL: next })).url)}>Continue with Google</Button>}
              {config.demo && ["editor", "reviewer"].map((who) => <Button key={who} size="lg" className="w-full" busy={busy === who} disabled={Boolean(busy)} onClick={() => void go(who, async () => { await call("POST", `/demo/${who}`); return next; })}>Use the demo {who}</Button>)}
            </div>
          </>
        )}
        <p className="mt-7 text-center text-soft">{fresh ? "Already have an account?" : "New here?"} <button type="button" onClick={turn} className="font-medium text-ink underline-offset-4 hover:underline">{fresh ? "Sign in" : "Create an account"}</button></p>
        <p className="mt-2 text-center text-soft">Just looking? <Link to="/sample" className="font-medium text-ink underline-offset-4 hover:underline">Open the sample video</Link></p>
      </div>
      <div aria-hidden className="pointer-events-none absolute bottom-0 left-1/2 -z-10 flex h-[104px] -translate-x-1/2 gap-[3px] opacity-45 [mask-image:linear-gradient(to_right,transparent,black_28%,black_72%,transparent)] max-sm:h-[72px] [@media(max-height:640px)]:hidden">
        {SHOTS.map(([name, w], i) => <span key={i} className="h-full shrink-0 rounded-t-[8px] bg-cover bg-center" style={{ aspectRatio: w, backgroundImage: `url(/sample/shot-${name}.webp)` }} />)}
      </div>
    </main>
  );
}
