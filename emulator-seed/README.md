# Emulator seed (local development only)

البيانات دي للـ Firebase Emulators بس. السكريبت بيرفض يشتغل لو الـ emulators مش شغالة، أو لو المشروع مش `demo-*`، فمستحيل يكتب على المشروع الحقيقي.

## التشغيل

```powershell
# Terminal 1: الـ emulators (Firestore محتاج Java 21 أو أحدث)
npm run emulators

# Terminal 2: البيانات التجريبية
npm run seed
```

## الملفات

| الملف | المحتوى |
|:--|:--|
| `accounts.json` | 4 حسابات تجريبية: مدير، وعامل، وعميل موثّق (`seed-alice`)، وعميل غير موثّق (`seed-bob`). كلمات المرور اتولدت عشوائياً، وصالحة على الـ emulator بس |
| `catalog.json` | موديلين ("طوله ساقط" و "مدوّرة كلاسيك") بتخانات، وألوان، ومنها ألوان مميزة بزيادة سعر. نفس الملف ينفع يتستورد بـ `npm run import-catalog` |

السكريبت كمان بيعمل عرض خصم وباكدج، وإعدادات التسليم (`settings/delivery`)، وعداد أرقام الطلبات.

## الصور

الصور التجريبية بتبدأ بـ `local/`، يعني `local/tolo-saqet/base`. الموقع بيعرضها من `site/public/demo/` بدل Cloudinary. ده بيخلي التطوير المحلي يشتغل من غير حساب Cloudinary.
