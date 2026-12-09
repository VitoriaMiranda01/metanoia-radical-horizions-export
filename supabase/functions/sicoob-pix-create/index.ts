// Edge Function: sicoob-pix-create
//
// O QUE MUDOU NESTA VERSAO (Etapa 2 do Passo 2 de seguranca)
// ----------------------------------------------------------
// 1) O VALOR DEIXOU DE VIR DO NAVEGADOR.
//    Antes: o corpo da requisicao trazia "valor" e essa funcao repassava
//    direto pro backend. Qualquer pessoa podia gerar uma cobranca de R$ 0,01
//    -- inclusive sem abrir o site, porque a funcao aceitava chamada de fora.
//    Agora: o valor e recalculado aqui, a partir da tabela "configuracoes"
//    (mesma regra de lotes que a tela usa) e do cupom conferido no banco.
//
// 2) O CUPOM PASSOU A VALER DE VERDADE (antes era recebido e ignorado).
//
// 3) ISENCAO NAO E MAIS FEITA POR CUPOM. Regra definida com a organizacao:
//    quem isenta alguem e sempre um organizador.
//
// 4) O REGISTRO EM pix_sicoob PASSOU A SER AGUARDADO. Antes era disparado sem
//    await -- se falhasse, o usuario recebia um QR Code que o webhook JAMAIS
//    conseguiria reconciliar: a pessoa pagava e ficava pendente pra sempre.
//
// 5) CPF E NOME SAIRAM DO LOG.
//
// 6) PASSOU A USAR service_role, porque as tabelas vao ser trancadas por RLS.
//
// 7) (06/10/2026) EQUIPANTE SO GERA COBRANCA QUANDO PODE PAGAR. Antes so a
//    tela escondia o botao; chamando esta funcao direto, dava para pagar
//    antes de ser aprovado e escalado. A regra mora no banco
//    (_equipante_pode_pagar), a mesma do "pode_pagar" do acompanhamento.
//
// 8) (08/10/2026) A COBRANCA REGISTRA O LOTE, O DESCONTO E O CUPOM USADO
//    (valor_base, desconto, cupom_codigo em pix_sicoob), para a tela de
//    Pagamentos mostrar quem usou qual cupom. Nada mais mudou.
//
// 9) (16/10/2026) O CUPOM E CONFERIDO PELA REGRA DO BANCO (_cupom_para):
//    aceita desconto em porcentagem e o cupom "so para pastores", que so vale
//    para quem esta registrado como pastor. Cupom que nao vale para a pessoa
//    nao desconta nada (a cobranca sai no valor cheio).
//
// 10) (19/10/2026) DESCONTO AUTOMATICO: pastor e infiltrado pagam 50% do
//    preco do dia sem cupom (_desconto_automatico). Vale o maior desconto.

import { corsHeaders } from "./cors.ts";
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

const BACKEND_URL =
  "https://metanoia-backend-267108547980.us-central1.run.app/gerar-pix";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// "hoje" no fuso de Brasilia, como AAAAMMDD. Usar new Date() cru daria UTC, e
// a virada de lote aconteceria 3 horas antes do esperado.
const hojeBrasilia = (): number => {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return Number(fmt.format(new Date()).replaceAll("-", ""));
};

// Os periodos sao gravados pela tela do organizador no formato "DD/MM/AAAA".
const dataParaNumero = (valor: unknown): number | null => {
  if (typeof valor !== "string") return null;
  const m = valor.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  return Number(`${m[3]}${m[2]}${m[1]}`);
};

type Periodo = { start_date?: string; end_date?: string; value?: unknown };

