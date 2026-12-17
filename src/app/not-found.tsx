import Link from "next/link";
import { PublicNav, PublicFooter } from "@/layouts";
import { Button } from "@/components";

export default function NotFound() {
  return (
    <div>
      <PublicNav />
      <div
        style={{
          minHeight: "60vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "40px 20px",
        }}
      >
        <span
          style={{
            fontSize: "12px",
            letterSpacing: "0.2em",
            textTransform: "uppercase",
            color: "var(--uc-wine)",
            fontWeight: 700,
          }}
        >
          404 · Page Not Found
        </span>
        <h1 style={{ fontSize: "38px", margin: "12px 0 16px" }}>The space you are looking for does not exist.</h1>
        <p style={{ color: "var(--uc-grey)", maxWidth: "460px", marginBottom: "24px" }}>
          The page or project may have been moved or archived. Please return to our portfolio or homepage.
        </p>
        <Link href="/">
          <Button variant="primary">Return to UrbanCode Home</Button>
        </Link>
      </div>
      <PublicFooter />
    </div>
  );
}
