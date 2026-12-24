"use client";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { FormSheet, type Field } from "@/components/form";
import { useSession } from "@/components/session";
import { rpc, useList } from "@/lib/api";
import { today } from "@/lib/utils";
const schema = z.object({ client_id: z.uuid("Selecione o cliente."), template_id: z.uuid("Selecione o modelo."), start: z.string().min(1, "Informe a data."), owner_id: z.string().nullish() });
export function StartOnboarding({ open, onClose, clientId }: { open: boolean; onClose: () => void; clientId?: string }) {
  const { user } = useSession(); const router = useRouter(); const t = useList("onboarding_templates", {}, open);
  const opts = (t.data ?? []).filter((x) => x.is_active && x.steps > 0).map((x) => ({ value: x.id, label: `${x.name} (${x.steps} tarefas)` }));
  const fields: Field[] = [...(clientId ? [] : [{ name: "client_id", label: "Cliente", type: "client", required: true } as Field]), { name: "template_id", label: "Modelo", type: "select", options: opts, required: true }, { name: "start", label: "Data de início", type: "date", half: true, required: true, hint: "Os prazos contam a partir daqui." }, { name: "owner_id", label: "Responsável", type: "member", half: true, empty: "Sem responsável" }];
  return <FormSheet key={String(!!t.data)} open={open && !!t.data} onClose={onClose} title="Iniciar onboarding" description="As tarefas do modelo são copiadas para o cliente e podem ser ajustadas depois." fields={fields} schema={schema} initial={{ start: today(), owner_id: user.id, template_id: opts.length === 1 ? opts[0].value : "" }} fixed={clientId ? { client_id: clientId } : undefined} submit="Iniciar" success="Onboarding iniciado." onSave={async (v) => { const r = await rpc("start_onboarding", v); router.push(`/onboarding/${r.id}`); }} />;
}
