# Найзууд Карго — Android апп (React Native / Expo)

Харилцагчийн апп. Вэбийн «Миний ачаа» хэсгийн бүх боломж байна:

- Утас + SMS кодоор нэвтрэх, урилгын код
- Миний ачаа: шүүлт, трак хайлт, эзэнгүй ачааг өөр дээрээ авах, явцын мөр, түүх, зураг
- Трак бүртгэх (олон код), барааны үнэ + даатгал
- QPay-ээр төлөх (банкны апп руу шууд), түрийвчээр төлөх, хөнгөлөлтийн код
- Ачаа авах QR (5 минут тутам шинэчлэгдэнэ)
- Мэдэгдлийн хайрцаг + push мэдэгдэл
- Агуулахын хаяг (хуулах), үнийн тооцоолуур, хориотой бараа
- Хүргэлт (УБ / орон нутаг), ачаа нэгтгэх, гомдол
- Түрийвч, төлбөрийн түүх, И-баримт (ДДТД, сугалаа, QR)
- Найзаа урих, Messenger холбох, салбарууд, үйлчилгээний нөхцөл, нууцлал

## Серверийн хаяг

Апп Go API-ийн хаягийг дараах дарааллаар олно:

1. Апп дотор «Бусад → Серверийн тохиргоо»-нд гараар оруулсан хаяг
2. `EXPO_PUBLIC_WEB_URL/app-config.json` (вэбийг `NEXT_PUBLIC_API_MODE=http`, `NEXT_PUBLIC_API_URL=https://...`-тай build хийхэд автоматаар үүснэ)
3. Build хийх үеийн `EXPO_PUBLIC_API_URL`

Тиймээс API-ийн хаяг солигдоход вэбийг дахин build хийхэд хангалттай, апп-ыг дахин суулгах шаардлагагүй.
Зөвхөн `https://` хаяг зөвшөөрнө.

## APK build (локал)

```bash
cd mobile
npm ci
echo "EXPO_PUBLIC_WEB_URL=https://naizuud.<таны-нэр>.workers.dev" > .env
EXPO_OFFLINE=1 npx expo prebuild -p android --clean --no-install
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=armeabi-v7a,arm64-v8a
# → android/app/build/outputs/apk/release/app-release.apk
```

Шаардлагатай: Node 22, JDK 17 (Gradle toolchain), Android SDK (platform 36, build-tools 36, NDK 27.1).

GitHub дээр: **Actions → Android APK → Run workflow**. Repo-ийн Variables-д `WEB_URL` тавина.

## Гарын үсэг (signing)

Одоогийн APK нь Expo-гийн загварын **debug түлхүүрээр** гарын үсэг зурсан — туршилт, шууд суулгахад
тохиромжтой. Play Store-д гаргахдаа:

1. `keytool -genkeypair -v -keystore naizuud-upload.jks -alias naizuud -keyalg RSA -keysize 2048 -validity 10000`
2. Түлхүүрийг **репод бүү оруул** (`*.jks` gitignore-д байгаа), нууц үгийг найдвартай хадгал — алдвал шинэчлэл гаргах боломжгүй.
3. `eas build -p android --profile production` (EAS дээр түлхүүрээ байршуулна) эсвэл `android/app/build.gradle`-ийн release signingConfig-ийг солино.
4. AAB (`./gradlew bundleRelease`) байршуулж, Play App Signing ашиглана.

## Push мэдэгдэл идэвхжүүлэх

Сервер Expo push API-аар илгээдэг. Апп токен авахын тулд:

1. [Firebase](https://console.firebase.google.com) дээр төсөл үүсгэж, Android апп `mn.naizuud.cargo` нэмнэ → `google-services.json` татна → `mobile/google-services.json`.
2. `app.json` → `expo.android.googleServicesFile: "./google-services.json"`.
3. `npx eas-cli init` → `app.json`-д `extra.eas.projectId` нэмэгдэнэ.
4. Expo dashboard → Project → Credentials → Android → FCM V1 service account key байршуулна.
5. Дахин build хийнэ.

Тохируулаагүй үед апп доторх «Мэдэгдэл» хайрцаг хэвээр ажиллана.
