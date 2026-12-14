/** The factory's public contact details, shown in the footer and on the privacy page. */
export const CONTACT = {
  /** Admin phone, for calls. */
  phone: '01009223001',
  /** WhatsApp number. */
  whatsapp: '01090017702',
  /** Place name, opened as a Google Maps search. */
  place: 'مصنع الفردوس لتشغيل المعادن',
} as const;

/** 010… → +2010… */
const intl = (local: string) => `20${local.replace(/^0/, '')}`;

export const telHref = (local: string) => `tel:+${intl(local)}`;
export const whatsappHref = (local: string) => `https://wa.me/${intl(local)}`;
export const mapsHref = (place: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
