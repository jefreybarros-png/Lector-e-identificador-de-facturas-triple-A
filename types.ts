
export interface InvoiceData {
  id: string;
  archivo: string; // Nombre original
  nombre_sugerido?: string;
  fecha_periodo: string;
  fecha_vencimiento: string;
  numero_factura: string;
  valor_factura: number;
  valor_total_deuda: number;
  alumbrado: number;
  intereses: number;
  poliza: string;
  nombre: string;
  processing?: boolean;
  error?: string;
  statusMessage?: string; // Nuevo: Para mostrar "Esperando...", "Reintentando...", etc.
  timestamp?: number;
  originalFile?: File; // Para permitir la descarga del PDF original renombrado
}

export enum ProcessingStatus {
  IDLE = 'IDLE',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}
