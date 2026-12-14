/** The factory's public contact details, shown in the footer and on the privacy page. */
export const CONTACT = {
  /** Admin phone, for calls. */
  phone: '01009223001',
  /** WhatsApp number. */
  whatsapp: '01090017702',
  /** The factory's name and address as Google Maps lists them. */
  place: 'مصنع الفردوس لتشغيل المعادن',
  address: 'ميت حلفا، مركز قليوب، محافظة القليوبية',
} as const;

/** 010… → +2010… */
const intl = (local: string) => `20${local.replace(/^0/, '')}`;

export const telHref = (local: string) => `tel:+${intl(local)}`;
export const whatsappHref = (local: string) => `https://wa.me/${intl(local)}`;
/** Name + address: Google Maps opens the factory's own listing (checked by hand), not a list of results. */
export const mapsHref = (place: string, address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place}، ${address}`)}`;
