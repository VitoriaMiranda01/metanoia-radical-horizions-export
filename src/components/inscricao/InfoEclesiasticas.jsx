import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import FormSection from './FormSection';
import IgrejaSelect from './IgrejaSelect';
import CampoPastor from './CampoPastor';
import { OUTRA_IGREJA, IGREJA_DIVERSOS, igrejaEhOutra, igrejaSeparaGrupoEEbd } from '@/constants/igrejas';
import { useOpcoesDeIgreja } from '@/hooks/useOpcoesDeIgreja';
import { limparNomeSimples } from '@/utils/validacoesInscricao';
import NotaPendencia from './NotaPendencia';
import Obrigatorio from './Obrigatorio';

// SIM / NAO em botoes de radio, sem nada marcado ate a pessoa escolher.
// obrigatoria: todo uso atual e obrigatorio (ver EquipantePage.handleSubmit),
// mas o parametro existe para nao prender isso aqui se um dia nao for.
const PerguntaSimNao = ({ id, label, valor, onChange, obrigatoria = true }) => (
  <div className="space-y-2">
    <Label className="text-white">{label}{obrigatoria && <Obrigatorio />}</Label>
    <div className="flex gap-4 pt-2 h-10 items-center">
      {['SIM', 'NÃO'].map((opcao) => (
        <div key={opcao} className="flex items-center space-x-2">
          <input
            type="radio"
            id={`${id}${opcao === 'SIM' ? 'Sim' : 'Nao'}`}
            name={id}
            value={opcao}
            checked={valor === opcao}
            onChange={onChange}
            className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 focus:ring-blue-500 ring-offset-gray-800"
          />
          <Label htmlFor={`${id}${opcao === 'SIM' ? 'Sim' : 'Nao'}`} className="text-white font-normal cursor-pointer">{opcao}</Label>
        </div>
      ))}
    </div>
  </div>
);

