export async function savePublicEnquiry(input: {
  kind: "contact" | "quotation" | "consultation";
  name: string;
  email?: string;
  phone: string;
  details: Record<string, string>;
}) {
  const response = await fetch("/api/inquiries", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, website: "" }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message || "We could not save your enquiry.");
  return result as { accepted: true; reference: string; emailSent: boolean };
}