// Mesma regra da tela (useCurrentPrice.js): acha o periodo que contem a data
// de hoje, inclusive nas pontas.
const precoDoLoteVigente = (periodos: unknown): number | null => {
  if (!Array.isArray(periodos)) return null;
  const hoje = hojeBrasilia();

  for (const p of periodos as Periodo[]) {
    const inicio = dataParaNumero(p?.start_date);
    const fim = dataParaNumero(p?.end_date);
    if (inicio === null || fim === null) continue;
    if (hoje < inicio || hoje > fim) continue;

    const valor = Number(p?.value);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    return valor;
  }
  return null;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ success: false, error: "Metodo nao permitido" }, 405);
  }

  try {
    const body = await req.json().catch(() => null);

    const inscricaoId = body?.inscricao_id;
    const cpf = typeof body?.cpf === "string" ? body.cpf.replace(/\D/g, "") : "";
    const nomePagador =
      typeof body?.nome_pagador === "string" && body.nome_pagador.trim()
        ? body.nome_pagador.trim()
        : "Pagador";
    const cupomCodigo =
      typeof body?.coupon_code === "string" ? body.coupon_code.trim().toUpperCase() : "";
    const minutosExpiracao = Number(body?.minutos_expiracao) || 30;
    const valorDoNavegador = Number(body?.valor);

    if (!inscricaoId) {
      return json({ success: false, error: "Inscricao nao identificada." }, 400);
    }
    if (cpf.length !== 11) {
      return json({ success: false, error: "CPF invalido." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      console.error("[pix] variaveis de ambiente ausentes");
      return json({ success: false, error: "Servico de pagamento indisponivel." }, 500);
    }

    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // --- 1. A inscricao existe? Ja esta paga? ---------------------------
    // O tipo vem da inscricao, nao do que o navegador afirma.
    let tipo: "acampante" | "equipante" | null = null;
    let inscricao: Record<string, unknown> | null = null;

    for (const t of ["acampantes", "equipantes"] as const) {
      const { data, error } = await db
        .from(t)
        .select("id, status_pagamento")
        .eq("id", inscricaoId)
        .maybeSingle();
      if (error) {
        console.error(`[pix] erro consultando ${t}:`, error.message);
        return json({ success: false, error: "Servico de pagamento indisponivel." }, 500);
      }
      if (data) {
        inscricao = data;
        tipo = t === "acampantes" ? "acampante" : "equipante";
        break;
      }
    }

    if (!inscricao || !tipo) {
      return json({ success: false, error: "Inscricao nao encontrada." }, 404);
    }

    const statusAtual = String(inscricao.status_pagamento ?? "");
    if (["pago", "confirmado", "completed"].includes(statusAtual)) {
      return json({ success: false, error: "Esta inscricao ja esta paga." }, 409);
    }

    // --- 1b. Equipante: so paga quando o acompanhamento libera ---------
    // Aprovado, escala lancada, numa area de verdade e, se menor, com a
    // autorizacao dos pais. A regra mora no banco (_equipante_pode_pagar).
    if (tipo === "equipante") {
      const { data: liberado, error: liberadoError } = await db.rpc(
        "_equipante_pode_pagar",
        { p_id: inscricaoId },
      );
      if (liberadoError) {
        console.error("[pix] erro conferindo se o equipante pode pagar:", liberadoError.message);
        return json({ success: false, error: "Servico de pagamento indisponivel." }, 500);
      }
      if (!liberado?.ok) {
        console.warn("[pix] equipante ainda sem liberacao para pagar -- recusado");
        return json(
          { success: false, error: liberado?.erro || "O pagamento ainda nao esta liberado." },
          403,
        );
      }
    }

    // --- 2. Preco do lote vigente ---------------------------------------
    const { data: config, error: configError } = await db
      .from("configuracoes")
      .select("acampante_pricing_periods, equipante_pricing_periods")
      .order("edicao_numero", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (configError || !config) {
      console.error("[pix] erro lendo configuracoes:", configError?.message);
      return json({ success: false, error: "Servico de pagamento indisponivel." }, 500);
    }

    const periodos = tipo === "equipante"
      ? config.equipante_pricing_periods
      : config.acampante_pricing_periods;

    const precoBase = precoDoLoteVigente(periodos);

    // De proposito NAO existe valor padrao aqui. As colunas valor_acampante /
    // valor_equipante estao com 15000 em producao e a tela as trata como
    // reais -- usa-las como fallback cobraria R$ 15.000,00 de alguem. Se
    // nenhum lote cobre a data de hoje, isso e erro de configuracao: melhor
    // recusar de forma visivel do que emitir uma cobranca errada.
    if (precoBase === null) {
      console.error(`[pix] nenhum lote vigente para ${tipo} -- verificar configuracoes`);
      return json(
        {
          success: false,
          error:
            "As inscricoes nao tem um valor definido para a data de hoje. Entre em contato com a organizacao.",
        },
        422,
      );
    }

    // --- 3. Cupom (conferido no banco) ----------------------------------
    let desconto = 0;
    let cupomAplicado: string | null = null;

    if (cupomCodigo) {
      // A regra mora no banco (_cupom_para): valor fixo ou porcentagem, e o
      // cupom "so para pastores" so vale para quem esta registrado como pastor.
      const { data: res, error: cupomError } = await db.rpc("_cupom_para", {
        p_codigo: cupomCodigo,
        p_tipo: tipo,
        p_id: inscricaoId,
        p_preco: precoBase,
      });

      if (cupomError) {
        console.error("[pix] erro conferindo o cupom:", cupomError.message);
        return json({ success: false, error: "Servico de pagamento indisponivel." }, 500);
      }
      const d = Number(res?.desconto);
      if (res?.valido === true && Number.isFinite(d) && d > 0) {
        desconto = d;
        cupomAplicado = String(res.codigo);
      }
      // Cupom invalido nao derruba a cobranca: so nao aplica desconto. A tela
      // ja avisa o usuario no momento em que ele clica em "Aplicar".
    }

    // --- 3b. Desconto automatico (19/10/2026) ---------------------------
    // Pastor e infiltrado pagam 50% do preco do DIA sem digitar cupom
    // (_desconto_automatico, a partir dos cupons restritos PASTOR e
    // INFILTRADO). Vale o MAIOR entre ele e o cupom digitado.
    const { data: auto, error: autoError } = await db.rpc("_desconto_automatico", {
      p_tipo: tipo,
      p_id: inscricaoId,
      p_preco: precoBase,
    });
    if (autoError) {
      console.error("[pix] erro conferindo o desconto automatico:", autoError.message);
      return json({ success: false, error: "Servico de pagamento indisponivel." }, 500);
    }
    const descontoAuto = Number(auto?.desconto);
    if (Number.isFinite(descontoAuto) && descontoAuto > desconto && auto?.codigo) {
      desconto = descontoAuto;
      cupomAplicado = String(auto.codigo);
    }

    const valorFinal = Math.max(0, precoBase - desconto);

    // Isencao e decisao de organizador, nunca de cupom.
    if (valorFinal <= 0) {
      console.warn(`[pix] cupom ${cupomAplicado} zeraria a inscricao -- recusado`);
      return json(
        {
          success: false,
          error:
            "Este desconto cobre o valor total. A isencao precisa ser liberada pela organizacao.",
        },
        422,
      );
    }

    // Registra divergencia sem expor dado pessoal.
    if (Number.isFinite(valorDoNavegador)) {
      const enviadoEmReais = valorDoNavegador / 100;
      if (Math.abs(enviadoEmReais - valorFinal) > 0.001) {
        console.warn(
          `[pix] divergencia de valor: navegador=${enviadoEmReais.toFixed(2)} servidor=${valorFinal.toFixed(2)} tipo=${tipo}`,
        );
      }
    }

    // --- 4. Gera a cobranca no backend ----------------------------------
    const cpfFormatado = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");

    // Sem CPF e sem nome no log.
    console.log(`[pix] gerando cobranca tipo=${tipo} valor=${valorFinal.toFixed(2)}`);

    // Segredo compartilhado com o backend (09/12/2026). Enquanto o secret
    // PIX_BACKEND_SECRET nao existir, o cabecalho nao vai e o backend segue
    // aceitando sem ele -- a ordem de ligar esta no README do backend.
    const segredoBackend = Deno.env.get("PIX_BACKEND_SECRET");
    const resposta = await fetch(BACKEND_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(segredoBackend ? { "x-metanoia-secret": segredoBackend } : {}),
      },
      body: JSON.stringify({
        nome: nomePagador,
        cpf: cpfFormatado,
        valor: valorFinal.toFixed(2),
      }),
    });

    const textoResposta = await resposta.text();
    if (!resposta.ok) {
      console.error(`[pix] backend respondeu ${resposta.status}`);
      return json(
        { success: false, error: "Nao foi possivel gerar a cobranca. Tente novamente." },
        502,
      );
    }

    const dadosBackend = JSON.parse(textoResposta);
    const txid = dadosBackend?.txid;
    const pixCopiaECola = dadosBackend?.pixCopiaECola || "";
    const qrcodeImagem = dadosBackend?.qrcode || null;

    // Sem txid o webhook nunca acha essa cobranca -- a pessoa pagaria e
    // ficaria pendente pra sempre. Antes isso so virava log; agora barra.
    if (!txid) {
      console.error("[pix] backend nao retornou txid -- cobranca nao seria reconciliavel");
      return json(
        { success: false, error: "Nao foi possivel gerar a cobranca. Tente novamente." },
        502,
      );
    }
    if (!pixCopiaECola) {
      console.error("[pix] backend nao retornou o codigo copia-e-cola");
      return json(
        { success: false, error: "Nao foi possivel gerar a cobranca. Tente novamente." },
        502,
      );
    }

    // --- 5. Registra ANTES de entregar ----------------------------------
    const expiraEm = new Date();
    expiraEm.setMinutes(expiraEm.getMinutes() + minutosExpiracao);

    const { error: insertError } = await db.from("pix_sicoob").insert([{
      sicoob_id: txid,
      valor: valorFinal,
      qr_code: pixCopiaECola,
      status: "pendente",
      expires_at: expiraEm.toISOString(),
      inscricao_id: inscricaoId,
      inscricao_tipo: tipo,
      valor_base: precoBase,
      desconto,
      cupom_codigo: cupomAplicado,
    }]);

    if (insertError) {
      console.error("[pix] FALHA ao registrar pix_sicoob:", insertError.message);
      return json(
        {
          success: false,
          error:
            "Nao foi possivel registrar a cobranca. Nada foi cobrado -- tente novamente.",
        },
        500,
      );
    }

    return json({
      success: true,
      sicoob_id: txid,
      qr_code: pixCopiaECola,
      qrcode: qrcodeImagem,
      pixCopiaECola,
      valor: valorFinal,
      cupom_aplicado: cupomAplicado,
      expires_at: expiraEm.toISOString(),
    });
  } catch (error) {
    console.error("[pix] excecao nao tratada:", (error as Error)?.message);
    return json(
      { success: false, error: "Nao foi possivel gerar a cobranca. Tente novamente." },
      500,
    );
  }
});
