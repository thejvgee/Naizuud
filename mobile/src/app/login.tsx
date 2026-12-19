import { useEffect, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { Redirect, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, errMsg } from "../lib/api";
import { normPhone } from "../lib/format";
import { useStore } from "../lib/store";
import { Button, C, Field, Input, T, toast } from "../components/ui";

export default function Login() {
  const { me, login, api: src } = useStore();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [ref, setRef] = useState("");
  const [showRef, setShowRef] = useState(false);
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (!src.url) return <Redirect href="/setup" />;
  if (me) return <Redirect href="/(tabs)" />;

  const send = async () => {
    setErr("");
    if (normPhone(phone).length !== 8) return setErr("Утасны дугаараа 8 оронтойгоор оруулна уу");
    setBusy(true);
    try { await api.requestOtp(normPhone(phone)); setStep("code"); setCode(""); setWait(60); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    setErr("");
    setBusy(true);
    try {
      const r = /^NZ\d{3,}$/i.test(ref.trim()) ? ref.trim().toUpperCase() : undefined;
      const res = await api.verifyOtp(normPhone(phone), code, r);
      await login(res.token, res.profile);
      toast("Тавтай морил!");
      router.replace("/(tabs)");
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.brand900 }} edges={["top", "bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 22, gap: 22 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: 10 }}>
            <Image source={require("../../assets/icon.png")} style={{ width: 84, height: 84, borderRadius: 22 }} />
            <T size={26} bold color="#fff">Найзууд Карго</T>
            <T color="#c7d5f2" center>Хятад, Япон, Америкаас ачаагаа хялбар захиалж, хянаарай</T>
          </View>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 20, gap: 14 }}>
            <T size={20} bold>Нэвтрэх</T>
            <T mut>Утасны дугаараараа нэвтэрнэ. Анх удаа бол автоматаар бүртгэгдэж, танд <T bold>NZ</T> код олгогдоно.</T>
            {step === "phone" ? (
              <>
                <Field label="Утасны дугаар">
                  <Input big value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber"
                    placeholder="9911 2233" maxLength={12} onSubmitEditing={send} accessibilityLabel="Утасны дугаар" />
                </Field>
                {showRef ? (
                  <Field label="Урьсан хүний код (заавал биш)">
                    <Input value={ref} onChangeText={(v) => setRef(v.toUpperCase())} autoCapitalize="characters" placeholder="NZ1001" mono />
                  </Field>
                ) : (
                  <Pressable onPress={() => setShowRef(true)}><T color={C.brand} bold>Урилгын код байгаа юу?</T></Pressable>
                )}
              </>
            ) : (
              <Field label={`${normPhone(phone)} дугаарт SMS-ээр ирсэн 6 оронтой код`}>
                <Input big mono value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={6}
                  autoComplete="sms-otp" textContentType="oneTimeCode" autoFocus style={{ textAlign: "center", letterSpacing: 8, fontSize: 26 }}
                  onSubmitEditing={() => code.length === 6 && verify()} accessibilityLabel="Баталгаажуулах код" />
              </Field>
            )}
            {err ? <T color={C.red}>{err}</T> : null}
            <Button variant="accent" title={step === "phone" ? "Код авах" : "Нэвтрэх"} loading={busy}
              disabled={step === "code" && code.length !== 6} onPress={step === "phone" ? send : verify} />
            {step === "code" && (
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Pressable onPress={() => setStep("phone")}><T mut>Дугаар солих</T></Pressable>
                <Pressable disabled={wait > 0} onPress={send}><T mut>{wait ? `Дахин илгээх (${wait})` : "Дахин илгээх"}</T></Pressable>
              </View>
            )}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 18 }}>
            <Pressable onPress={() => router.push({ pathname: "/legal/[kind]", params: { kind: "terms" } })}><T color="#c7d5f2">Үйлчилгээний нөхцөл</T></Pressable>
            <Pressable onPress={() => router.push({ pathname: "/legal/[kind]", params: { kind: "privacy" } })}><T color="#c7d5f2">Нууцлал</T></Pressable>
          </View>
          <Pressable onPress={() => router.push("/setup")} style={{ alignSelf: "center" }}><T color="#8ea6d8" size={12}>Серверийн тохиргоо</T></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
