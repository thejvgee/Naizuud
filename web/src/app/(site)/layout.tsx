import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/SiteFrame";

export const metadata: Metadata = {
  title: "Найзууд Карго — Хятад, Япон, АНУ-аас ачаа",
  description: "Трак кодоороо ачаагаа хянах, агуулахын хаяг, үнийн тооцоолуур, QPay төлбөр.",
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteFrame>{children}</SiteFrame>;
}
