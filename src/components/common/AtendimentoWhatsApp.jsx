import React from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ATENDIMENTO, linkAtendimento } from '@/constants/contato';

// Atendimento Metanoia (11/12/2026): Secretaria e Financeiro no WhatsApp.
// Os numeros e as mensagens prontas ficam em constants/contato.js.

const SETORES = ['secretaria', 'financeiro'];

/** Logo do WhatsApp (o lucide nao tem). */
export const IconeWhatsApp = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" className={`fill-current ${className}`} aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884M20.52 3.449C18.24 1.245 15.24 0 12.045 0 5.463 0 .102 5.36.099 11.943c0 2.105.549 4.16 1.595 5.985L0 24l6.335-1.652a11.882 11.882 0 005.71 1.447h.005c6.582 0 11.943-5.36 11.946-11.943a11.87 11.87 0 00-3.476-8.403" />
  </svg>
);

const linkExterno = { target: '_blank', rel: 'noopener noreferrer' };

/** Secao "Atendimento Metanoia" da pagina inicial: um cartao por setor. */
export const SecaoAtendimento = () => (
  <section id="atendimento" className="py-20 bg-neutral-900 scroll-mt-20">
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="text-center mb-12">
        <h2 className="text-3xl md:text-4xl font-bold mb-4">
          Atendimento <span className="text-green-600">Metanoia</span>
        </h2>
        <p className="text-gray-400">Não encontrou sua resposta? Fale com a gente pelo WhatsApp.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {SETORES.map((setor) => {
          const { nome, telefone, assuntos, falarCom } = ATENDIMENTO[setor];
          return (
            <div key={setor} className="flex flex-col rounded-2xl border border-white/10 bg-black p-6">
              <div className="flex items-center gap-3 mb-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366]/15 text-[#25D366]">
                  <IconeWhatsApp />
                </span>
                <div>
                  <h3 className="text-xl font-bold text-white">{nome}</h3>
                  <p className="text-sm text-gray-400">{telefone}</p>
                </div>
              </div>
              <p className="text-gray-300 mb-6 flex-grow">{assuntos}</p>
              <a
                href={linkAtendimento(setor)}
                {...linkExterno}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white font-semibold py-3 transition-colors"
              >
                <IconeWhatsApp className="w-5 h-5" />
                {falarCom}
              </a>
            </div>
          );
        })}
      </div>
    </div>
  </section>
);

/**
 * Botao flutuante do WhatsApp: ao tocar, mostra as duas opcoes.
 * Substitui o botao antigo que levava so para a Secretaria.
 */
export const BotaoFlutuanteAtendimento = () => (
  <Popover>
    <PopoverTrigger
      className="fixed bottom-6 right-6 z-50 bg-[#25D366] text-white p-4 rounded-full shadow-2xl hover:bg-[#20bd5a] transition-all transform hover:scale-110 flex items-center justify-center"
      aria-label="Falar com o Metanoia Radical Serra no WhatsApp"
    >
      <IconeWhatsApp />
    </PopoverTrigger>
    <PopoverContent
      side="top"
      align="end"
      sideOffset={12}
      className="w-64 p-2 bg-neutral-950 border-white/10 text-white"
    >
      <p className="px-2 pt-1 pb-2 text-sm font-semibold text-gray-300">Atendimento Metanoia</p>
      {SETORES.map((setor) => (
        <a
          key={setor}
          href={linkAtendimento(setor)}
          {...linkExterno}
          className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-white/10 transition-colors"
        >
          <span className="text-[#25D366]"><IconeWhatsApp className="w-5 h-5" /></span>
          <span>
            <span className="block font-medium">{ATENDIMENTO[setor].nome}</span>
            <span className="block text-xs text-gray-400">{ATENDIMENTO[setor].assuntos}</span>
          </span>
        </a>
      ))}
    </PopoverContent>
  </Popover>
);

/** Atalho discreto para o Financeiro, nas telas de pagamento. */
export const LinkFinanceiro = ({ className = '' }) => (
  <p className={`text-center text-sm text-gray-400 ${className}`}>
    Dúvidas sobre o pagamento?{' '}
    <a
      href={linkAtendimento('financeiro')}
      {...linkExterno}
      className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-[#25D366] hover:text-[#20bd5a] underline-offset-4 hover:underline"
    >
      <IconeWhatsApp className="w-4 h-4" />
      Fale com o Financeiro
    </a>
  </p>
);
