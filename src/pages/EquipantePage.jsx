import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { motion } from 'framer-motion';
import { Helmet } from 'react-helmet';
import { useToast } from '@/components/ui/use-toast';
import { RefreshCw, Lock, CheckCircle, FlaskConical } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '@/components/Layout';
import CampoDataNascimento from '@/components/inscricao/CampoDataNascimento';
import DadosPessoais from '@/components/inscricao/DadosPessoais';
import InfoEclesiasticas from '@/components/inscricao/InfoEclesiasticas';
import InfoSaude from '@/components/inscricao/InfoSaude';
import DadosComplementaresEquipante from '@/components/inscricao/DadosComplementaresEquipante';
import AreasDeTrabalho from '@/components/inscricao/AreasDeTrabalho';
import AvisoPrivacidadeEquipante from '@/components/inscricao/AvisoPrivacidadeEquipante';
import QuadroPendencias from '@/components/inscricao/QuadroPendencias';
import ResponsavelMenor from '@/components/inscricao/ResponsavelMenor';
import { escolheuSaude, problemaEspecialidade } from '@/constants/especialidadesSaude';
import { FRASES_AREAS_EXTRA_DOMINGO } from '@/constants/areasExtra';
import { useInscricoesStatus } from '@/hooks/useInscricoesStatus';
import { criarInscricao, buscarFichaAnterior, verificarCPF } from '@/services/inscricoesService';
import { problemaTelefone } from '@/utils/telefone';
import { problemaNomePessoa } from '@/utils/nomePessoa';
import { conferirInscricao } from '@/utils/validacoesInscricao';
import { pendenciasDoFormulario } from '@/utils/pendenciasDoFormulario';
import { validateCPF } from '@/utils/validation';
import { calcularIdade } from '@/utils/formatters';
import { getEquipanteWorkflow, getConfirmacaoPortaria } from '@/services/equipantesService';
import ConfirmacaoPortaria from '@/components/equipante/ConfirmacaoPortaria';
import { lerSessao, salvarSessao, limparSessao } from '@/utils/sessaoInscricao';
import { lerRascunho, salvarRascunho, apagarRascunho, aplicarRascunho } from '@/utils/rascunhoInscricao';
import { IGREJA_DIVERSOS, igrejaEhOutra, igrejaSeparaGrupoEEbd } from '@/constants/igrejas';
import { useOpcoesDeIgreja } from '@/hooks/useOpcoesDeIgreja';
import { liberacaoDeTesteValida, fetchJanelaDomingo } from '@/services/publicDataService';
import VerificacaoCPF from '@/components/common/VerificacaoCPF';
import EscolherDiasEquipante from '@/components/inscricao/EscolherDiasEquipante';
import TagSoDomingo from '@/components/common/TagSoDomingo';
import ComunicadoOcorrencia from '@/components/inscricao/ComunicadoOcorrencia';
import CodigoInscricao from '@/components/inscricao/CodigoInscricao';
import { comunicadoDoCpf } from '@/services/ocorrenciasService';
import AcessoCadastro from '@/components/equipante/AcessoCadastro';
import EquipanteWorkflowStatus from '@/components/equipante/EquipanteWorkflowStatus';

// O banco guarda boolean; o formulario usa 'SIM'/'NAO'. Sem esta traducao a
// ficha voltava com os menus em branco -- e pior: "Congrega em alguma
// igreja?" em branco esconde o campo da igreja, entao a pessoa perdia a
// igreja dela sem perceber.
const simNao = (v) => (v === true ? 'SIM' : v === false ? 'NÃO' : '');

const mapDbToFormData = (dbData) => {
  if (!dbData) return {};

  return {
    // Dados pessoais
    id: dbData.id || '',
    cpf: dbData.cpf || '',
    nome: dbData.nome || '',
    sexo: dbData.sexo || '',
    whatsapp: dbData.whatsapp || '',
    telefoneResidencial: dbData.telefone_residencial || '',
    dataNascimento: dbData.data_nascimento || '',
    nacionalidade: dbData.nacionalidade || '',

    // Saúde
    temProblemaSaude: simNao(dbData.tem_problema_saude),
    condicoesMedicas: dbData.condicoes_medicas || '',
    temRestricaoAlimentar: simNao(dbData.tem_restricao_alimentar),
    restricoesAlimentares: dbData.restricoes_alimentares || '',

    // Igreja
    // "84 - DIVERSOS" nao existe mais para equipante: a ficha antiga volta com
    // a igreja em branco e a pessoa precisa escolher a de verdade.
    igreja: dbData.igreja === IGREJA_DIVERSOS ? '' : (dbData.igreja || ''),
    igrejaOutra: dbData.igreja_outra || '',
    // e_pastor e boolean no banco, mas o campo na tela e uma LISTA de cargos.
    // Do boolean nao da para saber qual cargo era, entao a pessoa responde de
    // novo em vez de a gente chutar. (O cargo em si vive em cargo_igreja, que
    // volta certo logo abaixo.)
    ePastor: '',
    ePastorOutro: dbData.e_pastor_outro || '',
    pastor: dbData.pastor_nome || '',
    estaAfastado: simNao(dbData.esta_afastado),
    cargoIgreja: dbData.cargo_igreja || '',
    cargoIgrejaOutro: dbData.cargo_igreja_outro || '',

    // Participação
    frequentaGrupoCuidado: simNao(dbData.frequenta_grupo_cuidado),
    // Igreja 64 (20261026f): as duas perguntas voltam SEMPRE em branco, de
    // proposito -- a pessoa informa de novo a cada inscricao.
    grupoCuidado: '', liderGrupoCuidado: '', frequentaEbd: '',

    // Habilidades
    voceCanta: simNao(dbData.voce_canta),
    // Idem e_pastor: a lista tem VIOLÃO, TECLADO etc, e o banco guarda so
    // "toca ou nao toca". "Nao toca" volta; "toca" a pessoa escolhe de novo.
    tocaInstrumento: dbData.toca_instrumento === false ? 'NÃO' : '',

    // Familiar
    // Mesma coisa: o banco guarda "tem familiar trabalhando (sim/nao)", nao
    // o parentesco. "Nao tenho" volta; o resto e perguntado de novo.
    familiarTrabalhando: dbData.familiar_trabalhando === false ? 'NÃO TENHO' : '',
    familiarTrabalhandoOutro: dbData.familiar_trabalhando_outro || '',
    parentesco: dbData.parentesco || '',
    familiarNome: dbData.familiar_nome || '',

    // Acampante
    qualRadicalAcampante: dbData.qual_radical_acampante || '',
    qualRadicalAcampanteOutro: dbData.qual_radical_acampante_outro || '',

    // Experiência
    numeroEdicaoParticipou: dbData.numero_edicao_participou || '',
    jaTrabalhouEquipe: simNao(dbData.ja_trabalhou_equipe),
    edicaoTrabalhou: dbData.edicao_trabalhou || '',

    // Autorização
    autorizacaoImagemEquipante: dbData.autorizacao_imagem ?? false,
    autorizacaoImagem: dbData.autorizacao_imagem ?? false,

    // Emergência
    contatoEmergencia: dbData.contato_emergencia_nome || '',
    telefoneEmergencia: dbData.contato_emergencia_telefone || '',
    // Menor (20261104d): o responsavel volta; o acompanhante e por edicao.
    responsavelNome: dbData.responsavel_nome || '',
    responsavelWhatsapp: dbData.responsavel_whatsapp || '',
    acompanhanteNome: '', acompanhanteWhatsapp: '',

    // Áreas de trabalho
    areaTrabalhoOpcao1: dbData.area_trabalho_opcao1 || '',
    areaTrabalhoOpcao2: dbData.area_trabalho_opcao2 || '',
    areaTrabalhoOpcao3: dbData.area_trabalho_opcao3 || '',
    areaTrabalhoExtra: dbData.area_trabalho_extra || '',
    areasTrabalhoExtra: dbData.area_trabalho_extra || [],
    especialidadeSaude: dbData.especialidade_saude || '',
    especialidadeSaudeOutro: dbData.especialidade_saude_outro || '',
    especialidadesSaudeAdicionais: dbData.especialidades_saude_adicionais || [],

    // Outros
    metodoPagamento: dbData.metodo_pagamento || '',
  };
};

