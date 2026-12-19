"use client";
import { useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import type { Parcel } from "@/lib/types";
import { useLookup } from "@/lib/hooks";
import { kg, money } from "@/lib/format";

function Code({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current) JsBarcode(ref.current, value, { format: "CODE128", height: 48, width: 1.6, fontSize: 13, margin: 0 });
  }, [value]);
  return <svg ref={ref} />;
}

/** 58×40мм шошго — хэвлэхэд зөвхөн энэ хэсэг гарна */
export function LabelSheet({ parcels }: { parcels: Parcel[] }) {
  const lk = useLookup();
  return (
    <div className="print-area grid gap-3 sm:grid-cols-2">
      {parcels.map((p) => {
        const c = lk.customer(p.customer_id);
        return (
          <div key={p.id} className="break-inside-avoid rounded-md border border-black bg-white p-2 text-black" style={{ width: "58mm", minHeight: "40mm", pageBreakAfter: "always" }}>
            <div className="flex justify-between text-[11px] font-bold"><span>НАЙЗУУД КАРГО</span><span>{lk.route(p.route_id)?.name}</span></div>
            <div className="my-1 flex justify-center"><Code value={p.track_code} /></div>
            <div className="text-[13px] font-extrabold">{c ? `${c.customer_code} · ${c.phone}` : "ЭЗЭНГҮЙ"}</div>
            <div className="flex justify-between text-[11px]"><span>{c?.name}</span><span>{kg(p.chargeable_kg)} · {money(p.price)}</span></div>
          </div>
        );
      })}
    </div>
  );
}
