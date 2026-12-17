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
