import React from 'react';
import { Label } from '@/components/ui/label';
import FormSection from './FormSection';
import IgrejaSelect from './IgrejaSelect';
import { IGREJA_DIVERSOS } from '@/constants/igrejas';
import { useOpcoesDeIgreja } from '@/hooks/useOpcoesDeIgreja';

// igrejasEsgotadas: Set com as igrejas (mesma string da lista acima)
// que ja bateram o limite de acampantes inscritos (ver
// src/services/limitesIgrejasService.js e a sessao "Limite de Inscrições
// por Igreja" em Configurações). So desabilita a igreja neste campo -- os
// outros campos de igreja do formulario (ex: "Igreja que frequenta") nao
// tem nenhum controle de limite, por pedido explicito da usuaria.
const AdminResponsavel = ({ formData, handleChange, handleSelectChange, igrejasEsgotadas }) => {
  // "84 - DIVERSOS" so existe ate a virada de edicao.
  const { parceiras, permiteDiversos } = useOpcoesDeIgreja();
  const opcoes = parceiras.filter((i) => permiteDiversos || i !== IGREJA_DIVERSOS);
  return (
    <FormSection title="Igreja Responsável">
      <div className="grid grid-cols-1 gap-4">
        <div className="space-y-2">
          <Label htmlFor="adminResponsavel" className="text-white">Igreja Responsável pela Inscrição</Label>
          <IgrejaSelect
            id="adminResponsavel"
            value={formData.adminResponsavel}
            onChange={(value) => handleSelectChange('adminResponsavel', value)}
            options={opcoes}
            disabledOptions={igrejasEsgotadas}
          />
        </div>
      </div>
    </FormSection>
  );
};

export default AdminResponsavel;
