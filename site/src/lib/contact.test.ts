import { describe, expect, it } from 'vitest';

import { CONTACT, mapsHref, telHref, whatsappHref } from './contact';

describe('contact links', () => {
  it('turns Egyptian mobile numbers into international links', () => {
    expect(telHref(CONTACT.phone)).toBe('tel:+201009223001');
    expect(whatsappHref(CONTACT.whatsapp)).toBe('https://wa.me/201090017702');
  });

  it('opens the factory as a Google Maps search', () => {
    expect(mapsHref(CONTACT.place)).toBe(
      'https://www.google.com/maps/search/?api=1&query=' +
        encodeURIComponent('مصنع الفردوس لتشغيل المعادن'),
    );
  });
});
