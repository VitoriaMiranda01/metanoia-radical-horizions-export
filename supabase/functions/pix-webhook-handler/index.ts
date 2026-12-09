// Edge Function: pix-webhook-handler
//
// Recebe o aviso de Pix recebido do banco (padrao Bacen) e confirma a
// inscricao. Feita para o Sicredi, mas sem nada especifico de banco: o corpo
// do aviso e o mesmo em todos os PSPs ({ "pix": [ { txid, valor, ... } ] }).
//
// A LOGICA DE CONFIRMACAO E A MESMA de sicoob-webhook-handler: confere o
// valor (divergiu -> "divergente", sem confirmar), ignora aviso repetido e
// grava em pix_sicoob / acampantes / equipantes com as mesmas colunas.
// As duas funcoes convivem so durante a troca de banco; quando o Sicoob for
// desligado, sicoob-webhook-handler e apagada e esta fica sozinha.
//
// DIFERENCA: O TOKEN VAI NO CAMINHO DA URL, nao na query string.
// Pela especificacao do Bacen, o banco pode acrescentar "/pix" ao final da URL
// cadastrada. Com "?token=X", isso viraria "?token=X/pix" e o token nunca
// bateria -- ninguem seria confirmado. Formatos aceitos:
//   .../pix-webhook-handler/<TOKEN>
//   .../pix-webhook-handler/<TOKEN>/pix
//   .../pix-webhook-handler?token=<TOKEN>        (compatibilidade)
// O valor esperado fica no secret PIX_WEBHOOK_TOKEN.
//
// PUBLICAR COM verify_jwt DESLIGADO: quem chama e o banco, que nao tem login
// no Supabase. A protecao e o token + a conferencia de valor.

import { corsHeaders } from "./cors.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const NOME_DA_FUNCAO = "pix-webhook-handler";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Token do caminho (.../pix-webhook-handler/<TOKEN>[/pix]) ou da query.
const tokenDaRequisicao = (url: URL): string | null => {
  const partes = url.pathname.split("/").filter(Boolean);
  const i = partes.indexOf(NOME_DA_FUNCAO);
  const depois = i >= 0 ? partes.slice(i + 1) : [];
  if (depois.length > 0 && depois[0] !== "pix") return decodeURIComponent(depois[0]);
  return url.searchParams.get("token");
};

// Comparacao em tempo constante, para nao vazar o token pelo tempo de resposta.
const tokensIguais = (a: string, b: string): boolean => {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diferenca = 0;
  for (let i = 0; i < x.length; i++) diferenca |= x[i] ^ y[i];
  return diferenca === 0;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const esperado = Deno.env.get("PIX_WEBHOOK_TOKEN");
    const recebido = tokenDaRequisicao(new URL(req.url));

    if (!esperado || !recebido || !tokensIguais(recebido, esperado)) {
      console.error("[webhook-pix] rejeitado: token ausente ou inválido");
      return json({ success: false, error: "unauthorized" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      console.error("[webhook-pix] variáveis de ambiente ausentes");
      return json({ success: false, error: "config" }, 500);
    }

    // service_role: e o servidor confirmando um pagamento, nao um visitante.
    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // O banco pode mandar um POST vazio para testar a URL no cadastro.
    const payload = await req.json().catch(() => null);
    const notificacoes = Array.isArray(payload?.pix) ? payload.pix : [];

    if (notificacoes.length === 0) {
      console.warn("[webhook-pix] payload sem notificações de pix");
      return json({ received: true });
    }

    for (const notif of notificacoes) {
      const txid = notif?.txid;
      if (!txid) {
        console.warn("[webhook-pix] notificação sem txid, ignorando");
        continue;
      }

      const { data: pixRow, error: selectError } = await db
        .from("pix_sicoob")
        .select("id, status, valor, inscricao_id, inscricao_tipo")
        .eq("sicoob_id", txid)
        .maybeSingle();

      if (selectError) {
        console.error("[webhook-pix] erro ao buscar pix_sicoob:", selectError.message);
        continue;
      }
      if (!pixRow) {
        console.warn("[webhook-pix] nenhum registro para o txid recebido -- ignorado");
        continue;
      }
      if (pixRow.status === "pago") {
        console.log("[webhook-pix] txid já confirmado -- notificação duplicada");
        continue;
      }

      // Conferencia do valor: divergir nao pode virar confirmacao automatica.
      const valorEsperado = Number(pixRow.valor);
      const valorPago = Number(notif?.valor);

      if (
        Number.isFinite(valorEsperado) &&
        Number.isFinite(valorPago) &&
        Math.abs(valorPago - valorEsperado) > 0.01
      ) {
        console.error(
          `[webhook-pix] valor divergente: esperado=${valorEsperado.toFixed(2)} pago=${valorPago.toFixed(2)} -- inscrição NÃO confirmada`,
        );
        await db
          .from("pix_sicoob")
          .update({ status: "divergente", updated_at: new Date().toISOString() })
          .eq("id", pixRow.id);
        continue;
      }

      const { error: updatePixError } = await db
        .from("pix_sicoob")
        .update({ status: "pago", updated_at: new Date().toISOString() })
        .eq("id", pixRow.id);

      if (updatePixError) {
        console.error("[webhook-pix] erro ao atualizar pix_sicoob:", updatePixError.message);
        continue;
      }

      if (pixRow.inscricao_id && pixRow.inscricao_tipo) {
        const table = pixRow.inscricao_tipo === "equipante" ? "equipantes" : "acampantes";
        // Colunas mantidas com o nome antigo (id_transacao_sicoob): renomear
        // e mudanca de banco de dados, fora desta etapa.
        const { error: updateInscricaoError } = await db
          .from(table)
          .update({
            status_pagamento: "confirmado",
            metodo_pagamento: "pix",
            id_transacao_sicoob: txid,
            data_pagamento: new Date().toISOString(),
          })
          .eq("id", pixRow.inscricao_id);

        if (updateInscricaoError) {
          // Pix 'pago' com inscricao pendente: a tela de Pagamentos Pendentes
          // cruza exatamente isso.
          console.error(
            "[webhook-pix] pix pago mas inscrição NÃO confirmada:",
            updateInscricaoError.message,
          );
        }
      } else {
        console.warn("[webhook-pix] pix_sicoob sem inscricao_id/tipo -- só o pix foi atualizado");
      }
    }

    return json({ received: true });
  } catch (error) {
    console.error("[webhook-pix] exceção não tratada:", (error as Error)?.message);
    return json({ success: false, error: "erro" }, 400);
  }
});
