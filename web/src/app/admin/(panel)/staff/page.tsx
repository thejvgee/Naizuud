"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useLoad, useLookup } from "@/lib/hooks";
import type { Profile } from "@/lib/types";
import { ROLE_LABEL, day } from "@/lib/format";
import { Badge, Button, Card, PageHeader, Table } from "@/components/ui";
import { ProfileDialog } from "@/components/ProfileDialog";

export default function Staff() {
  const { data, reload } = useLoad(() => api.listProfiles("staff"));
  const lk = useLookup();
  const [edit, setEdit] = useState<Profile | null>(null);
  return (
    <>
      <PageHeader title="Ажилтан" desc="Ажилтан нэвтрэх нэр, нууц үгээр /admin хуудсаар нэвтэрнэ. Шинэ ажилтанд түр нууц үг өгөхөд анх нэвтрэхдээ өөрөө солино."
        actions={<Button variant="accent" onClick={() => setEdit({ id: "", phone: "", name: "", role: "branch_staff", customer_code: null, branch_id: lk.branches[0]?.id ?? null, active: true, created_at: "", username: "" })}><Plus size={16} />Ажилтан нэмэх</Button>} />
      <Card className="p-0">
        <Table head={["Нэр", "Нэвтрэх нэр", "Утас", "Эрх", "Салбар", "2FA", "Нэмсэн", ""]}>
          {data?.map((p) => (
            <tr key={p.id}>
              <td className="font-medium">{p.name}</td>
              <td className="font-mono">{p.username ?? <span className="text-mut">—</span>}{p.must_change_password && <Badge tone="orange" className="ml-1">Түр нууц үг</Badge>}</td>
              <td>{p.phone || <span className="text-mut">—</span>}</td>
              <td><Badge tone={p.role === "admin" ? "orange" : "blue"}>{ROLE_LABEL[p.role]}</Badge>{!p.active && <Badge tone="red" className="ml-1">Хаагдсан</Badge>}</td>
              <td>{lk.branch(p.branch_id)?.name ?? "Бүх салбар"}</td>
              <td>{p.totp_enabled ? <Badge tone="green">Асаалттай</Badge> : <span className="text-mut">—</span>}</td>
              <td className="text-mut">{day(p.created_at)}</td>
              <td className="text-right"><Button variant="outline" size="sm" onClick={() => setEdit({ ...p })}>Засах</Button></td>
            </tr>
          ))}
        </Table>
      </Card>
      <ProfileDialog staff value={edit} onChange={setEdit} onClose={() => setEdit(null)} onSaved={reload} />
    </>
  );
}