const InfoEclesiasticas = ({
  formData,
  handleChange,
  isEquipante = false,
  // Pendencias da ficha anterior (reinscricao pelo CPF, 04/11/2026).
  pendencias = null
}) => {
  // As igrejas que o organizador acrescentou a partir dos nomes digitados em
  // OUTRA. Vem do banco; se a consulta falhar, a lista segue com as 145 do
  // arquivo mais a propria opcao OUTRA -- ninguem fica sem se inscrever por
  // causa disso.
  // `novas` sao as criadas pela organizacao ("166 - NOME"); OUTRA so existe ate
  // a virada de edicao (permiteOutra).
  const { parceiras, extras, permiteOutra, exigeFichaCompleta } = useOpcoesDeIgreja();

  // OUTRA fica no FIM da lista, depois das extras: e a saida para quem nao
  // achou a igreja, nao a primeira coisa a considerar.
  const opcoesDeIgreja = useMemo(
    () => [
      // "84 - DIVERSOS" e opcao so do acampante: no cadastro do equipante nao aparece.
      ...parceiras.filter((i) => !isEquipante || i !== IGREJA_DIVERSOS),
      ...extras,
      ...(permiteOutra ? [OUTRA_IGREJA] : []),
    ],
    [parceiras, extras, permiteOutra, isEquipante]
  );

  // --- EQUIPANTE LAYOUT (Conditional) ---
  if (isEquipante) {
    return (
      <FormSection title="Igreja">
        <div className="space-y-6">
          {/* 1. Pergunta Principal - Sempre visível e no topo */}
          <div className="space-y-2 p-4 bg-white/5 rounded-lg border border-white/10">
            <Label htmlFor="estaAfastado" className="text-white text-lg font-medium">
              Congrega em alguma igreja?<Obrigatorio />
            </Label>
            {/* A resposta muda o que a Direcao precisa olhar na aprovacao:
                quem nao congrega nao tem igreja nem pastor para responder por
                ela, e a ficha aparece marcada na tela de Aprovacoes. Quem
                barra o envio em branco e EquipantePage.handleSubmit (ver a
                nota em DadosPessoais sobre o `required` do Radix). */}
            <Select
              required
              value={formData.estaAfastado} 
              onValueChange={value => handleChange({ target: { name: 'estaAfastado', value } })}
            >
              <SelectTrigger className="bg-white/10 border-white/20 text-white h-12">
                <SelectValue placeholder="Selecione sua resposta..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SIM">SIM - Eu congrego em uma igreja</SelectItem>
                <SelectItem value="NÃO">NÃO - Não estou congregando no momento</SelectItem>
              </SelectContent>
            </Select>
            <NotaPendencia pendencias={pendencias} campo="igreja" />
          </div>

          {/* 2. Campos Condicionais */}
          <AnimatePresence>
            {formData.estaAfastado === 'SIM' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.4, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 pb-2">
                  <div className="space-y-2">
                    <Label htmlFor="igreja" className="text-white">Igreja que frequenta<Obrigatorio /></Label>
                    <IgrejaSelect
                      id="igreja"
                      value={formData.igreja}
                      onChange={(value) => handleChange({ target: { name: 'igreja', value } })}
                      options={opcoesDeIgreja}
                      placeholder="Selecione sua igreja..."
                    />
                    {igrejaEhOutra(formData.igreja) && (
                      <p className="text-[11px] text-blue-200/70">
                        Não achou sua igreja na lista? Escreva o nome dela ao lado.
                      </p>
                    )}
                  </div>

                  {/* So aparece com OUTRA escolhida. Em maiusculas como o
                      resto da lista -- e para a mesma igreja digitada por
                      duas pessoas virar uma linha so na relacao do
                      organizador, e nao duas. */}
                  {igrejaEhOutra(formData.igreja) && (
                    <div className="space-y-2">
                      <Label htmlFor="igrejaOutra" className="text-white">Qual é a sua igreja?<Obrigatorio /></Label>
                      <Input
                        id="igrejaOutra"
                        name="igrejaOutra"
                        value={formData.igrejaOutra || ''}
                        onChange={(e) => handleChange({
                          target: { name: 'igrejaOutra', value: e.target.value.toUpperCase() }
                        })}
                        maxLength={80}
                        className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                        placeholder="Nome completo da igreja"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <CampoPastor
                      igreja={formData.igreja}
                      value={formData.pastor}
                      onChange={(v) => handleChange({ target: { name: 'pastor', value: v } })}
                      doQuadro
                      obrigatorio={exigeFichaCompleta}
                    />
                    <NotaPendencia pendencias={pendencias} campo="pastor" />
                  </div>

                  {/* Equipante specific Cargo options */}
                  <div className="space-y-2">
                    <Label htmlFor="cargoIgreja" className="text-white">Cargo na Igreja{exigeFichaCompleta && <Obrigatorio />}</Label>
                    <Select value={formData.cargoIgreja} onValueChange={value => handleChange({ target: { name: 'cargoIgreja', value } })}>
                      <SelectTrigger className="bg-white/10 border-white/20 text-white">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NÃO TENHO CARGO">NÃO TENHO CARGO</SelectItem>
                        <SelectItem value="DANÇA">DANÇA</SelectItem>
                        <SelectItem value="DIACONO / DIACONISA">DIACONO / DIACONISA</SelectItem>
                        <SelectItem value="LOUVOR">LOUVOR</SelectItem>
                        <SelectItem value="PASTOR(A)">PASTOR(A)</SelectItem>
                        <SelectItem value="PASTOR(A) AUXILIAR">PASTOR(A) AUXILIAR</SelectItem>
                        <SelectItem value="PROFESSOR">PROFESSOR</SelectItem>
                        <SelectItem value="SECRETARIA">SECRETARIA</SelectItem>
                        <SelectItem value="TEATRO">TEATRO</SelectItem>
                        <SelectItem value="TESOUREIRO">TESOUREIRO</SelectItem>
                        <SelectItem value="OUTRO">OUTRO</SelectItem>
                      </SelectContent>
                    </Select>
                    <NotaPendencia pendencias={pendencias} campo="cargoIgreja" />
                  </div>

                  {formData.cargoIgreja === 'OUTRO' && (
                    <div className="space-y-2">
                      <Label htmlFor="cargoIgrejaOutro" className="text-white">OUTRO{exigeFichaCompleta && <Obrigatorio />}</Label>
                      <Input 
                        id="cargoIgrejaOutro" 
                        name="cargoIgrejaOutro" 
                        value={formData.cargoIgrejaOutro || ''} 
                        onChange={handleChange} 
                        className="bg-white/10 border-white/20 text-white placeholder:text-white/50" 
                        placeholder='Especifique seu cargo' 
                      />
                    </div>
                  )}

                  {/* Igreja 64 (20261026f): duas perguntas no lugar da
                      combinada, as duas obrigatorias e em branco de proposito
                      -- a igreja ve as respostas na Aprovacao. */}
                  {igrejaSeparaGrupoEEbd(formData.igreja) ? (
                    <>
                      <PerguntaSimNao
                        id="frequentaEbd"
                        label="Frequenta a Escola Bíblica (EBD)?"
                        valor={formData.frequentaEbd}
                        onChange={handleChange}
                      />
                      <PerguntaSimNao
                        id="grupoCuidado"
                        label="Frequenta Grupo de Cuidado?"
                        valor={formData.grupoCuidado}
                        onChange={handleChange}
                      />
                      {formData.grupoCuidado === 'SIM' && (
                        <div className="space-y-2">
                          <Label htmlFor="liderGrupoCuidado" className="text-white">Nome do líder do grupo<Obrigatorio /></Label>
                          <Input
                            id="liderGrupoCuidado"
                            name="liderGrupoCuidado"
                            value={formData.liderGrupoCuidado || ''}
                            onChange={(e) => handleChange({
                              target: { name: 'liderGrupoCuidado', value: limparNomeSimples(e.target.value) }
                            })}
                            maxLength={80}
                            required
                            className="bg-white/10 border-white/20 text-white placeholder:text-white/50"
                            placeholder="Nome do líder do seu Grupo de Cuidado"
                          />
                        </div>
                      )}
                    </>
                  ) : (
                  <div className="space-y-2">
                    <Label className="text-white">Frequenta Grupo de Cuidado, Célula ou Escola Bíblica (EBD)?</Label>
                    <div className="flex gap-4 pt-2 h-10 items-center">
                      <div className="flex items-center space-x-2">
                        <input 
                          type="radio" 
                          id="frequentaGrupoCuidadoSim" 
                          name="frequentaGrupoCuidado" 
                          value="SIM" 
                          checked={formData.frequentaGrupoCuidado === 'SIM'} 
                          onChange={handleChange} 
                          className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 focus:ring-blue-500 ring-offset-gray-800" 
                        />
                        <Label htmlFor="frequentaGrupoCuidadoSim" className="text-white font-normal cursor-pointer">SIM</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <input 
                          type="radio" 
                          id="frequentaGrupoCuidadoNao" 
                          name="frequentaGrupoCuidado" 
                          value="NÃO" 
                          checked={formData.frequentaGrupoCuidado === 'NÃO'} 
                          onChange={handleChange} 
                          className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 focus:ring-blue-500 ring-offset-gray-800" 
                        />
                        <Label htmlFor="frequentaGrupoCuidadoNao" className="text-white font-normal cursor-pointer">NÃO</Label>
                      </div>
                    </div>
                  </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="voceCanta" className="text-white">Você canta?</Label>
                    <Select value={formData.voceCanta} onValueChange={value => handleChange({ target: { name: 'voceCanta', value } })}>
                      <SelectTrigger className="bg-white/10 border-white/20 text-white">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="SIM">SIM</SelectItem>
                        <SelectItem value="NÃO">NÃO</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tocaInstrumento" className="text-white">Você toca algum instrumento?</Label>
                    <Select value={formData.tocaInstrumento} onValueChange={value => handleChange({ target: { name: 'tocaInstrumento', value } })}>
                      <SelectTrigger className="bg-white/10 border-white/20 text-white">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NÃO">NÃO</SelectItem>
                        <SelectItem value="VIOLÃO">VIOLÃO</SelectItem>
                        <SelectItem value="GUITARRA">GUITARRA</SelectItem>
                        <SelectItem value="BAIXO">BAIXO</SelectItem>
                        <SelectItem value="TECLADO">TECLADO</SelectItem>
                        <SelectItem value="BATERIA">BATERIA</SelectItem>
                        <SelectItem value="CAJON">CAJON</SelectItem>
                        <SelectItem value="INSTRUMENTO DE SOPRO">INSTRUMENTO DE SOPRO</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </FormSection>
    );
  }

  // --- ACAMPANTE LAYOUT (Updated with Conditional Logic) ---
  return (
    <FormSection title="Igreja">
      <div className="space-y-6">
        {/* 1. Pergunta Principal - Sempre visível e no topo */}
        <div className="space-y-2 p-4 bg-white/5 rounded-lg border border-white/10">
          <Label htmlFor="estaAfastado" className="text-white text-lg font-medium">
            Congrega em alguma igreja?
          </Label>
          <Select 
            value={formData.estaAfastado} 
            onValueChange={value => handleChange({ target: { name: 'estaAfastado', value } })}
          >
            <SelectTrigger className="bg-white/10 border-white/20 text-white h-12">
              <SelectValue placeholder="Selecione sua resposta..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="SIM">SIM - Eu congrego em uma igreja</SelectItem>
              <SelectItem value="NÃO">NÃO - Não estou congregando no momento</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* 2. Campos Condicionais */}
        <AnimatePresence>
          {formData.estaAfastado === 'SIM' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.4, ease: "easeInOut" }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 pb-2">
                <div className="space-y-2">
                  <Label htmlFor="igreja" className="text-white">Igreja que frequenta</Label>
                  <Input 
                    id="igreja" 
                    name="igreja" 
                    value={formData.igreja} 
                    onChange={handleChange} 
                    className="bg-white/10 border-white/20 text-white placeholder:text-white/50" 
                    placeholder="Nome da sua igreja" 
                  />
                </div>

                {/* A igreja aqui e escrita a mao: espera a pessoa parar de digitar. */}
                <CampoPastor
                  igreja={formData.igreja}
                  value={formData.pastor}
                  onChange={(v) => handleChange({ target: { name: 'pastor', value: v } })}
                  esperar={600}
                />

                {/* Acampante specific fields */}
                <div className="space-y-2">
                  <Label htmlFor="ePastor" className="text-white">Cargo na igreja</Label>
                  <Select value={formData.ePastor} onValueChange={value => handleChange({ target: { name: 'ePastor', value } })}>
                    <SelectTrigger className="bg-white/10 border-white/20 text-white">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NÃO TENHO CARGO">NAO TENHO CARGO</SelectItem>
                      <SelectItem value="DANÇA">DANÇA</SelectItem>
                      <SelectItem value="DIACONO / DIACONISA">DIACONO / DIACONISA</SelectItem>
                      <SelectItem value="LOUVOR">LOUVOR</SelectItem>
                      <SelectItem value="PASTOR(A)">PASTOR(A)</SelectItem>
                      <SelectItem value="PASTOR(A) AUXILIAR">PASTOR(A) AUXILIAR</SelectItem>
                      <SelectItem value="PROFESSOR">PROFESSOR</SelectItem>
                      <SelectItem value="SECRETARIA">SECRETARIA</SelectItem>
                      <SelectItem value="TEATRO">TEATRO</SelectItem>
                      <SelectItem value="TESOUREIRO">TESOUREIRO</SelectItem>
                      <SelectItem value="OUTRO">OUTRO</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {formData.ePastor === 'OUTRO' && (
                  <div className="space-y-2">
                    <Label htmlFor="ePastorOutro" className="text-white">OUTRO</Label>
                    <Input 
                      id="ePastorOutro" 
                      name="ePastorOutro" 
                      value={formData.ePastorOutro} 
                      onChange={handleChange} 
                      className="bg-white/10 border-white/20 text-white placeholder:text-white/50" 
                      placeholder='Campo obrigatório se não tiver informação digite a letra "N"' 
                    />
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </FormSection>
  );
};

export default InfoEclesiasticas;