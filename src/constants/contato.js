// Contatos de atendimento do Metanoia (WhatsApp).
// Para trocar um numero, mude so aqui: o site inteiro le daqui.

const linkWa = (numero, texto = '') =>
  `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;

export const ATENDIMENTO = {
  secretaria: {
    nome: 'Secretaria',
    falarCom: 'Falar com a Secretaria',
    numero: '5521978788267',
    telefone: '(21) 97878-8267',
    assuntos: 'Inscrição, dados da ficha, datas e dúvidas gerais',
    mensagem: 'Olá! Vim pelo site do Metanoia Radical Serra e tenho uma dúvida.',
  },
  financeiro: {
    nome: 'Financeiro',
    falarCom: 'Falar com o Financeiro',
    numero: '5521994764832',
    telefone: '(21) 99476-4832',
    assuntos: 'Pagamento, PIX, comprovante e valores',
    mensagem: 'Olá! Vim pelo site do Metanoia Radical Serra e tenho uma dúvida sobre pagamento.',
  },
};

/** Link do WhatsApp de um setor, com a mensagem padrao (ou outra) ja escrita. */
export const linkAtendimento = (setor, texto = ATENDIMENTO[setor].mensagem) =>
  linkWa(ATENDIMENTO[setor].numero, texto);

// WhatsApp da organizacao = Secretaria. Usado nos avisos de privacidade
// (LGPD) dos formularios e no pedido de nova senha do login.
export const WHATSAPP_ORGANIZACAO = linkWa(ATENDIMENTO.secretaria.numero);
