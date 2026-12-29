import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS; const errors: string[] = [];
const snap = async (p: Page, n: string) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${n}.png` }); } };
const watch = (p: Page) => { p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !/status of (4|5)\d\d/.test(m.text())) errors.push(m.text()); }); };
const sheet = (p: Page) => p.getByRole("dialog");
const pass = "Senha-Forte-2026";
function totp(secret: string) {
  const bits = [...secret.replace(/=+$/, "")].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))); const t = Buffer.alloc(8); t.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", key).update(t).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}
test.use({ actionTimeout: 8000 });
test.describe.configure({ mode: "serial" });
let page: Page;
test.beforeAll(async ({ browser }) => { page = await browser.newPage(); watch(page); });

test("primeiro acesso exige o código e cria a empresa", async () => {
  await page.goto("/indicadores"); await expect(page).toHaveURL(/setup/); await snap(page, "01-setup");
  const fill = async (code: string) => { for (const [l, v] of [["Código de instalação", code], ["Nome da empresa", "Agência Teste"], ["Seu nome", "Arão Teste"], ["E-mail", "dono@teste.com"], ["Senha (mínimo", pass], ["Repita a senha", pass]]) await page.getByLabel(l).fill(v); await page.getByLabel("Incluir 4 clientes de teste").uncheck(); await page.getByRole("button", { name: "Criar empresa" }).click(); };
  await fill("ERRADO"); await expect(page.getByRole("alert").first()).toContainText("incorreto");
  await fill(readFileSync(process.env.SETUP_CODE_FILE!, "utf8").trim());
  await expect(page.getByRole("heading", { name: "Olá, Arão" })).toBeVisible(); const org0 = (await (await page.request.get("/api/me")).json()).orgs[0].id; expect((await page.request.post("/api/rpc/update_settings", { headers: { "x-org-id": org0, origin: "http://localhost:3000" }, data: { advanced: true } })).status()).toBe(200); await page.goto("/indicadores");
  await expect(page.getByText("Seu dashboard começa pelo primeiro cliente")).toBeVisible(); await snap(page, "02-vazio");
});
test("cliente: validação, cadastro e estratégia", async () => {
  await page.goto("/clientes"); await page.getByRole("button", { name: "Adicionar cliente atual" }).first().click();
  await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(sheet(page)).toContainText("ao menos 2 caracteres");
  await page.getByLabel("Nome fantasia").fill("Clínica Sorriso"); await page.getByLabel("CNPJ ou CPF").fill("11.222.333/0001-80"); await page.getByLabel("Nicho", { exact: true }).fill("Odontologia");
  await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(sheet(page)).toContainText("CNPJ/CPF inválido");
  await page.getByLabel("CNPJ ou CPF").fill("11.222.333/0001-81"); await snap(page, "03-form-cliente"); await sheet(page).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("heading", { name: "Clínica Sorriso" })).toBeVisible();
  await page.getByRole("tab", { name: "Estratégia" }).click(); await page.locator("section").filter({ has: page.getByRole("heading", { name: "Marketing" }) }).getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Verba mensal de mídia").fill("12.500"); await sheet(page).getByLabel("Meta Ads").fill("8000"); await sheet(page).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente atualizado.")).toBeVisible(); await expect(page.getByText(/R\$\s12\.500,00/).last()).toBeVisible();
});
test("contato, ativo e histórico", async () => {
  await page.getByRole("tab", { name: "Informações" }).click(); await page.getByRole("button", { name: "Novo contato" }).click();
  await page.getByLabel("Nome", { exact: false }).first().fill("Dra. Ana"); await page.getByLabel("É o decisor principal").check(); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByText("Decisor", { exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Ativos digitais" }).click(); await page.getByRole("button", { name: "Novo ativo" }).click(); await page.getByLabel("Tipo").selectOption("ga4"); await page.getByLabel("ID", { exact: true }).fill("G-123"); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByText("G-123")).toBeVisible();
  await page.getByRole("tab", { name: "Histórico" }).click(); await page.getByRole("button", { name: "Registrar" }).click(); await page.getByLabel("Título").fill("Cliente pediu landing page"); await page.getByLabel("Tipo").selectOption("fora_escopo"); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByText("Cliente pediu landing page")).toBeVisible();
});
test("serviços e contrato alimentam o MRR; reajuste cria versão", async () => {
  await page.goto("/servicos"); await page.getByRole("button", { name: "Usar catálogo sugerido" }).click(); await expect(page.getByText("de 11")).toBeVisible();
  await page.goto("/contratos"); await page.getByRole("button", { name: "Novo contrato" }).first().click();
  await expect(sheet(page).getByRole("combobox", { name: "Cliente" }).locator("option")).toHaveCount(2); await sheet(page).getByRole("combobox", { name: "Cliente" }).selectOption({ label: "Clínica Sorriso" }); await sheet(page).getByRole("combobox", { name: "Status" }).selectOption("ativo"); await page.getByLabel("Valor recorrente").fill("3.000,00");
  await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(sheet(page).getByRole("alert")).toContainText("data de início");
  await page.getByLabel("Início").fill("2026-01-10"); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByRole("heading", { name: /CT-\d{4}-001/ })).toBeVisible();
  await page.getByRole("button", { name: "Adicionar" }).click(); await expect(page.getByRole("combobox", { name: "Serviço" }).locator("option")).toHaveCount(12); await page.getByRole("combobox", { name: "Serviço" }).selectOption({ label: "Gestão de Meta Ads" }); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByText("Gestão de Meta Ads")).toBeVisible();
  await page.getByRole("button", { name: "Editar" }).first().click(); await page.getByLabel("Valor recorrente").fill("3500"); await page.getByLabel("Motivo da mudança").selectOption("reajuste"); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByText(/v2 · R\$\s3\.500,00/)).toBeVisible(); await snap(page, "04-contrato");
  await page.goto("/indicadores"); await expect(page.getByRole("button", { name: "Ver registros de MRR" })).toContainText("3.500,00"); await expect(page.getByRole("button", { name: "Ver registros de ARR" })).toContainText("42.000,00");
  await page.getByRole("button", { name: "Ver registros de MRR" }).click(); await expect(sheet(page)).toContainText("Clínica Sorriso"); await page.keyboard.press("Escape");
});
test("onboarding: iniciar, concluir tarefa, bloquear e comentar", async () => {
  await page.goto("/onboarding"); await page.getByRole("button", { name: "Iniciar onboarding" }).first().click(); await sheet(page).getByRole("combobox", { name: "Cliente" }).selectOption({ label: "Clínica Sorriso" }); await sheet(page).getByRole("button", { name: "Iniciar" }).click();
  await expect(page.getByText("0 de 41 tarefas")).toBeVisible(); await page.getByRole("checkbox", { name: "Concluir Proposta aprovada" }).click(); await expect(page.getByText("1 de 41 tarefas")).toBeVisible();
  await page.getByRole("button", { name: "Domínio" }).click(); await sheet(page).getByLabel("Status").selectOption("bloqueada"); await page.getByLabel("O que está bloqueando?").fill("Cliente sem acesso"); await sheet(page).getByRole("button", { name: "Salvar" }).click(); await expect(page.getByText("Cliente sem acesso")).toBeVisible();
  await page.getByRole("button", { name: "Contrato enviado" }).click(); await page.getByLabel("Novo comentário").fill("Enviado hoje"); await page.getByRole("button", { name: "Enviar", exact: true }).click(); await expect(sheet(page).getByText("Enviado hoje")).toBeVisible(); await snap(page, "05-tarefa"); await page.keyboard.press("Escape"); await snap(page, "06-onboarding");
  await page.getByRole("button", { name: "Concluir onboarding" }).click(); await expect(sheet(page)).toContainText("40 tarefas pendentes"); await page.keyboard.press("Escape");
});
test("reunião com transcrição importada e documento privado", async () => {
  await page.goto("/reunioes"); await page.getByRole("button", { name: "Nova reunião" }).first().click(); await sheet(page).getByRole("combobox", { name: "Cliente" }).selectOption({ label: "Clínica Sorriso" }); await page.getByLabel("Título").fill("Kickoff"); await page.getByLabel("Data e hora").fill("2026-12-28T14:30"); await page.getByLabel("Link da reunião").fill("meet.google.com/abc"); await sheet(page).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("28/12/2026 14:30").first()).toBeVisible();
  await page.getByLabel("Arquivo de transcrição").setInputFiles({ name: "call.txt", mimeType: "text/plain", buffer: Buffer.from("Ana: precisamos de mais leads\nArão: vamos revisar o orçamento") }); await expect(page.getByLabel("Texto da transcrição")).toHaveValue(/orçamento/); await page.getByRole("button", { name: "Salvar transcrição" }).click(); await expect(page.getByText("Ana: precisamos de mais leads")).toBeVisible();
  await page.goto("/documentos"); await page.getByRole("button", { name: "Enviar arquivo" }).first().click(); await page.getByLabel("Arquivos").setInputFiles({ name: "relatório.txt", mimeType: "text/plain", buffer: Buffer.from("conteudo secreto") }); await sheet(page).getByRole("button", { name: "Enviar", exact: true }).click(); await expect(page.getByText("relatório.txt")).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Baixar relatório.txt" }).click()]); expect(dl.suggestedFilename()).toBe("relatório.txt");
  const anon = await page.context().browser()!.newContext(); expect((await anon.request.get(dl.url())).status()).toBe(401); await anon.close();
});
test("importação CSV com prévia", async () => {
  await page.goto("/clientes"); await page.getByRole("button", { name: "Importar CSV" }).click();
  await page.getByLabel("Arquivo CSV").setInputFiles({ name: "c.csv", mimeType: "text/csv", buffer: Buffer.from("Nome fantasia;Nicho;Status;Início;Verba\nLoja Um;Varejo;Ativo;01/03/2026;5.000,00\nX;Varejo;Ativo;;\n") });
  await expect(sheet(page)).toContainText("1 com erro"); await page.getByRole("button", { name: "Importar 1 cliente" }).click(); await expect(page.getByRole("button", { name: "Loja Um", exact: true })).toBeVisible();
});
test("equipe: convite por link, permissões e sigilo de valores", async ({ browser }) => {
  await page.goto("/equipe"); await page.getByRole("button", { name: "Adicionar pessoa" }).click(); await page.getByLabel("Nome").fill("Gabi Tráfego"); await page.getByLabel("E-mail").fill("gabi@teste.com"); await sheet(page).getByRole("combobox", { name: "Função" }).selectOption({ label: "Gestor de tráfego" }); await sheet(page).getByRole("button", { name: "Adicionar" }).click();
  const link = await page.getByRole("textbox", { name: "Link" }).inputValue(); expect(link).toContain("/reset-password/"); await page.keyboard.press("Escape"); await page.getByRole("tab", { name: "Funções" }).click(); await snap(page, "07-permissoes");
  const g = await (await browser.newContext()).newPage(); watch(g); await g.goto(link); await g.getByLabel("Nova senha").fill(pass); await g.getByLabel("Repita").fill(pass); await g.getByRole("button", { name: "Definir senha" }).click(); await g.getByLabel("E-mail").fill("gabi@teste.com"); await g.getByLabel("Senha").fill(pass); await g.getByRole("button", { name: "Entrar" }).click();
  await expect(g.getByRole("heading", { name: "Olá, " })).toBeVisible(); await expect(g.getByText("MRR")).toHaveCount(0); await expect(g.getByRole("link", { name: "Contratos" })).toHaveCount(0);
  const org = (await (await g.request.get("/api/me")).json()).orgs[0].id; expect(await (await g.request.get("/api/r/contracts", { headers: { "x-org-id": org } })).json()).toEqual([]);
  expect((await g.request.post("/api/team", { headers: { "x-org-id": org, origin: "http://localhost:3000" }, data: { name: "Mal", email: "m@x.com", role_id: org } })).status()).toBe(403);
  await g.context().close();
});
test("demonstração separada, busca global e celular", async () => {
  await page.goto("/configuracoes?aba=avancado"); await page.getByRole("button", { name: "Criar demonstração" }).click(); await expect(page.getByText("todos os dados são fictícios")).toBeVisible(); await page.goto("/indicadores"); await expect(page.getByRole("button", { name: "Ver registros de MRR" })).toBeVisible(); await snap(page, "08-dash");
  await page.evaluate(() => scrollTo(0, 620)); await snap(page, "09-dash-graficos"); await page.evaluate(() => scrollTo(0, 1500)); await snap(page, "10-dash-fim");
  await page.goto("/clientes"); await expect(page.getByText("de 11")).toBeVisible(); await snap(page, "11-clientes"); await page.getByRole("button", { name: "Clínica Aurora", exact: true }).click(); await expect(page.getByRole("heading", { name: "Clínica Aurora" })).toBeVisible(); await snap(page, "12-cliente");
  await page.keyboard.press("Control+k"); await page.getByPlaceholder("Buscar em toda").fill("vértice"); await expect(page.getByRole("option", { name: /Odonto Vértice/ }).first()).toBeVisible(); await snap(page, "13-busca"); await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/indicadores"); await expect(page.getByRole("button", { name: "Ver registros de MRR" })).toBeVisible(); await snap(page, "14-celular"); await page.goto("/clientes"); await expect(page.getByText("de 11")).toBeVisible(); await snap(page, "15-celular-clientes");
  for (const u of ["/", "/clientes", "/contratos", "/onboarding", "/configuracoes", "/equipe", "/historico"]) { await page.goto(u); await page.waitForTimeout(400); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), u).toBeLessThanOrEqual(0); }
  await page.setViewportSize({ width: 1360, height: 860 }); await page.goto("/indicadores"); await page.getByRole("button", { name: "Usar tema claro" }).click(); await snap(page, "16-claro"); await page.getByRole("button", { name: "Usar tema escuro" }).click();
  await page.goto("/historico"); await expect(page.getByRole("listitem").first()).toBeVisible(); await snap(page, "17-historico");
});
test("verificação em duas etapas", async () => {
  await page.goto("/conta"); await page.getByRole("button", { name: "Ativar" }).click(); await page.getByLabel("Confirme sua senha").fill(pass); await page.getByRole("button", { name: "Continuar" }).click();
  const secret = (await sheet(page).locator("code").textContent())!; await page.getByLabel("3. Digite").fill(totp(secret)); await sheet(page).getByRole("button", { name: "Ativar" }).click(); await expect(page.getByText("Ativa", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Menu do usuário" }).click(); await page.getByRole("menuitem", { name: "Sair" }).click(); await page.getByLabel("E-mail").fill("dono@teste.com"); await page.getByLabel("Senha").fill(pass); await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Código do aplicativo").fill("000000"); await page.getByRole("button", { name: "Verificar" }).click(); await expect(page.getByRole("alert").first()).toContainText("incorreto"); await page.getByLabel("Código do aplicativo").fill(totp(secret)); await page.getByRole("button", { name: "Verificar" }).click(); await expect(page.getByRole("heading", { name: "Olá, " })).toBeVisible();
});
test("nenhum erro de JavaScript no percurso", () => { expect(errors).toEqual([]); });
