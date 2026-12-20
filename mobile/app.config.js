// app.json-ийг үндэс болгоно. Firebase-ийн google-services.json байвал Android push (FCM) идэвхжинэ.
// Файлыг mobile/ хавтсанд хийх, эсвэл GitHub → Settings → Secrets → GOOGLE_SERVICES_JSON-д тавина (APK build үүнийг бичнэ).
const fs = require("fs");
const path = require("path");

module.exports = ({ config }) => {
  if (fs.existsSync(path.join(__dirname, "google-services.json"))) {
    config.android = { ...config.android, googleServicesFile: "./google-services.json" };
  }
  return config;
};