// "Não sou ... — sair" (16/10/2026): nome e primeiro sobrenome, sem expor o
// nome completo. "Ana de Souza Lima" -> "Ana de Souza".
const PARTICULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'di', 'du', 'del']);
const nomeESobrenome = (nome) => {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length <= 1) return partes[0] || '';
  const sobrenome = PARTICULAS.has(partes[1].toLowerCase()) && partes[2]
    ? `${partes[1]} ${partes[2]}` : partes[1];
  return `${partes[0]} ${sobrenome}`;
};

const EquipantePage = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  // OUTRA so existe ate a virada de edicao.
  const { permiteOutra, exigeFichaCompleta } = useOpcoesDeIgreja();
  const navigate = useNavigate();
  const { equipantesAbertos, loteEquipanteHoje, loading: loadingStatus } = useInscricoesStatus();

  // SESSAO DE TESTE
  // ---------------
  // Com as inscricoes fechadas, uma chave na URL (?chave=...) abre o
  // formulario para quem tem a chave -- e so para essa pessoa. Serve para a
  // organizacao percorrer o cadastro a mao antes de abrir para o publico.
  //
  // A chave nao mora no codigo: vive numa tabela do banco, com prazo de
  // validade. Aqui so perguntamos "vale?" e usamos a resposta para escolher
  // entre o formulario e a tela de encerradas. Quem barra de verdade e o
  // servidor, em criar_inscricao, que exige a mesma chave -- burlar esta
  // tela nao cria inscricao nenhuma.
  const [parametros] = useSearchParams();
  const chaveTeste = parametros.get('chave');
  const [sessaoDeTeste, setSessaoDeTeste] = useState(false);

  useEffect(() => {
    let vivo = true;
    if (!chaveTeste) return undefined;
    liberacaoDeTesteValida(chaveTeste, 'equipante').then((vale) => {
      if (vivo) setSessaoDeTeste(vale);
    });
    return () => { vivo = false; };
  }, [chaveTeste]);

  // O portao efetivo do cadastro novo, usado no lugar de equipantesAbertos.
  // Sem lote de preco hoje nao ha como pagar: nem a chave de teste abre o
  // cadastro (20261104e; o servidor recusa com SEM_LOTE_HOJE).
  const podeCadastrar = (equipantesAbertos || sessaoDeTeste) && loteEquipanteHoje;

  // Inscricao "só no domingo" (20261025c): janela propria, por padrao de
  // segunda a quarta da semana do evento. Aberta, quem ainda nao tem
  // inscricao nesta edicao escolhe antes do formulario: todos os dias ou so
  // domingo. Quem barra de verdade e criar_inscricao.
  const [janelaDomingo, setJanelaDomingo] = useState(null);
  useEffect(() => {
    let vivo = true;
    fetchJanelaDomingo().then((j) => { if (vivo) setJanelaDomingo(j || { aberta: false }); });
    return () => { vivo = false; };
  }, []);
  const podeDomingo = (!!janelaDomingo?.aberta || sessaoDeTeste) && loteEquipanteHoje;
  // Para onde vai cada escolha: { todos, domingo } (passos da tela).
  const [destinosDias, setDestinosDias] = useState(null);
  const [debitoPendente, setDebitoPendente] = useState(null);
  const dataCurta = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().slice(0, 2).join('/') : '');

  const [currentStep, setCurrentStep] = useState('verificacao');
  const [inscricaoData, setInscricaoData] = useState(null);

  // Reinscricao pelo CPF (04/11/2026): o formulario veio com a ficha de uma
  // edicao anterior. Liga as notas de pendencia nos campos.
  const [fichaAnterior, setFichaAnterior] = useState(false);

  // "Não tenho CPF": depois do nome vem uma tela pedindo a data de
  // nascimento. Sem ela bastaria saber o nome de alguém para abrir a
  // inscrição dessa pessoa -- e nome de gente não é segredo. A data fica
  // guardada porque o servidor a exige em TODA chamada seguinte: situação,
  // forma de pagamento, autorização dos pais.
  const [verificacao, setVerificacao] = useState(null);
  const [nascimentoConfirmado, setNascimentoConfirmado] = useState('');
  const [nascimentoDigitado, setNascimentoDigitado] = useState('');
  const [conferindoNascimento, setConferindoNascimento] = useState(false);
  const [erroNascimento, setErroNascimento] = useState('');

  const [formData, setFormData] = useState({
    cpf: '', semCpf: false, nacionalidade: '', nome: '', dataNascimento: '', sexo: '',
    whatsapp: '', telefoneResidencial: '',
    temProblemaSaude: '', condicoesMedicas: '',
    temRestricaoAlimentar: '', restricoesAlimentares: '',
    igreja: '',
    igrejaOutra: '', ePastor: '', ePastorOutro: '', pastor: '', estaAfastado: '',
    cargoIgreja: '', cargoIgrejaOutro: '',
    frequentaGrupoCuidado: '',
    grupoCuidado: '', liderGrupoCuidado: '', frequentaEbd: '',
    voceCanta: '', tocaInstrumento: '',
    familiarTrabalhando: '', familiarTrabalhandoOutro: '',
    parentesco: '', familiarNome: '',
    qualRadicalAcampante: '', qualRadicalAcampanteOutro: '',
    numeroEdicaoParticipou: '', jaTrabalhouEquipe: '',
    edicaoTrabalhou: '',
    autorizacaoImagemEquipante: false,
    autorizacaoImagem: false,
    contatoEmergencia: '', telefoneEmergencia: '',
    responsavelNome: '', responsavelWhatsapp: '', acompanhanteNome: '', acompanhanteWhatsapp: '',
    areaTrabalhoOpcao1: '', areaTrabalhoOpcao2: '', areaTrabalhoOpcao3: '',
    areasTrabalhoExtra: [],
    especialidadeSaude: '', especialidadeSaudeOutro: '', especialidadesSaudeAdicionais: [],
    metodoPagamento: '',
    soDomingo: false,
    codigoInscricao: '',
    presenteReuniao: null,
    justificativaAusencia: '',
  });

  // Presenca na reuniao de inscricao (08/11/2026, migration 20261108b; antes
  // so o codigo, 20261107a): todo equipante (todos os dias e So Domingo)
  // responde se esta na reuniao. Sim = codigo; Nao = justificativa (50+).
  // Quem nao tem pendencia na ficha responde logo depois do CPF (passo
  // 'codigo'); quem tem, so no fim do formulario, depois de corrigir tudo
  // (codigoNoFim).
  const [codigoNoFim, setCodigoNoFim] = useState(false);
  const presencaRespondida = formData.presenteReuniao === true
    ? !!formData.codigoInscricao
    : formData.presenteReuniao === false && !!formData.justificativaAusencia;
  const registrarPresenca = ({ presente, codigo, justificativa }) =>
    setFormData(prev => ({
      ...prev,
      presenteReuniao: presente,
      codigoInscricao: presente ? codigo : '',
      justificativaAusencia: presente ? '' : justificativa,
    }));
  const limparPresenca = { codigoInscricao: '', presenteReuniao: null, justificativaAusencia: '' };

  // Antes do formulario (novo ou reinscricao): na janela do domingo, pergunta
  // os dias; fora dela, segue direto para `todos` (que ja vem resolvido com as
  // inscricoes abertas ou fechadas).
  const seguirParaCadastro = (todos, domingo = 'formulario', { codigoDepois = false } = {}) => {
    setCodigoNoFim(codigoDepois);
    if (todos === 'formulario' && !codigoDepois) todos = 'codigo';
    if (domingo === 'formulario' && !codigoDepois) domingo = 'codigo';
    if (podeDomingo) {
      setDestinosDias({ todos, domingo });
      setCurrentStep('escolher-dias');
      return;
    }
    setFormData(prev => ({ ...prev, soDomingo: false }));
    setCurrentStep(todos);
  };

  const escolherDias = (escolha) => {
    const soDomingo = escolha === 'domingo';
    setFormData(prev => ({ ...prev, soDomingo }));
    // Ja respondeu a presenca e so trocou os dias: nao pergunta de novo.
    const destino = soDomingo ? destinosDias.domingo : destinosDias.todos;
    setCurrentStep(destino === 'codigo' && presencaRespondida ? 'formulario' : destino);
  };

  // RASCUNHO DO FORMULARIO (09/11/2026, ver utils/rascunhoInscricao)
  // Ao abrir o formulario, procura o rascunho deste CPF e preenche com ele.
  // So depois disso comeca a gravar -- senao a primeira gravacao apagaria o
  // rascunho com o formulario ainda vazio.
  const cpfDigitos = String(formData.cpf || '').replace(/\D/g, '');
  const rascunhoConferidoPara = useRef(null);
  const rascunhoProntoPara = useRef(null);
  const formAntesDoRascunho = useRef(null);
  const ultimoFormData = useRef(formData);
  ultimoFormData.current = formData;
  const [rascunhoRecuperado, setRascunhoRecuperado] = useState(null);

  useEffect(() => {
    if (currentStep !== 'formulario' || cpfDigitos.length !== 11) return undefined;
    if (rascunhoConferidoPara.current === cpfDigitos) return undefined;
    rascunhoConferidoPara.current = cpfDigitos;
    let vivo = true;
    lerRascunho(cpfDigitos)
      .then((r) => {
        if (!vivo || !r) return;
        setFormData((prev) => {
          formAntesDoRascunho.current = prev;
          return aplicarRascunho(prev, r);
        });
        setRascunhoRecuperado({ salvoEm: r.salvoEm });
      })
      .catch(() => {})
      .finally(() => { if (vivo) rascunhoProntoPara.current = cpfDigitos; });
    return () => {
      vivo = false;
      // Saiu antes de terminar a leitura: confere de novo na proxima vez.
      if (rascunhoProntoPara.current !== cpfDigitos) rascunhoConferidoPara.current = null;
    };
  }, [currentStep, cpfDigitos]);

  useEffect(() => {
    if (currentStep !== 'formulario' || rascunhoProntoPara.current !== cpfDigitos) return undefined;
    const t = setTimeout(() => { salvarRascunho(cpfDigitos, formData); }, 400);
    return () => clearTimeout(t);
  }, [formData, currentStep, cpfDigitos]);

  // O celular pode matar a aba logo depois de ela sair da tela: grava na hora.
  useEffect(() => {
    if (currentStep !== 'formulario') return undefined;
    const gravarJa = () => {
      const f = ultimoFormData.current;
      const d = String(f.cpf || '').replace(/\D/g, '');
      if (document.visibilityState === 'hidden' && rascunhoProntoPara.current === d) salvarRascunho(d, f);
    };
    document.addEventListener('visibilitychange', gravarJa);
    window.addEventListener('pagehide', gravarJa);
    return () => {
      document.removeEventListener('visibilitychange', gravarJa);
      window.removeEventListener('pagehide', gravarJa);
    };
  }, [currentStep]);

  const comecarDoZero = () => {
    const base = formAntesDoRascunho.current;
    if (base) {
      setFormData((prev) => ({
        ...base,
        cpf: prev.cpf, semCpf: prev.semCpf, soDomingo: prev.soDomingo,
        codigoInscricao: prev.codigoInscricao, presenteReuniao: prev.presenteReuniao,
        justificativaAusencia: prev.justificativaAusencia,
      }));
    }
    apagarRascunho();
    setRascunhoRecuperado(null);
  };

  const [loading, setLoading] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  // Nome completo para a tela "Inscrição Confirmada!" (portaria). O servidor so
  // manda com a inscricao concluida (_inscricao_concluida: aprovado + taxa paga
  // + estar na escala oficial lancada).
  const [nomeDaPortaria, setNomeDaPortaria] = useState('');

  // Quem já se identificou nesta sessão não recomeça do CPF.
  //
  // Sem isto, sair para o aplicativo do banco e voltar jogava a pessoa na
  // tela inicial — o celular descarta a aba em segundo plano, e com ela some
  // tudo que estava só na memória. Relatado no primeiro pagamento real.
  //
  // So retoma no acompanhamento quem JA SE INSCREVEU nesta edicao (09/11/2026).
  // Antes a sessao era gravada logo depois do CPF, para quem tinha ficha de
  // edicao anterior: quem saia no meio do formulario (o celular descarta a aba)
  // voltava direto no acompanhamento, como se a inscricao estivesse feita, e o
  // que tinha digitado sumia. Agora a sessao so e gravada depois do envio, e a
  // volta ainda confere no servidor -- vale tambem para as sessoes antigas que
  // ja estavam gravadas nos aparelhos.
  const [retomandoSessao, setRetomandoSessao] = useState(() => !!lerSessao()?.id);
  useEffect(() => {
    const sessao = lerSessao();
    if (!sessao?.id) return;
    let vivo = true;

    const retomar = () => {
      setInscricaoData({ id: sessao.id, nome: sessao.nome, cpf: sessao.cpf });
      setFormData(prev => ({
        ...prev,
        nome: sessao.nome || prev.nome,
        cpf: sessao.cpf || prev.cpf,
        semCpf: !sessao.cpf,
        dataNascimento: sessao.nascimento || prev.dataNascimento
      }));
      if (sessao.nascimento) setNascimentoConfirmado(sessao.nascimento);
      setCurrentStep('workflow');
    };

    (async () => {
      // Sem CPF (nome + nascimento) a sessao so e gravada para quem ja esta
      // inscrito; nao ha como conferir pelo CPF, entao retoma como antes.
      if (!sessao.cpf) { retomar(); return; }
      try {
        const r = await verificarCPF(sessao.cpf, 'equipante');
        if (!vivo) return;
        if (r?.existe && r.inscrito) {
          retomar();
        } else {
          // Nao terminou a inscricao: recomeca do CPF.
          limparSessao();
        }
      } catch (err) {
        // Falha na consulta nao pode prender ninguem fora: retoma como antes.
        console.error('retomar sessao', err?.message || err);
        if (vivo) retomar();
      }
    })().finally(() => { if (vivo) setRetomandoSessao(false); });

    return () => { vivo = false; };
  }, []);

  // Guarda quem é a pessoa para a volta. Só o necessário para retomar, e por
  // 6 horas (ver utils/sessaoInscricao).
  const guardarSessao = (dados) => salvarSessao({ tipo: 'equipante', ...dados });

  // Botao "Ver confirmação" do acompanhamento: o servidor confere o dono e se a
  // inscricao esta concluida antes de entregar o nome.
  const abrirConfirmacao = async () => {
    try {
      const nome = await getConfirmacaoPortaria(inscricaoData?.id, {
        cpf: inscricaoData?.cpf || formData.cpf,
        nome: inscricaoData?.nome || formData.nome,
        nascimento: nascimentoConfirmado || null
      });
      setNomeDaPortaria(nome || '');
      setCurrentStep('confirmacao');
    } catch (e) {
      toast({ title: 'Confirmação indisponível', description: e.message, variant: 'destructive' });
    }
  };

  const [comunicado, setComunicado] = useState(null);

  const sairDaInscricao = () => {
    limparSessao();
    apagarRascunho();
    setRascunhoRecuperado(null);
    rascunhoConferidoPara.current = null;
    rascunhoProntoPara.current = null;
    setInscricaoData(null);
    setNascimentoConfirmado('');
    setNascimentoDigitado('');
    setVerificacao(null);
    setFormData(prev => ({ ...prev, cpf: '', nome: '', semCpf: false, soDomingo: false, ...limparPresenca }));
    setFichaAnterior(false);
    setCodigoNoFim(false);
    setDestinosDias(null);
    setCurrentStep('verificacao');
  };

  const continuarVerificacao = async (result) => {
    if (result.semCpf) setFormData(prev => ({ ...prev, semCpf: true }));
    // Preenche o Nome/CPF já com o que foi digitado na tela de verificação
    // anterior, pra não pedir a mesma informação de novo — mesmo padrão já
    // usado em AcampantePage.jsx. Faltava o CPF aqui: pra quem digitou CPF
    // e não tinha cadastro ainda (cai direto no "else" abaixo, sem passar
    // por mapDbToFormData), o campo ficava em branco no formulário.
    if (result.nome) setFormData(prev => ({ ...prev, nome: result.nome }));
    if (result.cpf) setFormData(prev => ({ ...prev, cpf: result.cpf }));

    const isFound = result.found || result.existe;
    const isEnrolled = result.inscrito;
    // "Inscrição Confirmada" so com pagamento + presenca confirmada (19/10/2026).
    const hasPaid = result.concluido ?? result.pagou;
    const loadedData = result.data || result.dados;

    // Quem JA PAGOU nao recebe id nem nome do servidor (verificar_inscricao
    // devolve so "existe/pago/inscrito", de proposito). Por isso este caso vem
    // primeiro e nao depende de "loadedData".
    //
    // Antes a condicao exigia loadedData, que e nulo justamente para quem
    // pagou: o equipante ja inscrito e pago caia no formulario de nova
    // inscricao, preenchia tudo de novo e so no envio recebia "Erro ao
    // processar inscricao" (o banco recusando o CPF repetido).
    // Entrou sem CPF e a ficha existe: antes de mostrar qualquer coisa,
    // confirma a data de nascimento. É ela que substitui o CPF como prova.
    // Ficha feita pela organizacao, ainda sem CPF nem nascimento: nao ha data
    // para confirmar. Entra pelo nome e completa o cadastro no acompanhamento.
    if (isFound && result.semCpf && result.completarManual && loadedData?.id) {
      setInscricaoData(loadedData);
      guardarSessao({ id: loadedData.id, nome: loadedData.nome, cpf: null });
      setCurrentStep('workflow');
      return;
    }

    if (isFound && result.semCpf && loadedData?.id) {
      setInscricaoData(loadedData);
      setVerificacao({ inscrito: isEnrolled });
      setCurrentStep('confirmar-nascimento');
      return;
    }

    if (isFound && hasPaid) {
      setNomeDaPortaria(result.nomeCompleto || '');
      setCurrentStep('sucesso');
    } else if (isFound && loadedData) {
      setInscricaoData(loadedData);

      // So guarda a sessao de quem ja esta inscrito nesta edicao. Quem tem
      // ficha anterior ainda vai preencher o formulario: guardar agora fazia a
      // volta cair no acompanhamento sem a inscricao feita (09/11/2026).
      if (isEnrolled) {
        guardarSessao({ id: loadedData.id, nome: loadedData.nome, cpf: result.cpf || null });
      }

      if (!isEnrolled && result.debito) {
        // Pagamento agendado de edicao anterior sem pagar (20261025e): nem
        // mostra o formulario; o servidor tambem recusa em criar_inscricao.
        setDebitoPendente(result.debito);
        setCurrentStep('debito');
      } else if (!isEnrolled) {
        setFormData(prev => ({
          ...prev,
          ...mapDbToFormData(loadedData)
        }));

        // Ficha de uma edicao anterior (04/11/2026, Patrick): com o CPF a
        // ficha ja vem inteira, sem pedir o nome completo. O formulario abre
        // preenchido; as pendencias da ficha aparecem nos proprios campos.
        // Com pendencia que trava, o codigo da inscricao so aparece no fim do
        // formulario, depois de corrigir (Patrick, 07/11/2026).
        let codigoDepois = false;
        if (result.cpf) {
          const r = await buscarFichaAnterior(result.cpf, null);
          if (r.ok) {
            const ficha = mapDbToFormData(r.ficha);
            setFormData(prev => ({ ...prev, ...ficha }));
            setFichaAnterior(true);
            codigoDepois = (pendenciasDoFormulario({ ...formData, ...mapDbToFormData(loadedData), ...ficha }) || [])
              .some((p) => p.bloqueia);
          }
        }
        seguirParaCadastro(podeCadastrar ? 'formulario' : 'fechadas', 'formulario', { codigoDepois });
      } else {
        if (hasPaid) {
          setCurrentStep('sucesso');
        } else {
          setCurrentStep('workflow');
        }
      }
    } else if (!isFound && !result.semCpf && result.cpf && !podeCadastrar) {
      // Inscricoes fechadas e CPF que nao esta na base (16/10/2026): antes de
      // "encerradas", pergunta se a pessoa ja tem cadastro (AcessoCadastro).
      seguirParaCadastro('tem-cadastro');
    } else {
      seguirParaCadastro(podeCadastrar ? 'formulario' : 'fechadas');
    }
  };

  // Ocorrencia anterior (20261105e): quem esta na lista le o comunicado e escreve
  // a frase antes de qualquer outra coisa, com inscricoes abertas ou fechadas.
  // Falha na consulta nao trava ninguem aqui: criar_inscricao tambem barra.
  const handleVerificationComplete = async (result) => {
    if (result.cpf && !result.semCpf) {
      try {
        const r = await comunicadoDoCpf(result.cpf);
        if (r?.pendente) {
          setComunicado({ cpf: result.cpf, texto: r.texto, resultado: result });
          setCurrentStep('comunicado');
          return;
        }
      } catch (err) {
        console.error('comunicado_do_cpf', err?.message || err);
      }
    }
    await continuarVerificacao(result);
  };

  // "Você já tem cadastro?" achou o CPF certo: segue o caminho normal da
  // verificacao, como se a pessoa tivesse digitado esse CPF na primeira tela.
  const entrarComCpfCorreto = async (cpf) => {
    try {
      const r = await verificarCPF(cpf, 'equipante');
      await handleVerificationComplete({ cpf, ...r });
    } catch (err) {
      toast({ title: 'Não deu certo', description: err.message, variant: 'destructive' });
    }
  };

  // O que a pessoa acabou de gravar na janela de cadastro (CPF, nascimento)
  // passa a servir de prova de dono daqui para frente.
  const aoAtualizarDono = (salvo) => {
    const cpf = salvo.cpf ? (formData.cpf || salvo.cpf) : (inscricaoData?.cpf || null);
    // Corrigiu o nome: ele tambem e prova de dono para quem entrou sem CPF.
    if (salvo.nome) {
      setInscricaoData(prev => ({ ...prev, nome: salvo.nome }));
      setFormData(prev => ({ ...prev, nome: salvo.nome }));
    }
    if (salvo.nascimento) {
      setNascimentoConfirmado(salvo.nascimento);
      setFormData(prev => ({ ...prev, dataNascimento: salvo.nascimento }));
    }
    guardarSessao({
      id: inscricaoData.id,
      nome: salvo.nome || inscricaoData.nome || formData.nome,
      cpf,
      nascimento: salvo.nascimento || nascimentoConfirmado || null,
    });
  };

  // Confere a data contra o SERVIDOR antes de deixar entrar. Quem decide é
  // situacao_inscricao: com a data errada ela recusa, e é essa recusa que
  // vira a mensagem aqui. A tela não confere nada por conta própria -- se
  // conferisse, bastaria burlar o navegador.
  const confirmarNascimento = async () => {
    setErroNascimento('');

    if (!nascimentoDigitado) {
      setErroNascimento('Informe a sua data de nascimento.');
      return;
    }

    setConferindoNascimento(true);
    try {
      const situacao = await getEquipanteWorkflow(inscricaoData.id, {
        cpf: null,
        nome: inscricaoData?.nome || formData.nome,
        nascimento: nascimentoDigitado
      });

      setNascimentoConfirmado(nascimentoDigitado);
      setFormData(prev => ({ ...prev, dataNascimento: nascimentoDigitado }));

      // Quem concluiu tambem vai para o acompanhamento: e la que fica o botao
      // da confirmacao da portaria (21/10/2026). A situacao acima so serve
      // para conferir a data de nascimento.
      if (situacao?.ok && verificacao?.inscrito) {
        // Sessao so para quem ja esta inscrito (09/11/2026).
        guardarSessao({
          id: inscricaoData.id,
          nome: inscricaoData?.nome || formData.nome,
          cpf: null,
          nascimento: nascimentoDigitado
        });
        setCurrentStep('workflow');
      } else {
        // Ficha de uma edição anterior. Sem CPF não dá para trazer a ficha
        // preenchida (ficha_para_reinscricao exige CPF **e** nome), então
        // segue para o formulário com o que já sabemos.
        seguirParaCadastro(podeCadastrar ? 'formulario' : 'fechadas');
      }
    } catch (err) {
      // getEquipanteWorkflow levanta com a mensagem do servidor. Aqui a causa
      // é sempre a mesma: a data não bateu.
      console.error('confirmarNascimento', err?.message || err);
      setErroNascimento('A data de nascimento não confere com esta inscrição.');
    } finally {
      setConferindoNascimento(false);
    }
  };

  // Pendencias da ficha anterior, recalculadas a cada mudanca (a nota some
  // quando a pessoa corrige). So para quem entrou com ficha anterior.
  const pendencias = useMemo(
    () => (fichaAnterior ? pendenciasDoFormulario(formData) : null),
    [fichaAnterior, formData]
  );
  const irParaCampo = (id) => {
    const el = document.getElementById(id) || document.getElementsByName(id)[0];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try { el.focus({ preventScroll: true }); } catch { /* sem foco, so rola */ }
  };

  const handleChange = (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setFormData(prev => ({ ...prev, [e.target.name]: value }));
  };
  const handleSelectChange = (name, value) => setFormData(prev => ({ ...prev, [name]: value }));
  const handleCheckboxChange = (name, checked) => setFormData(prev => ({ ...prev, [name]: checked }));

  // So valida e abre o dialogo de confirmacao -- o envio de verdade so
  // acontece se o usuario confirmar em confirmarEnvio, abaixo. Pedido
  // explicito da usuaria pra evitar envio acidental, ja que a inscricao
  // nao pode mais ser editada depois de enviada.
  const handleSubmit = (e) => {
    e.preventDefault();

    // Perguntas de menu suspenso. O navegador so barra sozinho os campos de
    // digitar; estas quatro sao <Select>, e passavam em branco. Duas delas
    // fazem falta de verdade depois: o SEXO sustenta os limites de homens e
    // mulheres por area na escala, e "congrega em alguma igreja?" muda o que
    // a Direcao precisa olhar na aprovacao.
    // Dados validos (Patrick, 06/10/2026): nome so com letras, CPF de verdade.
    const problemaNome = problemaNomePessoa(formData.nome);
    if (problemaNome) {
      toast({ title: 'Confira o seu nome', description: problemaNome, variant: 'destructive' });
      document.getElementById('nome')?.focus();
      return;
    }
    if (!formData.semCpf && !validateCPF(formData.cpf)) {
      toast({ title: 'CPF inválido', description: 'Confira os números do CPF.', variant: 'destructive' });
      document.getElementById('cpf')?.focus();
      return;
    }
    // Ficha antiga que volta com OUTRA precisa escolher a igreja de verdade.
    if (!permiteOutra && formData.estaAfastado === 'SIM' && igrejaEhOutra(formData.igreja)) {
      toast({ title: 'Escolha a sua igreja', description: 'A opção "OUTRA" não existe mais nesta edição. Procure a sua igreja na lista.', variant: 'destructive' });
      document.getElementById('igreja')?.focus();
      return;
    }
    // Reinscricao pelo CPF (04/11/2026): pendencia da ficha anterior que trava
    // so passa corrigida. A nota vermelha ja esta no campo.
    const travando = (pendencias || []).filter((p) => p.bloqueia);
    if (travando.length) {
      toast({
        title: travando.length === 1 ? 'Falta corrigir 1 pendência' : `Faltam corrigir ${travando.length} pendências`,
        description: 'Os campos marcados em vermelho precisam ser corrigidos para a sua ficha ficar pronta.',
        variant: 'destructive'
      });
      irParaCampo(travando[0].campo);
      return;
    }
    if (!presencaRespondida) {
      toast({
        title: 'Falta responder sobre a reunião',
        description: 'Diga se está presente na reunião: com o código (Sim) ou com a justificativa da ausência (Não).',
        variant: 'destructive'
      });
      setCodigoNoFim(true);
      setTimeout(() => irParaCampo('codigo-inscricao'), 50);
      return;
    }
    const problemaCampo = conferirInscricao(formData, 'equipante');
    if (problemaCampo) {
      toast({ title: problemaCampo.titulo, description: problemaCampo.descricao, variant: 'destructive' });
      document.getElementById(problemaCampo.id)?.focus();
      return;
    }

    const faltando = [];
    if (!formData.sexo) faltando.push('Sexo');
    if (!formData.dataNascimento) faltando.push('Data de Nascimento');
    // Quem se inscreve sem CPF e estrangeiro: sem a nacionalidade o
    // organizador nao tem como saber quem e essa pessoa na lista.
    if (formData.semCpf && !formData.nacionalidade) faltando.push('Nacionalidade');
    if (!formData.estaAfastado) faltando.push('Congrega em alguma igreja?');
    // Quem congrega precisa dizer onde: sem igreja a ficha nao aparece para
    // nenhum parceiro aprovar (43 fichas chegaram assim ate 03/10/2026). O
    // seletor de igreja nao e um campo nativo, entao o navegador nao barra.
    if (formData.estaAfastado === 'SIM' && !(formData.igreja || '').trim()) {
      faltando.push('Igreja que frequenta');
    }
    // Escolher OUTRA sem dizer qual e nao ajuda ninguem: a ficha chegaria ao
    // organizador com "OUTRA" e mais nada.
    if (formData.estaAfastado === 'SIM' && igrejaEhOutra(formData.igreja)
        && (formData.igrejaOutra || '').trim().length < 3) {
      faltando.push('Qual é a sua igreja?');
    }
    // Ficha completa (a partir da edicao 38, 16/10/2026): quem congrega
    // informa pastor e cargo -- o servidor tambem barra.
    if (exigeFichaCompleta && formData.estaAfastado === 'SIM') {
      if (!(formData.pastor || '').trim()) faltando.push('Nome do Pastor');
      if (!formData.cargoIgreja) faltando.push('Cargo na Igreja');
      else if (formData.cargoIgreja === 'OUTRO' && !(formData.cargoIgrejaOutro || '').trim()) faltando.push('Qual é o seu cargo?');
    }
    // Igreja 64 (20261026f): Grupo de Cuidado e EBD sao obrigatorios.
    if (formData.estaAfastado === 'SIM' && igrejaSeparaGrupoEEbd(formData.igreja)) {
      if (!formData.grupoCuidado) faltando.push('Frequenta Grupo de Cuidado?');
      else if (formData.grupoCuidado === 'SIM' && !(formData.liderGrupoCuidado || '').trim()) faltando.push('Nome do líder do grupo');
      if (!formData.frequentaEbd) faltando.push('Frequenta a Escola Bíblica (EBD)?');
    }
    if (!formData.familiarTrabalhando) faltando.push('Tem algum familiar que vai trabalhar no projeto?');
    if (!formData.parentesco) faltando.push('Tem algum conhecido / familiar que vai participar como ACAMPANTE?');

    if (faltando.length > 0) {
      toast({
        title: faltando.length === 1 ? 'Falta responder uma pergunta' : `Faltam ${faltando.length} perguntas`,
        description: faltando.join(' · '),
        variant: "destructive"
      });
      return;
    }

    // WhatsApp e o unico contato do equipante: com digito faltando ou a mais
    // a organizacao nao consegue falar com a pessoa (9 fichas assim ate
    // 03/10/2026). A mascara ja evita quase tudo; isto pega o resto.
    const erroWhatsapp = problemaTelefone(formData.whatsapp, { estrangeiro: !!formData.semCpf });
    if (erroWhatsapp) {
      toast({ title: 'Confira o seu WhatsApp', description: erroWhatsapp, variant: 'destructive' });
      return;
    }

    // A data de nascimento manda no "menor de 18" (autorizacao dos pais).
    // Uma data impossivel passaria batida ate a hora de escalar.
    const idade = calcularIdade(formData.dataNascimento);
    if (idade === null || idade < 10 || idade > 100) {
      toast({
        title: 'Confira a data de nascimento',
        description: 'A idade que essa data dá não parece certa.',
        variant: "destructive"
      });
      return;
    }

    // As 3 opções de área de trabalho agora são obrigatórias: sem isso, a
    // futura alocação automática (feita na aprovação, seguindo a ordem de
    // preferência) não teria o que processar pra essa pessoa.
    // Quem vai so no domingo nao escolhe area (20261025c).
    if (!formData.soDomingo && (!formData.areaTrabalhoOpcao1 || !formData.areaTrabalhoOpcao2 || !formData.areaTrabalhoOpcao3)) {
      toast({
        title: "Áreas de trabalho obrigatórias",
        description: "Selecione suas 3 opções de área de trabalho (1ª, 2ª e 3ª) antes de continuar.",
        variant: "destructive"
      });
      return;
    }
    // Saude em alguma opcao: a especialidade e obrigatoria (18/10/2026).
    if (!formData.soDomingo && escolheuSaude(formData)) {
      const problema = problemaEspecialidade(formData.especialidadeSaude, formData.especialidadeSaudeOutro);
      if (problema) {
        toast({ title: 'Sua especialidade na saúde', description: problema, variant: 'destructive' });
        document.getElementById('inscricao-especialidade-outro')?.focus();
        return;
      }
    }

    setShowConfirmDialog(true);
  };

  const confirmarEnvio = async () => {
    setShowConfirmDialog(false);
    setLoading(true);

    try {
      let submissionData = { ...formData };
      if (submissionData.soDomingo) {
        // Ficha antiga pode ter vindo com areas da edicao passada.
        submissionData = {
          ...submissionData,
          areaTrabalhoOpcao1: '', areaTrabalhoOpcao2: '', areaTrabalhoOpcao3: '',
          areasTrabalhoExtra: (Array.isArray(submissionData.areasTrabalhoExtra) ? submissionData.areasTrabalhoExtra : [])
            .filter((f) => FRASES_AREAS_EXTRA_DOMINGO.includes(f)),
        };
      }
      if (submissionData.estaAfastado === 'NÃO') {
        submissionData.igreja = 'NÃO SE APLICA (NÃO CONGREGA)';
      }
      
      const result = await criarInscricao(submissionData, 'equipante', chaveTeste);
      if (result.codigoInvalido) {
        // O codigo foi desligado no meio do caminho (ou faltou a resposta da
        // presenca): pergunta de novo no fim.
        setFormData(prev => ({ ...prev, ...limparPresenca }));
        setCodigoNoFim(true);
        setTimeout(() => irParaCampo('codigo-inscricao'), 50);
      }
      
      if (result.success) {
        setInscricaoData(result.data);
        // Inscricao enviada: o rascunho nao serve mais.
        rascunhoProntoPara.current = null;
        apagarRascunho();
        setRascunhoRecuperado(null);

        // A inscricao existe agora: daqui em diante a volta ao site (ex.: do
        // aplicativo do banco) retoma no acompanhamento.
        if (result.data?.id) {
          // salvarSessao mescla com o que ja estava gravado: limpa antes para
          // nao herdar cobranca de outra pessoa no mesmo aparelho.
          limparSessao();
          const semCpf = !(result.data.cpf || formData.cpf);
          guardarSessao({
            id: result.data.id,
            nome: result.data.nome || formData.nome,
            cpf: result.data.cpf || formData.cpf || null,
            nascimento: semCpf ? (nascimentoConfirmado || formData.dataNascimento || null) : (nascimentoConfirmado || null),
          });
        }

        // A marca de "ja se inscreveu" NAO e mais gravada daqui: quem grava
        // e criar_inscricao, no servidor, junto com a propria inscricao.
        // Antes era um update direto na tabela -- e como quem se inscreve
        // nao esta logado, ele levava 401 em silencio. A marca nunca era
        // gravada, e ao voltar ao site a pessoa era mandada preencher o
        // formulario de novo, como se nunca tivesse se inscrito.
        toast({
          title: "Inscrição enviada!",
          description: "Acompanhe a situação dela por aqui."
        });

        setCurrentStep('workflow');
      } else {
        throw new Error(result.error);
      }
    } catch (error) {
      toast({ title: "Erro ao salvar cadastro", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const proceedToPayment = () => {
    navigate('/payment-method-selection', {
      state: {
        id: inscricaoData?.id,
        tipo: 'equipante',
        nome: inscricaoData?.nome || formData.nome,
        cpf: inscricaoData?.cpf || formData.cpf,
        // Quem entrou sem CPF provou com nome + data de nascimento; a data
        // precisa seguir junto, senao o servidor recusa o pagamento.
        nascimento: nascimentoConfirmado || null
      }
    });
  };

  if (loadingStatus || janelaDomingo === null || retomandoSessao) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-[50vh]">
          <RefreshCw className="w-8 h-8 text-white animate-spin" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Helmet>
        <title>Inscrição Equipante - Metanoia Radical</title>
      </Helmet>

      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-4xl mx-auto space-y-8 pb-20">
        <div className="mb-6">
          <h2 className="text-3xl font-bold text-white mb-2 flex items-center gap-2">
            Área do Equipante
          </h2>
        </div>

        {/* Fica bem visivel de proposito: ninguem pode confundir a sessao de
            teste com as inscricoes abertas de verdade. */}
        {sessaoDeTeste && podeCadastrar && !equipantesAbertos && (
          <div className="bg-fuchsia-500/10 border border-fuchsia-500/40 p-4 rounded-lg flex items-start gap-3">
            <FlaskConical className="w-5 h-5 text-fuchsia-300 shrink-0 mt-0.5" />
            <p className="text-fuchsia-100 text-sm">
              <strong>Sessão de teste.</strong> As inscrições continuam encerradas para o
              público — este formulário abriu só para quem tem a chave. O que for cadastrado
              aqui entra na base de verdade: apague depois do teste.
            </p>
          </div>
        )}

        {currentStep === 'verificacao' && (
          <>
            {/* Com as inscricoes fechadas a tela NAO some: quem ja se
                inscreveu precisa entrar para ver a situacao e, quando for
                escalado, pagar a taxa de alimentacao -- o que acontece
                justamente depois de as inscricoes fecharem. So o cadastro
                novo e que fica barrado. */}
            {!podeCadastrar && !podeDomingo && (
              <div className="max-w-md mx-auto mb-6 bg-amber-500/10 border border-amber-500/25 p-4 rounded-lg flex items-center justify-center gap-3">
                <Lock className="w-5 h-5 text-amber-400 shrink-0" />
                <p className="text-amber-200 text-sm text-center">
                  As inscrições de equipante estão <strong>encerradas</strong>.
                </p>
              </div>
            )}
            {podeDomingo && (
              <div className="mb-6 bg-orange-500/10 border border-orange-500/30 p-4 rounded-lg flex items-start gap-3">
                <TagSoDomingo className="mt-0.5 shrink-0" />
                <p className="text-orange-100 text-sm">
                  {!podeCadastrar && 'As inscrições para todos os dias estão encerradas, mas '}
                  {podeCadastrar ? 'A' : 'a'} inscrição para quem vai <strong>somente no domingo</strong> está
                  aberta{janelaDomingo?.fim ? ` até ${dataCurta(janelaDomingo.fim)}` : ''}. Informe seu CPF para começar.
                </p>
              </div>
            )}
            <VerificacaoCPF onVerificationComplete={handleVerificationComplete} tipo="equipante" />
          </>
        )}

        {currentStep === 'comunicado' && comunicado && (
          <ComunicadoOcorrencia
            cpf={comunicado.cpf}
            texto={comunicado.texto}
            onDeclarou={() => continuarVerificacao(comunicado.resultado)}
            onVoltar={() => setCurrentStep('verificacao')}
          />
        )}

        {currentStep === 'codigo' && (
          <CodigoInscricao
            onConcluido={(resposta) => {
              registrarPresenca(resposta);
              setCurrentStep('formulario');
            }}
            onVoltar={sairDaInscricao}
          />
        )}

        {currentStep === 'confirmar-nascimento' && (
          <Card className="glass-effect border-white/10 bg-black/40 max-w-xl mx-auto">
            <CardHeader>
              <CardTitle className="text-white flex items-center gap-2">
                <Lock className="w-5 h-5 text-blue-400" />
                Confirme que é você
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-gray-300 text-sm">
                Encontramos a inscrição de <strong className="text-white">{inscricaoData?.nome}</strong>.
                Como você entrou sem CPF, confirme a sua data de nascimento para abrir a inscrição.
              </p>

              <div className="space-y-2">
                <Label htmlFor="nascimentoConfirmacao" className="text-white">Data de nascimento</Label>
                <CampoDataNascimento
                  id="nascimentoConfirmacao"
                  max={new Date().toISOString().slice(0, 10)}
                  value={nascimentoDigitado}
                  onChange={(e) => { setNascimentoDigitado(e.target.value); setErroNascimento(''); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') confirmarNascimento(); }}
                  className="bg-white/10 border-white/20 text-white [color-scheme:dark]"
                />
                {erroNascimento && <p className="text-red-300 text-sm">{erroNascimento}</p>}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Button onClick={confirmarNascimento} disabled={conferindoNascimento} className="flex-1">
                  {conferindoNascimento ? 'Conferindo...' : 'Confirmar'}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setCurrentStep('verificacao');
                    setNascimentoDigitado('');
                    setErroNascimento('');
                  }}
                  className="flex-1 border-white/20 text-gray-300 hover:text-white"
                >
                  Voltar
                </Button>
              </div>

              <p className="text-[11px] text-gray-400">
                Sem CPF, é a data de nascimento que prova que a inscrição é sua.
              </p>
            </CardContent>
          </Card>
        )}

        {currentStep === 'tem-cadastro' && (
          <AcessoCadastro
            cpfDigitado={formData.cpf}
            onEntrarComCpf={entrarComCpfCorreto}
            onNao={() => setCurrentStep('fechadas')}
          />
        )}

        {currentStep === 'escolher-dias' && destinosDias && (
          <EscolherDiasEquipante onEscolher={escolherDias} onVoltar={sairDaInscricao} />
        )}

        {currentStep === 'debito' && (
          <div className="max-w-xl mx-auto bg-red-900/20 border border-red-500/30 rounded-lg p-10 text-center">
            <Lock className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h3 className="text-2xl font-bold text-white mb-2">Pagamento pendente</h3>
            <p className="text-gray-300">
              Ficou em aberto a taxa de alimentação da{' '}
              {(debitoPendente || []).map((ed) => `${ed}ª`).join(' e da ')} edição. Para se inscrever
              nesta edição, procure a organização para regularizar o pagamento.
            </p>
            <div className="mt-6 flex justify-center">
              <Button variant="outline" onClick={sairDaInscricao}>Voltar</Button>
            </div>
          </div>
        )}

        {currentStep === 'fechadas' && (
          <div className="max-w-xl mx-auto bg-red-900/20 border border-red-500/30 rounded-lg p-12 text-center">
            <Lock className="w-12 h-12 text-red-500 mx-auto mb-4" />
            <h3 className="text-2xl font-bold text-white mb-2">Inscrições Encerradas</h3>
            {podeDomingo && destinosDias ? (
              <p className="text-gray-300">
                As inscrições para todos os dias já foram encerradas. Se você vai somente no
                domingo, volte e escolha essa opção.
              </p>
            ) : (
              <p className="text-gray-300">
                Não encontramos inscrição com esses dados, e as inscrições de equipante já foram
                encerradas. Se você acha que se inscreveu, procure a organização.
              </p>
            )}
            <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
              {podeDomingo && destinosDias && (
                <Button onClick={() => setCurrentStep('escolher-dias')}>Escolher os dias de novo</Button>
              )}
              <Button variant="outline" onClick={() => navigate('/')}>Voltar</Button>
            </div>
          </div>
        )}

        {currentStep === 'formulario' && (
          <Card className="glass-effect border-white/10 bg-black/40">
            <CardHeader>
              <CardTitle className="text-white flex items-center gap-2 flex-wrap">
                {fichaAnterior
                  ? (formData.soDomingo ? 'Confira sua inscrição — somente domingo' : 'Confira sua inscrição')
                  : (formData.soDomingo ? 'Novo Cadastro — somente domingo' : 'Novo Cadastro')}
                {formData.soDomingo && <TagSoDomingo />}
              </CardTitle>
              {destinosDias && (
                <p className="text-sm text-gray-400">
                  Você escolheu: <strong className="text-gray-200">{formData.soDomingo ? 'somente no domingo' : 'todos os dias'}</strong>.{' '}
                  <button type="button" onClick={() => setCurrentStep('escolher-dias')}
                    className="underline text-blue-300 hover:text-blue-200">Trocar</button>
                </p>
              )}
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">
                {rascunhoRecuperado && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-100">
                    <p>
                      Recuperamos o que você já tinha preenchido
                      {rascunhoRecuperado.salvoEm
                        ? ` (salvo às ${new Date(rascunhoRecuperado.salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`
                        : ''}. Confira e continue de onde parou.
                    </p>
                    <p className="mt-1 text-emerald-200/80">
                      O que você preenche fica salvo neste aparelho por até 2 horas e é apagado quando a inscrição é enviada.
                    </p>
                    <button type="button" onClick={comecarDoZero}
                      className="mt-2 underline text-emerald-200 hover:text-white">
                      Começar do zero
                    </button>
                  </div>
                )}
                {fichaAnterior && (
                  <QuadroPendencias pendencias={pendencias} soDomingo={formData.soDomingo} onIr={irParaCampo} />
                )}
                <DadosPessoais formData={formData} handleChange={handleChange} handleSelectChange={handleSelectChange} handleCheckboxChange={handleCheckboxChange} isEquipante={true} setFormData={setFormData} pendencias={pendencias} />
                <ResponsavelMenor formData={formData} handleChange={handleChange} tipo="equipante" />
                <InfoSaude formData={formData} handleChange={handleChange} isEquipante={true} />
                <InfoEclesiasticas formData={formData} handleChange={handleChange} isEquipante={true} pendencias={pendencias} />
                <DadosComplementaresEquipante formData={formData} handleChange={handleChange} handleSelectChange={handleSelectChange} handleCheckboxChange={handleCheckboxChange} pendencias={pendencias} />
                {/* Quem vai so no domingo nao escolhe area (20261025c); das
                    areas extra, so ve a descarga do domingo (20261108a). */}
                <AreasDeTrabalho formData={formData} handleChange={handleChange} handleSelectChange={handleSelectChange}
                  soExtras={formData.soDomingo} />
                <AvisoPrivacidadeEquipante />
                {/* Presenca na reuniao no fim: so para quem tinha pendencia, e
                    so depois de corrigir todas as que travam. */}
                {codigoNoFim
                  && !(pendencias || []).some((p) => p.bloqueia) && (
                  <CodigoInscricao
                    noFormulario
                    concluido={presencaRespondida ? { presente: formData.presenteReuniao } : null}
                    onConcluido={registrarPresenca}
                  />
                )}
                <Button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white py-6 text-lg" disabled={loading}>
                  {loading ? <RefreshCw className="animate-spin mr-2" /> : formData.soDomingo ? 'Enviar inscrição para Domingo' : 'Enviar Inscrição'}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {currentStep === 'workflow' && inscricaoData && (
          <div className="flex justify-end -mb-4">
            {/* Aparelho compartilhado: quem terminou precisa conseguir sair,
                senão a próxima pessoa encontra esta inscrição aberta. */}
            <Button
              variant="ghost"
              size="sm"
              onClick={sairDaInscricao}
              className="text-gray-400 hover:text-white"
            >
              Não sou {nomeESobrenome(inscricaoData?.nome) || 'eu'} — sair
            </Button>
          </div>
        )}

        {currentStep === 'workflow' && inscricaoData && (
          <EquipanteWorkflowStatus
            equipanteId={inscricaoData.id}
            age={calcularIdade(formData.dataNascimento) ?? inscricaoData.idade}
            // Prova de dono: quem se inscreve nao esta logado, entao o
            // servidor confere o CPF (ou o nome de quem nao tem CPF) antes
            // de contar a situacao da inscricao.
            dono={{
              cpf: inscricaoData?.cpf || formData.cpf,
              nome: inscricaoData?.nome || formData.nome,
              nascimento: nascimentoConfirmado || null
            }}
            onProceedToPayment={proceedToPayment}
            onVerConfirmacao={abrirConfirmacao}
            onSair={sairDaInscricao}
            onDonoAtualizado={aoAtualizarDono}
          />
        )}

        {currentStep === 'sucesso' && (
          <ConfirmacaoPortaria nome={nomeDaPortaria} onVoltar={sairDaInscricao} />
        )}

        {/* Vinda do acompanhamento: volta para ele. */}
        {currentStep === 'confirmacao' && (
          <ConfirmacaoPortaria nome={nomeDaPortaria} onVoltar={() => setCurrentStep('workflow')} />
        )}

        <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
          <AlertDialogContent className="bg-zinc-900 border border-gray-800 text-white">
            <AlertDialogHeader>
              <AlertDialogTitle>{formData.soDomingo ? 'Enviar inscrição para Domingo' : 'Enviar inscrição'}</AlertDialogTitle>
              <AlertDialogDescription className="text-gray-400">
                {formData.soDomingo
                  ? 'Certeza que deseja enviar a inscrição para ir somente no domingo?'
                  : 'Certeza que deseja enviar a inscrição?'}
                <br />
                Não haverá como editar as informações após o envio.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="bg-red-600 hover:bg-red-700 text-white border-none">
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmarEnvio}
                className="bg-green-600 hover:bg-green-700 text-white border-none"
              >
                Confirmar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </motion.div>
    </Layout>
  );
};

export default EquipantePage;