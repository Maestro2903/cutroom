import "./styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, Outlet, redirect, RouterProvider, lazyRouteComponent } from "@tanstack/react-router";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Check, CircleAlert } from "lucide-react";
import { Toaster } from "sonner";
import { Loader } from "./ui/load";
import { ApiError, q, queryClient, sharePassword } from "./lib/api";
import { message } from "./lib/format";
import { NoticeWatcher } from "./notices";
import { Confirm } from "./ui/confirm";
import { Wordmark } from "./ui/chrome";
import { CommandCentre } from "./ui/command";
import { Uploads } from "./ui/uploads";
import { Button, buttonClass, Field, Spinner, TooltipProvider } from "./ui";

const root = createRootRoute({
  component: () => (
    <TooltipProvider delay={350}>
      <Outlet />
      <NoticeWatcher />
      <Uploads />
      <CommandCentre />
      <Confirm />
      <Toaster icons={{ loading: <Loader size={16} now />, success: <Check size={16} className="text-added" />, error: <CircleAlert size={16} className="text-removed" /> }} theme="dark" position="top-center" offset={68} toastOptions={{ style: { background: "var(--color-pop)", border: "1px solid var(--color-line-strong)", color: "var(--color-ink)", borderRadius: 14, font: "inherit", padding: "12px 16px", gap: 10 } }} />
    </TooltipProvider>
  ),
  pendingComponent: () => <div className="grid min-h-dvh place-items-center"><Spinner /></div>,
  notFoundComponent: () => <Lost title="There's nothing here" action={<Link to="/" className={buttonClass("primary")}>Go home</Link>}>The address may be mistyped, or the page has moved.</Lost>,
  errorComponent: ({ error }) => error instanceof ApiError && error.status === 401 && location.pathname.startsWith("/s/") ? <Locked wrong={error.message} /> : (
    <Lost title={!(error instanceof ApiError && error.status === 404) ? "This didn't load" : location.pathname.startsWith("/join/") ? "This invite doesn't work" : location.pathname.startsWith("/s/") ? "This link doesn't work" : "You can't open this"} action={<Link to="/projects" className={buttonClass("primary")}>Go to projects</Link>}>
      {message(error)}
    </Lost>
  ),
});
const Lost = ({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) => (
  <main className="relative grid min-h-dvh place-items-center px-5 pb-16">
    <Link to="/" aria-label="Cutroom home" className="absolute left-6 top-5"><Wordmark size={17} /></Link>
    <div className="flex max-w-[360px] flex-col items-center text-center"><h1 className="text-[28px] leading-8">{title}</h1><p className="mb-6 mt-2 text-soft [text-wrap:balance]">{children}</p>{action}</div>
  </main>
);
function Locked({ wrong }: { wrong: string }) {
  const token = location.pathname.split("/")[2]!;
  const tried = Boolean(sharePassword(token));
  return (
    <div className="relative grid min-h-dvh place-items-center px-5">
      <span className="absolute left-6 top-5"><Wordmark size={17} /></span>
      <form className="w-full max-w-[340px]" onSubmit={(e) => { e.preventDefault(); sharePassword(token, String(new FormData(e.currentTarget).get("password"))); location.reload(); }}>
        <h1 className="mb-1 text-[28px]">This video is locked</h1>
        <p className="mb-5 text-soft">Enter the password you were sent with the link.</p>
        <Field label="Password" name="password" type="password" required autoFocus autoComplete="off" />
        {tried && <p role="alert" className="mt-2 text-removed">{wrong}</p>}
        <Button type="submit" variant="primary" className="mt-4 w-full">Open video</Button>
      </form>
    </div>
  );
}
const signedIn = async () => {
  if (!(await queryClient.ensureQueryData(q.me))) throw redirect({ to: "/login", search: { next: location.pathname } });
};
const page = { getParentRoute: () => root } as const;

const routes = [
  createRoute({ ...page, path: "/", component: lazyRouteComponent(() => import("./pages/home"), "Home") }),
  createRoute({ ...page, path: "/login", validateSearch: (s: Record<string, unknown>): { next?: string } => ({ next: typeof s.next === "string" && /^\/(?![\/\\])/.test(s.next) ? s.next : undefined }), component: lazyRouteComponent(() => import("./pages/login"), "Login") }),
  createRoute({ ...page, path: "/projects", beforeLoad: signedIn, loader: () => Promise.all([queryClient.ensureQueryData(q.projects), queryClient.ensureQueryData(q.teams)]), component: lazyRouteComponent(() => import("./pages/projects"), "Projects") }),
  createRoute({ ...page, path: "/join/$token", loader: ({ params }) => queryClient.ensureQueryData(q.invite(params.token)), component: lazyRouteComponent(() => import("./project/teams"), "Join") }),
  createRoute({ ...page, path: "/p/$id", validateSearch: (s: Record<string, unknown>): { at?: string } => ({ at: typeof s.at === "string" ? s.at.slice(0, 40) : undefined }), loader: ({ params }) => queryClient.ensureQueryData(q.project(params.id)), component: lazyRouteComponent(() => import("./pages/project"), "Project") }),
  createRoute({ ...page, path: "/v/$id", loader: ({ params }) => queryClient.ensureQueryData(q.video(params.id)), component: lazyRouteComponent(() => import("./pages/video"), "Video") }),
  createRoute({ ...page, path: "/s/$token", validateSearch: (s: Record<string, unknown>): { v?: string } => ({ v: typeof s.v === "string" ? s.v.slice(0, 40) : undefined }), loaderDeps: ({ search }) => ({ v: search.v }), loader: async ({ params, deps }) => {
    const list = await queryClient.ensureQueryData(q.sharedList(params.token));
    if (deps.v || list.items.length === 1) await queryClient.ensureQueryData(q.shared(params.token, deps.v));
  }, component: lazyRouteComponent(() => import("./pages/video"), "Shared") }),
  createRoute({ ...page, path: "/sample", component: lazyRouteComponent(() => import("./pages/sample"), "Sample") }),
  createRoute({ ...page, path: "/explore", component: lazyRouteComponent(() => import("./pages/explore"), "Explore") }),
  createRoute({ ...page, path: "/u/$handle", loader: ({ params }) => queryClient.ensureQueryData(q.profile(params.handle)), component: lazyRouteComponent(() => import("./pages/profile"), "Profile") }),
] as const;

const router = createRouter({ routeTree: root.addChildren(routes), defaultPreload: "intent", defaultPreloadStaleTime: 0,
  defaultViewTransition: { types: ({ fromLocation, pathChanged }) => (fromLocation && pathChanged ? ["page"] : false) }, scrollRestoration: true });
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

void navigator.storage?.getDirectory?.().then((d) => d.removeEntry("originals", { recursive: true })).catch(() => {});

document.getElementById("root")!.dataset.up = "1";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
