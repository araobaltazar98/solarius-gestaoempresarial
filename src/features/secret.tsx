"use client";
import { Copy } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Button, Modal } from "@/components/ui";
export const SecretOnce = ({ title, value, onClose, children }: { title: string; value: string; onClose: () => void; children?: ReactNode }) => <Modal open={!!value} onClose={onClose} title={title} description="Copie agora: por segurança, este valor não será mostrado de novo."><div className="flex gap-2"><input readOnly aria-label={title} className="field" value={value} onFocus={(e) => e.target.select()} /><Button variant="primary" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copiado."), () => toast.error("Copie manualmente."))}><Copy />Copiar</Button></div>{children && <p className="mt-4 text-sm text-muted">{children}</p>}</Modal>;
