import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet, Link, createRootRouteWithContext, useRouter, HeadContent, Scripts,
} from "@tanstack/react-router";
import appCss from "../styles.css?url";
import { AuthProvider } from "@/lib/auth";
import { Toaster } from "@/components/ui/sonner";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold">404</h1>
        <p className="mt-4 text-muted-foreground">Страница не найдена</p>
        <Link to="/" className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">На главную</Link>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void; info?: unknown }) {
  const router = useRouter();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Что-то пошло не так</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
        <button
          onClick={() => { router.invalidate(); reset(); }}
          className="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >Повторить</button>
      </div>
    </div>
  );
}

const assetRecoveryScript = `(() => {
  const retryParam = "_asset_retry";
  const isAssetFailure = (value) => String(value && (value.message || value.reason || value) || "").includes("dynamically imported module") || String(value && (value.message || value.reason || value) || "").includes("/assets/");
  const retry = () => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has(retryParam)) return;
      url.searchParams.set(retryParam, Date.now().toString());
      window.location.replace(url.toString());
    } catch {}
  };
  window.addEventListener("unhandledrejection", (event) => {
    if (isAssetFailure(event.reason)) retry();
  });
  window.addEventListener("error", (event) => {
    const target = event.target;
    const url = target && (target.src || target.href);
    if (typeof url === "string" && url.includes("/assets/")) retry();
  }, true);
  window.addEventListener("load", () => {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has(retryParam)) return;
      url.searchParams.delete(retryParam);
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch {}
  }, { once: true });
})();`;

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Велдос — учёт аренды, склада и ремонтов" },
      { name: "description", content: "Система учёта проката электровелосипедов: аренда, склад, ремонты, финансы." },
      { property: "og:title", content: "Велдос — учёт аренды, склада и ремонтов" },
      { name: "twitter:title", content: "Велдос — учёт аренды, склада и ремонтов" },
      { property: "og:description", content: "Система учёта проката электровелосипедов: аренда, склад, ремонты, финансы." },
      { name: "twitter:description", content: "Система учёта проката электровелосипедов: аренда, склад, ремонты, финансы." },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/c1377b39-89d3-4f07-a3a7-c4ceaede6ed9/id-preview-2ecf296e--f2b74039-e756-4910-a581-4192bbd074f7.lovable.app-1779230739937.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/c1377b39-89d3-4f07-a3a7-c4ceaede6ed9/id-preview-2ecf296e--f2b74039-e756-4910-a581-4192bbd074f7.lovable.app-1779230739937.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: (props: any) => <ErrorComponent error={props.error} reset={props.reset} />,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <head><HeadContent /></head>
      <body>{children}<script dangerouslySetInnerHTML={{ __html: assetRecoveryScript }} /><Scripts /></body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Outlet />
        <Toaster richColors position="top-right" />
      </AuthProvider>
    </QueryClientProvider>
  );
}
