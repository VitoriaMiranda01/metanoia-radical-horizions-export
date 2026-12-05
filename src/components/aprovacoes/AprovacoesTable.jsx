import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import BotaoOrdenar from '@/components/common/BotaoOrdenar';
import MenuFiltroColuna from '@/components/common/MenuFiltroColuna';
import { ordenarLista } from '@/utils/ordenacao';
import { Badge } from '@/components/ui/badge';
import Paginacao, { usePaginacao } from '@/components/common/Paginacao';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Users, Eye, CheckCircle, XCircle, Clock, Search, Filter, X, AlertTriangle, Download, CheckCheck, CalendarDays, Baby, StickyNote } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import ObservacaoAprovacao from '@/components/aprovacoes/ObservacaoAprovacao';
import ExportarAprovacoesDialog from '@/components/aprovacoes/ExportarAprovacoesDialog';
import AprovacaoEmLoteDialog from '@/components/aprovacoes/AprovacaoEmLoteDialog';
import { useAuth } from '@/contexts/AuthContext';
import {
  DropdownMenu,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { cn } from "@/lib/utils";
import ColumnVisibilityDropdown from '@/components/gerenciar/ColumnVisibilityDropdown';
import InscricaoCard from '@/components/aprovacoes/InscricaoCard';
import { naoCongrega, nomeDaIgreja } from '@/constants/igrejas';
import { resumoGrupoEEbd } from '@/utils/grupoCuidadoEbd';
import { casaBusca } from '@/utils/busca';
import { agruparPorIgreja, tituloDoGrupo } from '@/utils/grupoIgrejas';
import { FiltroOcorrencias } from '@/components/common/MarcaOcorrencia';
import { useOcorrencias } from '@/hooks/useOcorrencias';
import NomeComBandeira from '@/components/common/NomeComBandeira';
import SeloPastor from '@/components/common/SeloPastor';
import {
  getVisibleColumnsFromStorage,
  saveVisibleColumnsToStorage,
  COLUMN_DEFINITIONS,
  COLUNAS_DATA_HORA,
  COLUNAS_OCULTAS_PARCEIRO,
  formatarDataHora,
  formatEnderecoCompleto,
  formatAreaTrabalho
} from '@/utils/columnVisibility';

export const getStatusBadge = (status) => {
  const variants = {
    pendente: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/50',
    aprovado: 'bg-green-500/20 text-green-400 border-green-500/50',
    rejeitado: 'bg-red-500/20 text-red-400 border-red-500/50',
  };
  const labels = {
    pendente: 'Pendente',
    aprovado: 'Aprovado',
    rejeitado: 'Rejeitado'
  };

  const className = `border ${variants[status?.toLowerCase()] || 'bg-slate-500/20 text-slate-400 border-slate-500/50'}`;
  return <Badge className={className} variant="outline">{labels[status?.toLowerCase()] || status}</Badge>;
};

const formatarData = (dataString) => {
  if (!dataString) return '';
  return new Date(dataString).toLocaleDateString('pt-BR');
};

const getColumnValue = (item, key) => {
  if (key === 'endereco_completo') return formatEnderecoCompleto(item);
  if (key === 'area_trabalho') return formatAreaTrabalho(item);
  if (key === 'data_pagamento') return formatarData(item[key]);
  // Data da inscricao: a da edicao; se faltar, a do primeiro cadastro.
  if (key === 'inscrito_em') return formatarDataHora(item.inscrito_em || item.created_at);
  if (COLUNAS_DATA_HORA.includes(key)) return formatarDataHora(item[key]);
  if (typeof item[key] === 'boolean') return item[key] ? 'Sim' : 'Não';
  return String(item[key] || '');
};

const ColumnHeader = ({ title, filterKey, filters, handleFilterChange, data, ordem, onOrdenar }) => {
  const selectedValues = filters[filterKey] || [];
  const isActive = selectedValues.length > 0;

  const uniqueValues = useMemo(() => {
    const values = new Set();
    data.forEach(item => {
      const val = getColumnValue(item, filterKey);
      if (val) values.add(val);
    });
    return Array.from(values).sort();
  }, [data, filterKey]);

  const toggleValue = (value) => {
    const current = [...selectedValues];
    const index = current.indexOf(value);
    if (index >= 0) {
      current.splice(index, 1);
    } else {
      current.push(value);
    }
    handleFilterChange(filterKey, current);
  };

  const clearFilter = () => {
    handleFilterChange(filterKey, []);
  };

  return (
    <div className="flex items-center h-full">
      <span className="text-white font-medium whitespace-nowrap">{title}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button data-dica={`Filtrar a lista por ${title}.`}
            variant="ghost"
            size="sm"
            className={cn(
              "h-8 w-8 p-0 ml-2 relative transition-colors",
              isActive
                ? "bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 opacity-100"
                : "text-slate-400 hover:text-white hover:bg-white/10 opacity-100"
            )}
          >
            <Filter className="h-4 w-4" />
            {isActive && (
              <span className="absolute -top-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full bg-blue-500 text-[9px] font-bold text-white ring-2 ring-slate-900">
                {selectedValues.length}
              </span>
            )}
            <span className="sr-only">Filtrar {title}</span>
          </Button>
        </DropdownMenuTrigger>
        <MenuFiltroColuna
          titulo={title}
          valores={uniqueValues}
          marcados={selectedValues}
          onAlternar={toggleValue}
          onLimpar={clearFilter}
          className="bg-zinc-900"
        />
      </DropdownMenu>
      <BotaoOrdenar titulo={title} chave={filterKey} ordem={ordem} onOrdenar={onOrdenar} />
    </div>
  );
};

const AprovacoesTable = ({
  dados,
  titulo,
  onSelect,
  onAprovar,
  onRejeitar,
  showActions = false,
  onCancelar,
  showCancelAction = false,
  showApproveOnly = false,
  searchTerm,
  onSearchChange,
  buscaRef,
  situacao = 'pendente',
  // So organizador, so na aba de pendentes (ApprovalsView decide).
  podeAprovarEmLote = false,
  onLoteConcluido,
  // So organizador, so na aba de pendentes: passar para "Só Domingo" e voltar.
  onMudarDomingo,
  // Menor de idade aprovado sem a liberacao (20261105a).
  onLiberarMenor,
  contextoMenores,
  // Observacao da aprovacao (20261109b): (id, dados) depois de salvar.
  onObservacao,
  // Pastor de mais de uma igreja: o grupo dele, a igreja do login primeiro.
  grupoIgrejas
}) => {
  const { isParceiro } = useAuth();
  const [observacaoDe, setObservacaoDe] = useState(null); // id da linha
  const [filters, setFilters] = useState({});
  const ocorrencias = useOcorrencias();
  const [soOcorrencias, setSoOcorrencias] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [aprovandoEmLote, setAprovandoEmLote] = useState(false);
  // Ordenacao pela seta do cabecalho (utils/ordenacao.js).
  const [ordem, setOrdem] = useState(null);
  const [colunasEscolhidas, setVisibleColumns] = useState([]);
  // Parceiro nunca recebe as colunas de areas e pagamento, mesmo que estejam
  // salvas no navegador dele.
  const visibleColumns = useMemo(
    () => (isParceiro ? colunasEscolhidas.filter((c) => !COLUNAS_OCULTAS_PARCEIRO.includes(c)) : colunasEscolhidas),
    [isParceiro, colunasEscolhidas]
  );

  const tableType = 'equipantes';

  // Load columns preference
  useEffect(() => {
    let loadedColumns = getVisibleColumnsFromStorage(tableType);
    // A coluna "Data da inscricao" (14/10/2026) aparece uma vez para quem ja
    // tinha as colunas salvas; depois disso vale o que a pessoa escolher.
    try {
      if (!localStorage.getItem('colunas_inscrito_em_v1')) {
        localStorage.setItem('colunas_inscrito_em_v1', '1');
        if (!loadedColumns.includes('inscrito_em')) {
          loadedColumns = [...loadedColumns, 'inscrito_em'];
          saveVisibleColumnsToStorage(tableType, loadedColumns);
        }
      }
    } catch { /* sem armazenamento: segue com o padrao */ }
    setVisibleColumns(loadedColumns);
  }, []);

  // Ao marcar uma coluna, a tabela rola ate ela (a tabela e mais larga que a
  // tela; sem isso a coluna nova podia ficar escondida do lado).
  const tabelaRef = useRef(null);
  const [colunaNova, setColunaNova] = useState(null);
  useEffect(() => {
    if (!colunaNova) return;
    const th = tabelaRef.current?.querySelector(`[data-coluna="${colunaNova}"]`);
    th?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    setColunaNova(null);
  }, [colunaNova]);

  // Ha colunas fora da tela, a direita? Mostra um aviso em cima da tabela.
  const [sobraDireita, setSobraDireita] = useState(false);
  useEffect(() => {
    // Quem rola e a moldura interna do <Table> (components/ui/table.jsx).
    const el = tabelaRef.current?.querySelector('table')?.parentElement;
    if (!el) return undefined;
    const medir = () => setSobraDireita(el.scrollWidth - el.clientWidth - el.scrollLeft > 8);
    medir();
    el.addEventListener('scroll', medir);
    window.addEventListener('resize', medir);
    const obs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null;
    obs?.observe(el.firstElementChild || el);
    obs?.observe(el);
    return () => { el.removeEventListener('scroll', medir); window.removeEventListener('resize', medir); obs?.disconnect(); };
  }, [visibleColumns, dados]);

  const handleSaveColumns = (newColumns) => {
    setColunaNova(newColumns.find(c => !visibleColumns.includes(c)) || null);
    setVisibleColumns(newColumns);
    saveVisibleColumnsToStorage(tableType, newColumns);
  };

  const handleFilterChange = (field, value) => {
    setFilters(prev => ({ ...prev, [field]: value }));
  };

  const clearAllFilters = () => {
    setFilters({});
  };

  const hasActiveFilters = Object.values(filters).some(vals => vals && vals.length > 0);

  const filtrados = useMemo(() => {
    let data = soOcorrencias ? dados.filter((i) => ocorrencias.temMarca(i.id)) : dados;

    // Nome, CPF, e-mail, telefone e igreja (inclusive o nome escrito em
    // OUTRA), sem diferenca de acento -- ver utils/busca.js.
    if (searchTerm) {
      data = data.filter(item => casaBusca(searchTerm, [item.nome, item.nome_completo, item.cpf, item.email, item.whatsapp, item.telefone, nomeDaIgreja(item), item.igreja, item.igreja_outra]));
    }

    return data.filter(item => {
      return Object.keys(filters).every(key => {
        const selectedValues = filters[key];
        if (!selectedValues || selectedValues.length === 0) return true;

        const itemValue = getColumnValue(item, key);
        return selectedValues.includes(itemValue);
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, filters, searchTerm, soOcorrencias, ocorrencias.total]);

  // A lista filtrada, na ordem escolhida na seta do cabecalho.
  // Parceiro com varias igrejas: as fichas ficam separadas por igreja (a do
  // login primeiro) e a seta ordena dentro de cada uma.
  const filteredData = useMemo(
    () => agruparPorIgreja(ordenarLista(filtrados, ordem, getColumnValue), grupoIgrejas),
    [filtrados, ordem, grupoIgrejas]
  );

  // Pagina a lista JA filtrada -- busca e filtros seguem valendo sobre tudo.
  const paginacao = usePaginacao(filteredData, 10);

  const getColDef = (key) => COLUMN_DEFINITIONS[tableType].find(c => c.key === key);

  return (
    <Card className="bg-black/60 glass-effect border-white/10">
      <CardHeader>
        <div className="flex flex-col space-y-4">
          <div className="flex justify-between items-center flex-wrap gap-4">
            <div>
               <div className="flex items-center space-x-2">
                <Clock className="w-5 h-5 text-white" />
                <CardTitle className="text-white">{titulo}</CardTitle>
              </div>
              <CardDescription className="text-blue-200 mt-1">
                {filteredData.length} registros encontrados
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
                 {ocorrencias.total > 0 && (
                  <FiltroOcorrencias
                    ativo={soOcorrencias}
                    quantidade={dados.filter((i) => ocorrencias.temMarca(i.id)).length}
                    onClick={() => setSoOcorrencias((v) => !v)}
                  />
                )}
                 {hasActiveFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearAllFilters}
                    data-dica="Tira todos os filtros e volta a mostrar a lista inteira."
                    className="text-red-400 hover:text-red-300 hover:bg-red-500/10 border border-red-500/20"
                  >
                    <X className="w-4 h-4 mr-2" />
                    Limpar Filtros
                  </Button>
                )}
                <div className="hidden md:block">
                  <ColumnVisibilityDropdown
                    type={tableType}
                    currentColumns={visibleColumns}
                    onApply={handleSaveColumns}
                    ocultar={isParceiro ? COLUNAS_OCULTAS_PARCEIRO : []}
                  />
                </div>
                {/* Vem depois de "Colunas" (a direita dele). Organizador escolhe
                    uma ou varias igrejas (ou todas); parceiro so tem a dele. */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setExportando(true)}
                  disabled={dados.length === 0}
                  data-dica={isParceiro
                    ? 'Baixar em planilha as inscrições desta aba da sua igreja.'
                    : 'Baixar em planilha as inscrições desta aba. Você escolhe uma, várias ou todas as igrejas.'}
                  className="bg-green-600/20 text-green-400 border-green-600/50 hover:bg-green-600/40 hover:text-green-300"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Exportar
                </Button>
                {/* Depois de "Exportar": aprovacao em lote (so organizador, so em Pendentes). */}
                {podeAprovarEmLote && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAprovandoEmLote(true)}
                    data-dica="Aprovar de uma vez as pendentes de uma, várias ou todas as igrejas. Pede a sua senha e dá para desfazer depois."
                    className="bg-amber-600/20 text-amber-300 border-amber-600/50 hover:bg-amber-600/40 hover:text-amber-200"
                  >
                    <CheckCheck className="w-4 h-4 mr-2" />
                    Aprovar em lote
                  </Button>
                )}
            </div>
          </div>
          {/* Global Search Input controlled by parent */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-white/50" />
            <Input
              ref={buscaRef}
              type="text"
              placeholder="Buscar por CPF, Nome, Igreja..."
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              className="pl-10 bg-white/10 border-white/20 text-white placeholder:text-white/50 focus:ring-2 focus:ring-blue-500 h-11"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {filteredData.length === 0 && dados.length === 0 ? (
          <div className="text-center py-8 text-white/70">
            <Users className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Nenhuma inscrição encontrada</p>
          </div>
        ) : (
          <>
            {/* Mobile View - Cards (< md) */}
            <div className="block md:hidden flex flex-col gap-4">
              {filteredData.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-white/50 border border-white/10 rounded-lg bg-black/20">
                  <Filter className="w-10 h-10 mb-3 opacity-20" />
                  <p className="text-center">Nenhum resultado encontrado para os filtros aplicados.</p>
                  {hasActiveFilters && (
                    <Button variant="link" onClick={clearAllFilters} className="text-blue-400 mt-2 h-11">
                      Limpar todos os filtros
                    </Button>
                  )}
                </div>
              ) : (
                paginacao.itensDaPagina.map((inscricao, indice, pagina) => {
                  const titulo = tituloDoGrupo(pagina, indice, grupoIgrejas);
                  return (
                  <React.Fragment key={inscricao.id}>
                  {titulo && (
                    <p className="rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sm font-semibold text-sky-100">{titulo}</p>
                  )}
                  <InscricaoCard
                    inscricao={inscricao}
                    statusBadge={getStatusBadge(inscricao.status)}
                    onSelect={onSelect}
                    onAprovar={onAprovar}
                    onRejeitar={onRejeitar}
                    showActions={showActions}
                    onCancelar={onCancelar}
                    showCancelAction={showCancelAction}
                    showApproveOnly={showApproveOnly}
                    onMudarDomingo={onMudarDomingo}
                    onLiberarMenor={onLiberarMenor}
                    onObservacao={onObservacao}
                  />
                  </React.Fragment>
                  );
                })
              )}
            </div>

            {/* Desktop View - Table (md+) */}
            {sobraDireita && (
              <p className="hidden md:flex justify-end items-center gap-1 text-xs text-amber-300/90 mb-1">
                Há mais colunas à direita — role a tabela para o lado (ou Shift + roda do mouse) →
              </p>
            )}
            <div ref={tabelaRef} className="hidden md:block relative">
              <Table cabecalhoFixo porPagina={paginacao.porPagina}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent border-white/10">
                    <TableHead className="min-w-[200px] h-12 sticky left-0 z-20 bg-neutral-900">
                       <ColumnHeader ordem={ordem} onOrdenar={setOrdem}
                        title="Nome"
                        filterKey="nome"
                        filters={filters}
                        handleFilterChange={handleFilterChange}
                        data={dados}
                      />
                    </TableHead>

                    {visibleColumns.map(colKey => {
                      if (colKey === 'nome') return null;
                      const def = getColDef(colKey);
                      return (
                        <TableHead key={colKey} data-coluna={colKey} className="min-w-[150px] h-12 bg-zinc-900">
                          <ColumnHeader ordem={ordem} onOrdenar={setOrdem}
                              title={def ? def.label : colKey}
                              filterKey={colKey}
                              filters={filters}
                              handleFilterChange={handleFilterChange}
                              data={dados}
                            />
                        </TableHead>
                      );
                    })}

                    <TableHead className="text-white text-right h-12 sticky right-0 z-20 bg-neutral-900">
                      Ações
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredData.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={visibleColumns.length + 2} className="text-center text-white/50 py-8">
                         <div className="flex flex-col items-center justify-center">
                          <Filter className="w-12 h-12 mb-3 opacity-20" />
                          <p>Nenhum resultado encontrado para os filtros aplicados.</p>
                          {hasActiveFilters && (
                            <Button variant="link" onClick={clearAllFilters} className="text-blue-400 mt-2">
                              Limpar todos os filtros
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginacao.itensDaPagina.map((inscricao, indice, pagina) => {
                      const titulo = tituloDoGrupo(pagina, indice, grupoIgrejas);
                      return (
                      <React.Fragment key={inscricao.id}>
                      {titulo && (
                        <TableRow className="hover:bg-transparent border-white/10">
                          <TableCell colSpan={visibleColumns.filter((c) => c !== 'nome').length + 2} className="bg-sky-950 py-2">
                            <span className="sticky left-4 text-sm font-semibold text-sky-100">{titulo}</span>
                          </TableCell>
                        </TableRow>
                      )}
                      <TableRow className="hover:bg-white/5 transition-colors border-white/10 group">
                        <TableCell className="text-white font-medium sticky left-0 z-10 bg-black group-hover:bg-neutral-900">
                          {/* O mesmo alerta que o card do celular mostra por
                              extenso. Aqui ele vira um sinal na coluna do
                              nome -- que e a coluna fixa, entao continua a
                              vista mesmo com a tabela rolada pro lado. */}
                          <span className="flex items-center gap-1.5">
                            {naoCongrega(inscricao) && (
                              <AlertTriangle
                                className="w-4 h-4 text-amber-400 shrink-0"
                                title="Não congrega em nenhuma igreja — não há pastor ou igreja para responder por esta pessoa. Avaliem antes de aprovar."
                              />
                            )}
                            <NomeComBandeira nome={inscricao.nome} nacionalidade={inscricao.nacionalidade} soDomingo={inscricao.so_domingo} pessoaId={inscricao.id}
                              menor={!!inscricao.menor} menorLiberado={!!inscricao.menorLiberado} acompanhanteDe={inscricao.acompanhanteDe} />
                            <SeloPastor pessoa={inscricao} />
                          </span>
                          {/* Igreja 64 (20261026f): Grupo de Cuidado e EBD a vista. */}
                          {resumoGrupoEEbd(inscricao) && (
                            <span className="block mt-0.5 text-xs font-normal text-blue-200/80 whitespace-normal max-w-[320px]">
                              {resumoGrupoEEbd(inscricao)}
                            </span>
                          )}
                        </TableCell>

                        {visibleColumns.map(colKey => {
                          if (colKey === 'nome') return null;
                          return (
                            <TableCell key={colKey} className="text-white/80 whitespace-nowrap">
                              {colKey === 'status' ? getStatusBadge(inscricao.status) : (
                                // Texto longo (igreja, areas...) corta com "..." e
                                // mostra inteiro ao passar o mouse: assim cabem
                                // mais colunas na tela.
                                <span className="block max-w-[260px] truncate" title={getColumnValue(inscricao, colKey)}>
                                  {getColumnValue(inscricao, colKey)}
                                </span>
                              )}
                            </TableCell>
                          );
                        })}

                        <TableCell className="sticky right-0 z-10 bg-black group-hover:bg-neutral-900">
                          <div className="flex justify-end space-x-2">
                            <Button data-dica="Ver a ficha completa." variant="ghost" size="sm" onClick={() => onSelect(inscricao)} className="hover:bg-blue-500/20 text-blue-300 transition-colors">
                              <Eye className="w-4 h-4" />
                            </Button>
                            {onObservacao && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setObservacaoDe(inscricao.id)}
                                aria-label={inscricao.observacao_aprovacao ? 'Ver ou editar a observação' : 'Adicionar observação'}
                                data-dica={inscricao.observacao_aprovacao
                                  ? `Observação: ${inscricao.observacao_aprovacao}`
                                  : 'Adicionar observação (opcional, não é preciso para aprovar).'}
                                className={cn('transition-colors', inscricao.observacao_aprovacao
                                  ? 'bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                                  : 'text-sky-300/70 hover:bg-sky-500/20')}
                              >
                                <StickyNote className="w-4 h-4" />
                              </Button>
                            )}
                            {onMudarDomingo && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onMudarDomingo(inscricao.id)}
                                aria-label={inscricao.so_domingo ? 'Voltar para todos os dias' : 'Mover para Só Domingo'}
                                data-dica={inscricao.so_domingo
                                  ? 'Voltar para todos os dias (a pessoa escolhe as áreas de novo). Pede confirmação.'
                                  : 'Mover para Só Domingo: apaga as áreas e a pessoa não entra na escala. Pede confirmação.'}
                                className={cn('transition-colors', inscricao.so_domingo
                                  ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                                  : 'text-amber-300 hover:bg-amber-500/20')}
                              >
                                <CalendarDays className="w-4 h-4" />
                              </Button>
                            )}
                            {showActions && (
                              <>
                                <Button data-dica="Aprovar: a pessoa entra para a escala." variant="ghost" size="sm" onClick={() => onAprovar(inscricao.id)} className="hover:bg-green-500/20 text-green-300 transition-colors">
                                  <CheckCircle className="w-4 h-4" />
                                </Button>
                                <Button data-dica="Recusar a inscrição (vai para a aba Rejeitadas)." variant="ghost" size="sm" onClick={() => onRejeitar(inscricao.id)} className="hover:bg-red-500/20 text-red-300 transition-colors">
                                  <XCircle className="w-4 h-4" />
                                </Button>
                              </>
                            )}
                            {showApproveOnly && (
                              <Button variant="ghost" size="sm" onClick={() => onAprovar(inscricao.id)} className="hover:bg-green-500/20 text-green-300 transition-colors" aria-label="Aprovar inscrição" data-dica="Aprovar mesmo assim: volta para as Aprovadas e entra na escala.">
                                <CheckCircle className="w-4 h-4" />
                              </Button>
                            )}
                            {onLiberarMenor && inscricao.menor && !inscricao.menorLiberado && inscricao.status !== 'rejeitado' && (
                              <Button variant="ghost" size="sm" onClick={() => onLiberarMenor(inscricao.id)} className="bg-pink-500/15 hover:bg-pink-500/30 text-pink-200 transition-colors" aria-label="Liberar menor de idade" data-dica="Menor de idade sem a autorização confirmada: falar com o responsável e liberar (o pagamento só abre depois).">
                                <Baby className="w-4 h-4" />
                              </Button>
                            )}
                            {showCancelAction && (
                              <Button variant="ghost" size="sm" onClick={() => onCancelar(inscricao.id)} className="hover:bg-red-500/20 text-red-300 transition-colors" aria-label="Cancelar aprovação" data-dica="Desfazer a aprovação: a inscrição vai para Rejeitadas (pede confirmação).">
                                <XCircle className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      </React.Fragment>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            <Paginacao {...paginacao} />

            {/* Observacao da aprovacao na tabela (20261109b). */}
            {(() => {
              const alvo = observacaoDe ? dados.find((d) => d.id === observacaoDe) : null;
              return (
                <Dialog open={!!alvo} onOpenChange={(abrir) => { if (!abrir) setObservacaoDe(null); }}>
                  <DialogContent className="bg-zinc-900 border border-white/10 text-white sm:max-w-lg">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <StickyNote className="w-5 h-5 text-sky-300" />
                        Observação
                      </DialogTitle>
                      <DialogDescription className="text-gray-400">
                        {alvo?.nome} · opcional, não é preciso para aprovar ou rejeitar.
                      </DialogDescription>
                    </DialogHeader>
                    {alvo && (
                      <ObservacaoAprovacao
                        key={alvo.id}
                        inscricao={alvo}
                        abrirEditando={!alvo.observacao_aprovacao}
                        onSalvo={(d) => onObservacao(alvo.id, d)}
                        onFechar={() => setObservacaoDe(null)}
                      />
                    )}
                  </DialogContent>
                </Dialog>
              );
            })()}
          </>
        )}
      </CardContent>
      <ExportarAprovacoesDialog
        aberto={exportando}
        onFechar={() => setExportando(false)}
        dados={dados}
        situacao={situacao}
      />
      {podeAprovarEmLote && (
        <AprovacaoEmLoteDialog
          aberto={aprovandoEmLote}
          onFechar={() => setAprovandoEmLote(false)}
          dados={dados}
          onConcluido={onLoteConcluido}
          contextoMenores={contextoMenores}
        />
      )}
    </Card>
  );
};

export default AprovacoesTable;