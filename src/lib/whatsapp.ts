export const URBANCODE_WHATSAPP_NUMBER = "2348034223610";

export function whatsappUrl(message: string) {
  const url = new URL(`https://wa.me/${URBANCODE_WHATSAPP_NUMBER}`);
  url.searchParams.set("text", message);
  return url.toString();
}

export function openWhatsApp(message: string) {
  window.open(whatsappUrl(message), "_blank", "noopener,noreferrer");
}
