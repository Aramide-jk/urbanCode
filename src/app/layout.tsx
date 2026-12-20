import type { Metadata } from "next";
import type { ReactNode } from "react";
import NextTopLoader from "nextjs-toploader";
import { StyledComponentsRegistry } from "@/components";
import { GlobalStyle } from "@/styles";
import { AppContextProvider } from "@/hooks/Context/AppContext";

export const metadata: Metadata = {
  title: "UrbanCode — Architecture · Construction · Development",
  description:
    "Integrated architecture, construction, and property development studio based in Zaria, Kaduna State, delivering considered spaces across Nigeria.",
  icons: {
    icon: "/favicon.ico",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        {process.env.NODE_ENV === "development" && (
          <script
            dangerouslySetInnerHTML={{
              __html: `
                (async () => {
                  if (!("serviceWorker" in navigator)) return;
                  const registrations = await navigator.serviceWorker.getRegistrations();
                  const owned = registrations.filter((registration) =>
                    [registration.active, registration.waiting, registration.installing].some(
                      (worker) => worker && new URL(worker.scriptURL).pathname === "/urbancode-sw.js"
                    )
                  );
                  await Promise.all(owned.map((registration) => registration.unregister()));
                  const cacheNames = await caches.keys();
                  const stale = cacheNames.filter((name) => name.startsWith("urbancode-shell-"));
                  await Promise.all(stale.map((name) => caches.delete(name)));
                  if (owned.length || stale.length) location.reload();
                })().catch(() => {});
              `,
            }}
          />
        )}
      </head>
      <body>
        <StyledComponentsRegistry>
          <GlobalStyle />
          <NextTopLoader color="#7D263B" showSpinner={false} height={3} />
          <AppContextProvider>{children}</AppContextProvider>
        </StyledComponentsRegistry>
      </body>
    </html>
  );
}
