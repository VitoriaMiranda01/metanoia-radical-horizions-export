import React, { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet';
import { useLocation, useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import { LinkFinanceiro } from '@/components/common/AtendimentoWhatsApp';
import BotaoGrupoAcampantes from '@/components/inscricao/BotaoGrupoAcampantes';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { motion } from 'framer-motion';
import { Loader2, Copy, QrCode, CheckCircle2, AlertCircle, ArrowLeft, Tag } from 'lucide-react';
import { gerarPixSicoob } from '@/services/sicoobService';
import { QRCodeSVG } from 'qrcode.react';
import { validateCPF } from '@/utils/validation';
import { formatCPF } from '@/utils/formatters';
import { useCurrentPrice } from '@/hooks/useCurrentPrice';
import { useCouponValidation } from '@/hooks/useCouponValidation';
import { finalizeZeroValuePayment } from '@/services/paymentService';
import { updateEquipantePaymentStatus, updateAcampantePaymentStatus } from '@/services/inscricoesService';
import { consultarStatusPix } from '@/services/publicDataService';
import { emTeste } from '@/services/ambiente';
import { supabase } from '@/services/supabaseClient';
import { rotuloValor, rotuloValorEmFrase } from '@/utils/rotulosPagamento';
import { lerSessao, salvarSessao, limparSessao } from '@/utils/sessaoInscricao';
import { getEquipanteWorkflow } from '@/services/equipantesService';
import { TEXTO_PRESENCA_APOS_REUNIAO } from '@/constants/textosPresenca';
import { useDescontoAutomatico, rotuloMotivoDesconto } from '@/hooks/useDescontoAutomatico';

const formatCurrency = value => {
  if (value === null || value === undefined) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value);
};

const InscricaoPixPage = () => {
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [isFinalizingZero, setIsFinalizingZero] = useState(false);

  // Quem sai para o aplicativo do banco e volta pode encontrar a aba
  // recarregada -- e ai `location.state` some junto. A sessao gravada no
  // aparelho e o que permite retomar de onde parou, sem digitar o CPF de
  // novo. Ver utils/sessaoInscricao.
  const sessaoSalva = React.useMemo(() => lerSessao(), []);

  const tipo = location.state?.tipo || sessaoSalva?.tipo || 'acampante';
  const edicao_numero = location.state?.numero_edicao || location.state?.edicao_numero;
  const inscricaoId = location.state?.id || sessaoSalva?.id;

  // Fetch dynamic inscription value from database based on type
  const { currentPrice: inscriptionValue, loading: loadingValue, error: valueError } = useCurrentPrice(tipo, edicao_numero);
  
  const [formData, setFormData] = useState({
    nome: location.state?.nome || sessaoSalva?.nome || '',
    cpf: (location.state?.cpf || sessaoSalva?.cpf)
      ? formatCPF(location.state?.cpf || sessaoSalva.cpf)
      : ''
  });
  // A cobranca ja gerada volta junto: e ela que a pessoa foi pagar.
  const [pixData, setPixData] = useState(sessaoSalva?.cobranca || null);
  const [error, setError] = useState(null);
  // 'aguardando' | 'confirmado' | 'divergente' | 'expirado' | 'cancelado' | 'fora_da_escala'
  const [statusPagamento, setStatusPagamento] = useState('aguardando');

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [discountValue, setDiscountValue] = useState(0);
  const [couponMessage, setCouponMessage] = useState({ type: '', text: '' });
  const { validateCoupon, loading: validatingCoupon } = useCouponValidation();

  // Fica perguntando ao servidor se o pagamento caiu.
  //
  // Antes, esta tela nao tinha nenhuma confirmacao: gerava o QR Code e ficava
  // parada para sempre. A pessoa pagava, nada mudava, e ela nao tinha como
  // saber se deu certo -- so restava entrar em contato com a organizacao.
  //
  // Quem confirma de verdade e o webhook do Sicoob; aqui so consultamos o
  // resultado. Pergunta a cada 5 segundos e para assim que resolver.
  useEffect(() => {
    const txid = pixData?.txid;
    // Cancelado continua sendo consultado: se o dinheiro cair mesmo assim, a
    // tela mostra que ficou segurado (fora_da_escala).
    if (!txid || !['aguardando', 'cancelado'].includes(statusPagamento)) return undefined;

    let ativo = true;

    const perguntar = async () => {
      try {
        const r = await consultarStatusPix(txid);
        if (!ativo || !r?.encontrado) return;

        if (r.pago || r.inscricao_liberada) {
          setStatusPagamento('confirmado');
          // Pago: nao ha mais o que retomar, e deixar gravado so exporia a
          // inscricao para quem pegasse o aparelho depois.
          limparSessao();
          toast({
            title: 'Pagamento confirmado!',
            description: 'Sua inscrição está garantida.',
            className: 'bg-emerald-600 text-white'
          });
        } else if (r.status === 'divergente') {
          setStatusPagamento('divergente');
        } else if (r.status === 'fora_da_escala') {
          // Pagou um PIX de quando estava na escala, depois de sair dela: o
          // banco segurou sem confirmar (20261022d).
          setStatusPagamento('fora_da_escala');
        } else if (r.status === 'cancelado') {
          setStatusPagamento('cancelado');
        } else if (r.expirado) {
          setStatusPagamento('expirado');
        }
      } catch (err) {
        // Falha de rede não deve derrubar a tela -- segue tentando.
        console.error('Erro ao consultar status do PIX:', err?.message || err);
      }
    };

    perguntar();
    const intervalo = setInterval(perguntar, 5000);

    return () => {
      ativo = false;
      clearInterval(intervalo);
    };
  }, [pixData?.txid, statusPagamento, toast]);

  // Equipante que pagou sem ter a presenca confirmada na reuniao de escala
  // (19/10/2026): a inscricao ainda nao esta concluida, entao a tela oferece
  // voltar ao Acompanhamento da Inscricao. null = ainda nao sabemos.
  const donoEquipante = () => ({
    cpf: formData.cpf.replace(/\D/g, '') || null,
    nome: formData.nome,
    nascimento: location.state?.nascimento || sessaoSalva?.nascimento || null
  });
  const [presencaConfirmada, setPresencaConfirmada] = useState(null);
  const [reuniaoPassou, setReuniaoPassou] = useState(false);
  // presente: true/false; null se a consulta falhar (ai a tela nao afirma nada).
  const consultarPresenca = async () => {
    try {
      const situacao = await getEquipanteWorkflow(inscricaoId, donoEquipante());
      // Depois da oficial a presenca nao conta: estar nela basta (22/10/2026).
      const presente = situacao?.escala_oficial
        ? !!situacao?.escalado && !situacao?.nao_sera_escalado
        : situacao?.presenca === 'presente';
      return {
        presente,
        reuniaoPassou: !!situacao?.reuniao_leitura_passou,
        oficial: !!situacao?.escala_oficial,
        // Regra do servidor (_inscricao_concluida, 20261022c).
        concluida: !!situacao?.concluida
      };
    } catch {
      return { presente: null, reuniaoPassou: false, oficial: false, concluida: false };
    }
  };
  const [oficialLancada, setOficialLancada] = useState(false);
  const [concluidaAgora, setConcluidaAgora] = useState(false);

  useEffect(() => {
    if (statusPagamento !== 'confirmado' || tipo !== 'equipante' || !inscricaoId) return;
    let ativo = true;
    consultarPresenca().then((r) => {
      if (!ativo) return;
      setPresencaConfirmada(r.presente);
      setReuniaoPassou(r.reuniaoPassou);
      setOficialLancada(r.oficial);
      setConcluidaAgora(r.concluida);
    });
    return () => { ativo = false; };
  }, [statusPagamento, tipo, inscricaoId]);
  // Equipante sempre volta ao acompanhamento: pendente, para ver o que falta;
  // concluido, para abrir a confirmacao da portaria (21/10/2026).
  const mostrarVoltarAcompanhamento = tipo === 'equipante' && !!inscricaoId;

  // O pagamento confirmado limpa a sessao; grava de novo so o necessario para
  // a pagina do equipante abrir direto no acompanhamento.
  const voltarAoAcompanhamento = () => {
    salvarSessao({ tipo: 'equipante', id: inscricaoId, ...donoEquipante() });
    navigate('/equipante');
  };

  // Show toast if there's an error loading the pricing configuration
  useEffect(() => {
    if (valueError) {
      toast({
        title: "Aviso",
        description: `Não foi possível carregar ${rotuloValorEmFrase(tipo)}. Usando valor padrão.`,
        variant: "default"
      });
    }
  }, [valueError, toast]);

  const handleInputChange = e => {
    const { name, value } = e.target;
    if (name === 'cpf') {
      setFormData(prev => ({
        ...prev,
        [name]: formatCPF(value)
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
  };

  const validateForm = () => {
    if (!formData.nome.trim() || formData.nome.trim().length < 3) {
      toast({
        title: "Nome inválido",
        description: "Por favor, insira seu nome completo.",
        variant: "destructive"
      });
      return false;
    }
    if (formData.cpf.length !== 14 || !validateCPF(formData.cpf)) {
      toast({
        title: "CPF inválido",
        description: "Verifique os dígitos do CPF digitado.",
        variant: "destructive"
      });
      return false;
    }
    return true;
  };

  // Pastor e infiltrado: 50% automatico do preco do dia (19/10/2026). Vale o
  // maior entre ele e o cupom -- a mesma conta que o servidor faz ao cobrar.
  const descontoAuto = useDescontoAutomatico(tipo, inscricaoId, {
    cpf: location.state?.cpf || sessaoSalva?.cpf || null,
    nome: location.state?.nome || sessaoSalva?.nome || null,
    nascimento: location.state?.nascimento || sessaoSalva?.nascimento || null
  });
  const usaAutomatico = !!descontoAuto && Number(descontoAuto.desconto) >= discountValue;
  const descontoEfetivo = usaAutomatico ? Number(descontoAuto.desconto) : discountValue;
  const finalValue = Math.max(0, (inscriptionValue || 0) - descontoEfetivo);
  const isZeroValue = finalValue <= 0;

  // Devolve true se o cupom ficou aplicado (usado tambem pelo "Gerar PIX").
  const handleApplyCoupon = async () => {
    if (!couponInput) return false;
    setCouponMessage({ type: '', text: '' });
    
    // O cupom vale conforme quem e a pessoa (porcentagem e "so pastor"): vai a
    // prova de dono junto.
    const { isValid, discount, error: validationError } = await validateCoupon(couponInput, {
      tipo, id: inscricaoId,
      cpf: location.state?.cpf || sessaoSalva?.cpf || formData.cpf,
      nome: location.state?.nome || sessaoSalva?.nome || formData.nome,
      nascimento: location.state?.nascimento || sessaoSalva?.nascimento || null
    });
    if (isValid) {
      setAppliedCoupon(couponInput.trim().toUpperCase());
      setDiscountValue(discount);
      setCouponMessage({ type: 'success', text: 'Cupom aplicado com sucesso!' });
      toast({
        title: "Cupom Aplicado",
        description: `Desconto aplicado com sucesso ${tipo === 'equipante' ? 'à taxa de alimentação' : 'ao valor da inscrição'}.`,
        className: "bg-emerald-600 text-white"
      });
      return true;
    }
    setAppliedCoupon(null);
    setDiscountValue(0);
    setCouponMessage({ type: 'error', text: validationError || 'Cupom inválido ou expirado' });
    toast({
      title: "Erro ao aplicar cupom",
      description: validationError || 'Cupom inválido ou expirado',
      variant: "destructive"
    });
    return false;
  };

  // "Tenho cupom de desconto" na tela do QR (19/10/2026): descarta a cobranca
  // gerada sem cupom e volta ao formulario para gerar outra com o desconto.
  const voltarParaUsarCupom = () => {
    setPixData(null);
    setStatusPagamento('aguardando');
    setError(null);
    salvarSessao({
      id: inscricaoId,
      tipo,
      nome: formData.nome,
      cpf: formData.cpf.replace(/\D/g, ''),
      nascimento: location.state?.nascimento || sessaoSalva?.nascimento || null,
      // salvarSessao mescla: sem isto o QR descartado voltava ao recarregar.
      cobranca: null
    });
    toast({
      title: 'QR Code descartado',
      description: 'Digite o cupom, clique em Aplicar e gere o PIX de novo. Não pague o código anterior.'
    });
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.getElementById('coupon')?.focus();
    });
  };

  const handleFinalizeZeroValue = async () => {
    if (!validateForm()) return;
    setIsFinalizingZero(true);
    
    const userId = location.state?.user_id;

    if (!inscricaoId) {
      toast({
        title: "Erro ao finalizar",
        description: "A inscrição não pôde ser identificada corretamente.",
        variant: "destructive"
      });
      setIsFinalizingZero(false);
      return;
    }

    const response = await finalizeZeroValuePayment(tipo, inscricaoId, appliedCoupon, userId,
      // Prova de dono: CPF, ou nome completo + data de nascimento para
      // quem se inscreveu sem CPF.
      { cpf: location.state?.cpf, nome: location.state?.nome,
        nascimento: location.state?.nascimento });
    
    if (response.success) {
      if (tipo === 'equipante') {
        await updateEquipantePaymentStatus(inscricaoId, 'confirmado');
      } else if (tipo === 'acampante') {
        await updateAcampantePaymentStatus(inscricaoId, 'confirmado');
      }

      toast({
        title: "Inscrição finalizada com sucesso!",
        description: "Sua inscrição gratuita foi confirmada.",
        className: "bg-emerald-600 text-white"
      });
      const situacaoEq = tipo === 'equipante' ? await consultarPresenca() : null;
      if (situacaoEq && (situacaoEq.presente !== true || situacaoEq.conduz)) {
        voltarAoAcompanhamento();
      } else {
        navigate('/');
      }
    } else {
      toast({
        title: "Erro ao finalizar",
        description: response.error || "Ocorreu um erro inesperado.",
        variant: "destructive"
      });
    }
    setIsFinalizingZero(false);
  };

  const handleSubmit = async e => {
    e.preventDefault();
    if (isZeroValue) {
      handleFinalizeZeroValue();
      return;
    }

    // Cupom digitado e nao aplicado (19/10/2026): antes o PIX saia no valor
    // cheio sem avisar. Agora aplica primeiro e para, para a pessoa conferir o
    // novo valor; cupom invalido nao gera nada.
    if (couponInput.trim() && !appliedCoupon) {
      const aplicado = await handleApplyCoupon();
      if (aplicado) {
        toast({
          title: 'Confira o novo valor',
          description: 'O cupom foi aplicado. Clique de novo em Gerar PIX para gerar no valor com desconto.',
          className: 'bg-emerald-600 text-white'
        });
      }
      return;
    }

    if (!validateForm()) return;
    setLoading(true);
    setError(null);
    try {
      const valorCentavos = Math.round(finalValue * 100);
      const descricao = `Inscrição Metanoia Radical - ${formData.nome}`;
      const data = await gerarPixSicoob(
        valorCentavos, 
        descricao, 
        formData.cpf.replace(/\D/g, ''), 
        tipo, 
        formData.nome, 
        inscricaoId, 
        appliedCoupon
      );
      
      const qrcode = data.qrcode;
      const pixCopiaECola = data.pixCopiaECola;
      
      if (pixCopiaECola) {
        setStatusPagamento('aguardando');
        // O identificador da cobranca vem como "sicoob_id" -- e ele que a
        // funcao status_pagamento_pix procura em pix_sicoob.sicoob_id.
        //
        // Aqui lia-se "data.txid", que a Edge Function nunca devolveu: o
        // valor ficava undefined, a consulta de status nem chegava a comecar
        // e a tela ficava parada para sempre, mesmo com o pagamento pago.
        // Era exatamente o sintoma relatado no teste de R$1.
        // Valor e cupom que o SERVIDOR cobrou: a tela do QR mostra estes (e
        // continuam certos quando a pessoa volta do banco).
        const cobranca = {
          qrcode, pixCopiaECola, txid: data.sicoob_id ?? data.txid,
          valor: Number.isFinite(Number(data.valor_cobrado)) ? Number(data.valor_cobrado) : finalValue,
          cupom: data.coupon_code || null
        };
        setPixData(cobranca);

        // Grava para a pessoa reencontrar este mesmo QR Code ao voltar do
        // banco, em vez de refazer o caminho todo (e gerar outra cobranca).
        salvarSessao({
          id: inscricaoId,
          tipo,
          nome: formData.nome,
          cpf: formData.cpf.replace(/\D/g, ''),
          nascimento: location.state?.nascimento || sessaoSalva?.nascimento || null,
          cobranca
        });
        toast({
          title: "PIX gerado com sucesso!",
          description: "Escaneie o QR Code ou copie o código para realizar o pagamento.",
          className: "bg-green-600 text-white"
        });
      } else {
        throw new Error('Dados do PIX incompletos retornados pelo servidor.');
      }
    } catch (err) {
      console.error("Erro ao gerar PIX:", err);
      const isOffline = err.message === 'Failed to fetch' || err.name === 'TypeError';
      const userMessage = isOffline ? 'Não foi possível conectar ao servidor de pagamentos. Verifique sua conexão ou tente novamente em alguns instantes.' : err.message;
      setError(userMessage);
      toast({
        title: "Erro ao gerar cobrança",
        description: userMessage,
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPix = () => {
    if (pixData?.pixCopiaECola) {
      navigator.clipboard.writeText(pixData.pixCopiaECola);
      toast({
        title: "Copiado!",
        description: "Código PIX Copia e Cola copiado para a área de transferência.",
        className: "bg-emerald-600 text-white"
      });
    }
  };

  const resetForm = () => {
    setFormData({ nome: '', cpf: '' });
    setPixData(null);
    setStatusPagamento('aguardando');
    setError(null);
    setAppliedCoupon(null);
    setDiscountValue(0);
    setCouponInput('');
    setCouponMessage({ type: '', text: '' });
  };

  return (
    <Layout>
      <Helmet>
        <title>Pagamento PIX - Metanoia Radical</title>
      </Helmet>

      <div className="max-w-2xl mx-auto py-12 px-4 relative">
        <motion.button 
          initial={{ opacity: 0, x: -10 }} 
          animate={{ opacity: 1, x: 0 }} 
          onClick={() => navigate('/payment-method-selection', { state: location.state })} 
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-6 group" 
          aria-label="Voltar para seleção de pagamento"
        >
          <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
          <span className="text-sm font-medium">Voltar</span>
        </motion.button>

        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-10">
          <QrCode className="w-12 h-12 text-emerald-500 mx-auto mb-4" />
          <h1 className="text-4xl font-bold text-white mb-2">PIX</h1>
          <p className="text-gray-400">Pague via QR Code ou Pix Copia e Cola.</p>
        </motion.div>

        {!pixData ? (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
            <Card className="glass-effect border-white/10 bg-black/60 shadow-2xl">
              <CardHeader>
                <CardTitle className="text-white text-xl border-b border-white/10 pb-4">
                  Dados para Cobrança
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">
                  {error && (
                    <div className="bg-red-500/20 border border-red-500/50 text-white p-4 rounded-md flex items-center gap-3">
                      <AlertCircle className="w-5 h-5 text-red-500" />
                      <p className="text-sm">{error}</p>
                    </div>
                  )}

                  {isZeroValue && !loadingValue && (
                    <div className="bg-emerald-500/20 border border-emerald-500/50 text-white p-4 rounded-md flex items-center gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                      <p className="text-emerald-400 font-medium text-sm">
                        Sua inscrição é gratuita! O cupom aplicado cobre o valor total.
                      </p>
                    </div>
                  )}

                  {/* Cupom primeiro (19/10/2026): o PIX sai no valor ja com o desconto. */}
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="coupon" className="text-gray-300 flex items-center gap-2"><Tag className="w-4 h-4" /> Cupom de Desconto</Label>
                      <div className="flex gap-2">
                        <Input 
                          id="coupon" 
                          placeholder="Digite seu cupom" 
                          value={couponInput} 
                          onChange={e => setCouponInput(e.target.value.toUpperCase())} 
                          className="bg-white/5 border-white/10 text-white placeholder:text-gray-400 uppercase focus:border-emerald-500 focus:ring-emerald-500" 
                          disabled={appliedCoupon !== null || loading || isFinalizingZero} 
                        />
                        {appliedCoupon ? (
                          <Button 
                            type="button" 
                            variant="outline" 
                            onClick={() => {
                              setAppliedCoupon(null);
                              setDiscountValue(0);
                              setCouponInput('');
                              setCouponMessage({ type: '', text: '' });
                            }} 
                            className="border-red-500/50 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                          >
                            Remover
                          </Button>
                        ) : (
                          <Button 
                            type="button" 
                            onClick={handleApplyCoupon} 
                            disabled={!couponInput || validatingCoupon || loading || isFinalizingZero} 
                            className="bg-blue-600 hover:bg-blue-700 text-white"
                          >
                            {validatingCoupon ? <Loader2 className="w-4 h-4 animate-spin" /> : "Aplicar"}
                          </Button>
                        )}
                      </div>
                      
                      {couponMessage.text && (
                        <p className={`text-sm font-medium ${couponMessage.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                          {couponMessage.text}
                        </p>
                      )}
                    </div>

                    <div className="bg-white/5 p-4 rounded-lg border border-white/10 space-y-1">
                      <Label className="text-gray-400 text-sm">{rotuloValor(tipo)}</Label>
                      <div className="flex flex-col">
                        {descontoEfetivo > 0 && (
                          <span className="text-sm text-gray-400">
                            Preço oficial de hoje:{' '}
                            <span className="line-through">{loadingValue ? "..." : formatCurrency(inscriptionValue)}</span>
                          </span>
                        )}
                        <span className="text-2xl font-bold text-emerald-400">
                          {loadingValue ? "Carregando..." : (isZeroValue ? "R$ 0,00" : formatCurrency(finalValue))}
                        </span>
                        {descontoEfetivo > 0 && (
                          <span className="text-emerald-500 text-sm font-medium mt-1">
                            {usaAutomatico ? `${rotuloMotivoDesconto(descontoAuto)} já aplicado` : 'Desconto do cupom'}: -{formatCurrency(descontoEfetivo)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="nome" className="text-gray-300">Nome Completo</Label>
                    <Input 
                      id="nome" 
                      name="nome" 
                      placeholder="Ex: João da Silva" 
                      value={formData.nome} 
                      onChange={handleInputChange} 
                      disabled={loading || isFinalizingZero} 
                      className="bg-white/5 border-white/10 text-white placeholder:text-gray-400 focus:border-emerald-500 focus:ring-emerald-500" 
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="cpf" className="text-gray-300">CPF</Label>
                    <Input 
                      id="cpf" 
                      name="cpf" 
                      placeholder="000.000.000-00" 
                      value={formData.cpf} 
                      onChange={handleInputChange} 
                      maxLength={14} 
                      disabled={loading || isFinalizingZero} 
                      className="bg-white/5 border-white/10 text-white placeholder:text-gray-400 focus:border-emerald-500 focus:ring-emerald-500" 
                    />
                  </div>

                  {isZeroValue && !loadingValue ? (
                    <Button 
                      type="button" 
                      onClick={handleFinalizeZeroValue}
                      disabled={isFinalizingZero} 
                      className="w-full h-14 text-lg font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-all duration-300 shadow-[0_0_15px_rgba(5,150,105,0.3)] hover:shadow-[0_0_25px_rgba(5,150,105,0.5)] mt-4 flex items-center justify-center gap-2"
                    >
                      {isFinalizingZero ? (
                        <>
                          <Loader2 className="w-6 h-6 mr-2 animate-spin" />
                          Finalizando...
                        </>
                      ) : "Finalizar inscrição"}
                    </Button>
                  ) : (
                    <Button 
                      type="submit" 
                      disabled={loading || loadingValue} 
                      className="w-full h-14 text-lg font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-all duration-300 shadow-[0_0_15px_rgba(5,150,105,0.3)] hover:shadow-[0_0_25px_rgba(5,150,105,0.5)] mt-4 flex items-center justify-center gap-2"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-6 h-6 mr-2 animate-spin" />
                          Gerando PIX...
                        </>
                      ) : couponInput.trim() && !appliedCoupon
                        ? "Aplicar cupom e conferir o valor"
                        : `Gerar PIX de ${loadingValue ? '...' : formatCurrency(finalValue)}`}
                    </Button>
                  )}
                </form>
              </CardContent>
            </Card>
          </motion.div>
        ) : statusPagamento === 'confirmado' ? (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}>
            <Card className="glass-effect border-emerald-500/40 bg-black/60 shadow-[0_0_40px_rgba(5,150,105,0.25)] overflow-hidden">
              <CardContent className="p-10 text-center space-y-6">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 200, damping: 15 }}
                  className="w-20 h-20 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center mx-auto"
                >
                  <CheckCircle2 className="w-12 h-12 text-emerald-400" />
                </motion.div>

                <div className="space-y-2">
                  <h2 className="text-3xl font-bold text-white">Pagamento confirmado!</h2>
                  <p className="text-gray-300">
                    Recebemos o seu PIX de <strong className="text-emerald-400">{formatCurrency(finalValue)}</strong>.
                  </p>
                  {/* A confirmacao da inscricao (portaria) so sai com a escala
                      oficial lancada e a pessoa nela (20261022c). */}
                  {tipo === 'equipante' && concluidaAgora ? (
                    <p className="text-emerald-200 text-sm">
                      Sua inscrição está confirmada! Em “Acompanhamento da Inscrição” você abre a confirmação para apresentar na portaria.
                    </p>
                  ) : tipo === 'equipante' && oficialLancada && presencaConfirmada === false ? (
                    <p className="text-amber-200 text-sm">
                      Seu nome não está na escala oficial. Procure a coordenação do projeto.
                    </p>
                  ) : tipo === 'equipante' && presencaConfirmada === false ? (
                    <p className="text-amber-200 text-sm">
                      {reuniaoPassou
                        ? TEXTO_PRESENCA_APOS_REUNIAO
                        : 'Falta confirmar a sua presença na reunião de leitura de escala.'}{' '}
                      A confirmação da inscrição é liberada quando a escala oficial for lançada.
                    </p>
                  ) : tipo === 'equipante' && presencaConfirmada === true && !oficialLancada ? (
                    <p className="text-gray-300 text-sm">
                      Pagamento registrado. A confirmação da inscrição é liberada quando a escala oficial for lançada.
                    </p>
                  ) : (
                    <p className="text-gray-400 text-sm">
                      Sua inscrição está garantida. Nos vemos no Metanoia! 🙌
                    </p>
                  )}
                </div>

                <div className="bg-white/5 border border-white/10 rounded-lg p-4 text-left space-y-1">
                  <p className="text-gray-400 text-sm">Inscrição de</p>
                  <p className="text-white font-medium">{formData.nome}</p>
                </div>

                {tipo === 'acampante' && (
                  <BotaoGrupoAcampantes cpf={formData.cpf} txid={pixData?.txid} />
                )}

                {mostrarVoltarAcompanhamento && (
                  <Button
                    onClick={voltarAoAcompanhamento}
                    className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                  >
                    Voltar ao Acompanhamento da Inscrição
                  </Button>
                )}
                <Button
                  onClick={() => navigate('/')}
                  variant={mostrarVoltarAcompanhamento ? 'outline' : 'default'}
                  className={mostrarVoltarAcompanhamento
                    ? 'w-full h-12'
                    : 'w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold'}
                >
                  Voltar para o início
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <Card className="glass-effect border-emerald-500/30 bg-black/60 shadow-[0_0_30px_rgba(5,150,105,0.15)] overflow-hidden">
              <div className="bg-emerald-600/20 p-4 border-b border-emerald-500/30 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                <h2 className="text-xl font-bold text-white">Cobrança Gerada</h2>
              </div>

              {statusPagamento === 'aguardando' && (
                <div className="bg-blue-500/10 border-b border-blue-500/30 px-4 py-3 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 text-blue-400 animate-spin shrink-0" />
                  <p className="text-blue-300 text-sm font-medium">
                    Aguardando o pagamento — esta tela confirma sozinha
                  </p>
                </div>
              )}

              {statusPagamento === 'expirado' && (
                <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-3 text-center">
                  <p className="text-amber-300 text-sm font-medium">
                    Esta cobrança expirou. Se você já pagou, fale com a organização —
                    seu pagamento será localizado. Caso contrário, gere uma nova cobrança abaixo.
                  </p>
                </div>
              )}

              {statusPagamento === 'divergente' && (
                <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-3 text-center">
                  <p className="text-amber-300 text-sm font-medium">
                    Recebemos um pagamento com valor diferente do cobrado. A organização vai
                    conferir e liberar sua inscrição — não é preciso pagar de novo.
                  </p>
                </div>
              )}

              {/* Saiu da escala depois de gerar o PIX (20261022d). */}
              {statusPagamento === 'cancelado' && (
                <div className="bg-red-500/10 border-b border-red-500/30 px-4 py-3 text-center">
                  <p className="text-red-300 text-sm font-medium">
                    Esta cobrança foi cancelada porque você não está mais na escala. Não pague este
                    código. Procure a coordenação do projeto.
                  </p>
                </div>
              )}

              {statusPagamento === 'fora_da_escala' && (
                <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-3 text-center">
                  <p className="text-amber-300 text-sm font-medium">
                    Recebemos o seu pagamento, mas você não está na escala. A inscrição não foi
                    confirmada: procure a coordenação do projeto para combinar a devolução.
                  </p>
                </div>
              )}

              <CardContent className="p-8 text-center space-y-8">
                <div className="space-y-2">
                  <p className="text-gray-300 text-sm uppercase tracking-wider font-semibold">
                    Valor a Pagar
                  </p>
                  <p className="text-4xl font-bold text-emerald-400">
                    {formatCurrency(pixData.valor ?? finalValue)}
                  </p>
                  {pixData.cupom && (
                    <p className="text-emerald-300 text-sm flex items-center justify-center gap-1.5">
                      <Tag className="w-4 h-4" />
                      {/* So no domingo (20261025c): o "cupom" e o desconto automatico de 50%. */}
                      {pixData.cupom === 'SO_DOMINGO' ? 'Taxa de quem vai só no domingo (50%)' : `Cupom ${pixData.cupom} aplicado`}
                    </p>
                  )}
                  <p className="text-gray-400 text-sm">Titular: {formData.nome}</p>
                </div>

                {/* Cobranca cancelada ou segurada: o codigo some para ninguem pagar. */}
                {!['cancelado', 'fora_da_escala'].includes(statusPagamento) && (<>
                <div className="flex flex-col items-center bg-white p-6 rounded-xl max-w-[280px] mx-auto shadow-inner">
                  {pixData.qrcode?.startsWith('data:') ? (
                    <img src={pixData.qrcode} alt="QR Code PIX" className="w-full h-auto object-contain" />
                  ) : (
                    <QRCodeSVG value={pixData.pixCopiaECola} size={220} />
                  )}
                </div>

                <div className="space-y-4">
                  <p className="text-gray-300 font-medium">
                    Ou utilize a opção Pix Copia e Cola:
                  </p>

                  <div className="flex flex-col gap-2 max-w-md mx-auto">
                    <textarea readOnly value={pixData.pixCopiaECola} rows={3} onClick={e => e.target.select()} className="w-full bg-black/50 border border-white/20 text-emerald-300 font-mono text-xs p-3 rounded-lg resize-none break-all" />
                    <Button onClick={handleCopyPix} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white">
                      <Copy className="w-4 h-4 mr-2" />
                      Copiar código completo
                    </Button>
                  </div>
                </div>
                </>)}

                {/* Ambiente de teste: o PIX e ficticio; este botao faz o que o
                    aviso do Sicoob faz no oficial (services/ambiente.js). */}
                {emTeste() && pixData?.txid && (
                  <div className="max-w-md mx-auto rounded-lg border border-orange-500/50 bg-orange-500/10 p-4 space-y-2">
                    <p className="text-sm text-orange-200">
                      Ambiente de teste: este código não é um PIX de verdade. Use o botão para
                      simular que o pagamento caiu — a tela confirma em alguns segundos.
                    </p>
                    <Button
                      onClick={async () => {
                        const { data, error } = await supabase.rpc('simular_pagamento_pix', { p_sicoob_id: pixData.txid });
                        if (error || !data?.ok) {
                          toast({ title: 'Não deu para simular', description: error?.message || data?.erro, variant: 'destructive' });
                        } else {
                          toast({ title: 'Pagamento simulado', description: 'Aguarde a confirmação na tela.' });
                        }
                      }}
                      className="w-full bg-orange-500 hover:bg-orange-600 text-black font-semibold"
                    >
                      Simular pagamento (teste)
                    </Button>
                  </div>
                )}

                {/* Gerou sem cupom e tinha um: descarta este QR e gera outro com o desconto. */}
                {!pixData.cupom && statusPagamento === 'aguardando' && (
                  <div className="max-w-md mx-auto rounded-lg border border-blue-500/40 bg-blue-500/10 p-4 space-y-2">
                    <p className="text-sm text-blue-100">
                      Tem cupom de desconto? Gere o PIX de novo com o cupom, antes de pagar.
                      Este código será descartado — não pague ele.
                    </p>
                    <Button type="button" onClick={voltarParaUsarCupom}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white">
                      <Tag className="w-4 h-4 mr-2" /> Tenho cupom de desconto
                    </Button>
                  </div>
                )}

                <div className="pt-6 border-t border-white/10">
                  <Button variant="ghost" onClick={resetForm} className="text-gray-400 hover:text-white hover:bg-white/5">
                    Gerar nova cobrança
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        <LinkFinanceiro className="mt-8" />
      </div>
    </Layout>
  );
};

export default InscricaoPixPage;