type Contact = { phone: string; owner: string };

// The array is authoritative; the legacy field mirrors its first contact.
export function customerContacts(customer: {
  extra_phones?: unknown;
  additional_phone?: string | null;
  additional_phone_owner?: string | null;
} | null | undefined): Contact[] {
  const contacts: Contact[] = [];
  if (Array.isArray(customer?.extra_phones)) {
    for (const value of customer.extra_phones) {
      if (!value || typeof value !== "object") continue;
      const phone = typeof value.phone === "string" ? value.phone.trim() : "";
      const owner = typeof value.owner === "string" ? value.owner.trim() : "";
      if (phone || owner) contacts.push({ phone, owner });
    }
  }
  if (contacts.length) return contacts;
  const phone = customer?.additional_phone?.trim() ?? "";
  const owner = customer?.additional_phone_owner?.trim() ?? "";
  return phone || owner ? [{ phone, owner }] : [];
}