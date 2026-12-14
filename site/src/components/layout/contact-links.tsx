import { cn } from '@/lib/cn';
import { CONTACT, mapsHref, telHref, whatsappHref } from '@/lib/contact';

const ICON = 'size-4 shrink-0';

function PhoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      className={ICON}
      aria-hidden
    >
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={ICON} aria-hidden>
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2c.2-.6.2-1.1.1-1.2l-.5-.3Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      className={ICON}
      aria-hidden
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

const LINK = 'inline-flex items-center gap-2 rounded-md hover:text-ink focus-visible:text-ink';

/** Phone, WhatsApp and the factory on Google Maps. Numbers stay left-to-right inside the Arabic text. */
export function ContactLinks({ className }: { className?: string }) {
  return (
    <ul className={cn('flex flex-col gap-2', className)}>
      <li>
        <a href={telHref(CONTACT.phone)} className={LINK}>
          <PhoneIcon />
          <span>
            تليفون الإدارة: <bdi dir="ltr">{CONTACT.phone}</bdi>
          </span>
        </a>
      </li>
      <li>
        <a
          href={whatsappHref(CONTACT.whatsapp)}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK}
        >
          <WhatsAppIcon />
          <span>
            واتساب: <bdi dir="ltr">{CONTACT.whatsapp}</bdi>
          </span>
        </a>
      </li>
      <li>
        <a
          href={mapsHref(CONTACT.place, CONTACT.address)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-start gap-2 rounded-md hover:text-ink focus-visible:text-ink"
        >
          <span className="mt-0.5">
            <PinIcon />
          </span>
          <span className="flex flex-col">
            <span>{CONTACT.place}</span>
            <span className="text-xs">{CONTACT.address} · افتح على الخريطة</span>
          </span>
        </a>
      </li>
    </ul>
  );
}
