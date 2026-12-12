# Cloud Functions secrets and parameters

القيم دي **مش بتتكتب في الكود ولا في git أبداً**. بتتخزن في Google Secret Manager، وكل function بتقرا بس الأسرار اللي محتاجاها.

## الأسرار (Secret Manager)

شغّل الأوامر دي مرة واحدة من جذر المشروع، وبعدها لما تحب تغيّر أي سر. الأمر هيطلب منك القيمة، فالقيمة مابتتكتبش في سطر الأوامر ولا في الـ history.

```powershell
firebase functions:secrets:set AUDIT_SALT --project length-factory
```
```powershell
firebase functions:secrets:set REVALIDATE_SECRET --project length-factory
```
```powershell
firebase functions:secrets:set CLOUDINARY_API_SECRET --project length-factory
```
```powershell
firebase functions:secrets:set HIBP_USER_AGENT --project length-factory
```

| السر | بيستخدمه | القيمة |
|:--|:--|:--|
| `AUDIT_SALT` | `lib/audit.ts`، بيحوّل الـ IP لـ hash قبل ما يتخزن | نص عشوائي طويل، 32 حرف أو أكتر. اعمله بـ `[Convert]::ToBase64String((1..32 \| % { Get-Random -Max 256 }) -as [byte[]])`. **ماتغيّروش** بعد التشغيل، وإلا الـ hashes القديمة مش هتتقارن بالجديدة |
| `REVALIDATE_SECRET` | الـ Functions بتبعته للموقع (`/api/revalidate`) لما الكتالوج يتغيّر | نص عشوائي. **نفس القيمة** لازم تتحط في App Hosting كـ secret للموقع (`site/apphosting.yaml`) |
| `CLOUDINARY_API_SECRET` | `getUploadSignature` | من Cloudinary Console ← Settings ← API Keys |
| `HIBP_USER_AGENT` | فحص كلمات المرور المسرّبة في `registerCustomer` | اسم عام للتطبيق، زي `LengthFactory-PasswordCheck`. ماتحطش فيه إيميل شخصي |

## الـ Parameters (مش سرية)

`CLOUDINARY_API_KEY` مش سر، والـ CLI بيطلبه أول مرة تعمل deploy ويحفظه في `functions/.env.length-factory`. الملف ده ممكن يدخل git عادي، لأن فيه قيم عامة بس.

## الـ Emulator المحلي

اعمل الملف `functions/.secret.local`، وهو موجود في `.gitignore`، وحط فيه قيم تجريبية:

```
AUDIT_SALT=local-dev-salt-not-secret
REVALIDATE_SECRET=local-dev-revalidate
CLOUDINARY_API_SECRET=local-dev-cloudinary
HIBP_USER_AGENT=LengthFactory-Dev
```

ولو الملف مش موجود، الـ audit بيشتغل من غير `ipHash`.

## مراجعة دورية

- **كل 90 يوم**: غيّر `REVALIDATE_SECRET`، وحدّثه في الـ Functions وفي App Hosting في نفس الوقت.
- لو حسيت إن `CLOUDINARY_API_SECRET` اتسرّب: اعمل regenerate من Cloudinary، وبعدين `secrets:set` و `firebase deploy --only functions`.
