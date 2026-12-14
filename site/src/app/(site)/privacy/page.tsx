/**
 * Privacy page, linked from the footer. Plain Arabic, and only what the site really does:
 * keep it in step with the register form, firestore.rules and the browser storage keys.
 */
import type { Metadata } from 'next';

import { BRAND_AR } from '@/components/brand/brand';
import { ContactLinks } from '@/components/layout/contact-links';

export const metadata: Metadata = {
  title: 'الخصوصية',
  description: `إزاي ${BRAND_AR} بيتعامل مع بياناتك: إيه اللي بنحفظه، وليه، ومين بيشوفه.`,
  alternates: { canonical: '/privacy' },
};

const SECTIONS: { title: string; body: React.ReactNode }[] = [
  {
    title: 'البيانات اللي بنحفظها',
    body: (
      <ul className="list-disc space-y-2 ps-5">
        <li>
          <strong>بيانات حسابك:</strong> الاسم، ورقم الموبايل، والبريد الإلكتروني اللي كتبتهم وانت
          بتعمل الحساب.
        </li>
        <li>
          <strong>طلباتك:</strong> الموديلات والتخانات والألوان والكميات والملاحظات، والسعر وميعاد
          التسليم.
        </li>
        <li>
          <strong>حسابك المالي مع المصنع:</strong> اللي دفعته واللي باقي عليك. ده بيسجّله المصنع بس،
          وانت بتشوفه في صفحة حسابي.
        </li>
      </ul>
    ),
  },
  {
    title: 'كلمة المرور',
    body: (
      <p>
        كلمة المرور بتتحفظ متشفّرة عند خدمة الدخول بتاعة Google، ومحدش يقدر يشوفها، ولا حتى المصنع.
        وانت بتعمل الحساب، الموقع بيتأكد إن كلمة المرور مش من الكلمات اللي اتسرّبت قبل كده: بيبعت أول
        5 حروف بس من بصمة مشفّرة ليها، فكلمة المرور نفسها ما بتخرجش من جهازك.
      </p>
    ),
  },
  {
    title: 'بنستخدمها في إيه',
    body: (
      <ul className="list-disc space-y-2 ps-5">
        <li>إننا نصنّع طلبك ونسلّمه، ونكلّمك لو محتاجين نتأكد من حاجة.</li>
        <li>إننا نحسب حسابك: المدفوع والباقي.</li>
        <li>إننا نحمي الموقع من الحسابات الوهمية والاستخدام الآلي (Google reCAPTCHA).</li>
      </ul>
    ),
  },
  {
    title: 'مين بيشوفها',
    body: (
      <ul className="list-disc space-y-2 ps-5">
        <li>انت بتشوف بياناتك وطلباتك وحسابك بس، ومحدش من العملاء التانيين يقدر يشوفها.</li>
        <li>إدارة المصنع بتشوف بيانات العملاء والطلبات والحسابات.</li>
        <li>
          شاشة التصنيع بتشوف اسم العميل وتفاصيل الطلب (الموديلات والألوان والكميات والملاحظات) من
          غير أي أسعار.
        </li>
        <li>مش بنبيع بياناتك، ومش بنديها لحد يعلن بيها.</li>
      </ul>
    ),
  },
  {
    title: 'اللي بيتحفظ على جهازك',
    body: (
      <>
        <p>الموقع ما بيستخدمش كوكيز إعلانات ولا تتبّع. بيحفظ على جهازك حاجات بسيطة بس:</p>
        <ul className="mt-2 list-disc space-y-2 ps-5">
          <li>إنك مسجّل دخول، عشان ما تكتبش كلمة المرور كل مرة.</li>
          <li>السلة، لو لسه ما سجّلتش دخول.</li>
          <li>اختيارك للوضع النهاري أو الليلي.</li>
        </ul>
        <p className="mt-2">لما تسجّل خروج، الموقع بيمسح بيانات الدخول من الجهاز.</p>
      </>
    ),
  },
  {
    title: 'الحماية',
    body: (
      <p>
        الاتصال بالموقع كله مشفّر (HTTPS). وقواعد قاعدة البيانات بتمنع أي حد يقرا أو يعدّل بيانات مش
        بتاعته.
      </p>
    ),
  },
  {
    title: 'تعديل بياناتك أو مسحها',
    body: (
      <ul className="list-disc space-y-2 ps-5">
        <li>تقدر تعدّل اسمك ورقم موبايلك من صفحة حسابي.</li>
        <li>
          لو عايز تقفل حسابك وتمسح بياناتك، كلّم المصنع على الأرقام اللي تحت. الطلبات والحسابات
          المالية ممكن نحتفظ بيها الفترة اللي محتاجينها للحسابات بس.
        </li>
      </ul>
    ),
  },
  {
    title: 'للتواصل',
    body: <ContactLinks />,
  },
];

export default function PrivacyPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-10 md:px-6 md:py-14">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="font-display text-3xl font-extrabold md:text-5xl">
          <span className="metal-text">الخصوصية</span>
        </h1>
        <p className="text-ink-muted">
          الصفحة دي بتشرح إزاي {BRAND_AR} بيتعامل مع بياناتك، من غير كلام قانوني معقّد.
        </p>
      </header>
      <div className="flex flex-col gap-4">
        {SECTIONS.map((s) => (
          <article
            key={s.title}
            className="rounded-2xl border border-hairline bg-graphite-900/60 p-5 md:p-6"
          >
            <h2 className="mb-3 font-display text-lg font-bold md:text-xl">{s.title}</h2>
            <div className="leading-relaxed text-ink-muted">{s.body}</div>
          </article>
        ))}
      </div>
    </section>
  );
}
