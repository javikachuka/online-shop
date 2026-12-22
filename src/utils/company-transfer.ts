export interface TransferDetailsInput {
  bankName?: string | null;
  accountHolder?: string | null;
  cbu?: string | null;
  cvu?: string | null;
  alias?: string | null;
  accountNumber?: string | null;
}

export interface TransferDetailRow {
  label: string;
  value: string;
}

const cleanValue = (value?: string | null): string => value?.trim() ?? '';

/**
 * Garantiza que CBU y CVU nunca queden cargados a la vez.
 * Si ambos llegan con valor, prevalece CVU.
 */
export function normalizeCbuCvu<T extends { cbu?: string | null; cvu?: string | null }>(data: T): T {
  if (data.cbu === undefined && data.cvu === undefined) return data;

  const cvu = cleanValue(data.cvu);
  const cbu = cvu ? '' : cleanValue(data.cbu);

  return { ...data, cbu, cvu };
}

/**
 * Arma las filas visibles de datos bancarios para una transferencia.
 * Omite los campos no configurados y aplica exclusividad entre CBU y CVU.
 */
export function getTransferDetailRows(data?: TransferDetailsInput | null): TransferDetailRow[] {
  if (!data) return [];

  const cvu = cleanValue(data.cvu);
  const rows: TransferDetailRow[] = [
    { label: 'Banco', value: cleanValue(data.bankName) },
    { label: 'CBU', value: cvu ? '' : cleanValue(data.cbu) },
    { label: 'CVU', value: cvu },
    { label: 'Alias', value: cleanValue(data.alias) },
    { label: 'Titular', value: cleanValue(data.accountHolder) },
    { label: 'Número de cuenta', value: cleanValue(data.accountNumber) },
  ];

  return rows.filter((row) => row.value.length > 0);
}
