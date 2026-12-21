export const paymentMethods = {
  PIX: 'Pix',
  CASH: 'Dinheiro',
  DEBIT_CARD: 'Cartão de débito',
  CREDIT_CARD: 'Cartão de crédito',
  PAYMENT_LINK: 'Link de pagamento',
} as const;

export type PaymentMethod = keyof typeof paymentMethods;

export function paymentMethodLabel(method?: PaymentMethod | null) {
  return method ? paymentMethods[method] ?? 'Não informado' : 'Não informado';
}

export function PaymentMethodSelect({ disabled = false, autoFocus = false }: { disabled?: boolean; autoFocus?: boolean }) {
  return <label>Forma de pagamento
    <select name="paymentMethod" defaultValue="" required disabled={disabled} autoFocus={autoFocus}>
      <option value="" disabled>Selecione</option>
      {Object.entries(paymentMethods).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select>
  </label>;
}
