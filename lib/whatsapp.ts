/** Opens WhatsApp with the message typed in. Without a number, WhatsApp asks who to send it to. */
export function whatsappUrl(phone: string | null | undefined, text: string) {
  const digits = (phone ?? '').replace(/\D/g, '').replace(/^0+/, '');
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`;
}
