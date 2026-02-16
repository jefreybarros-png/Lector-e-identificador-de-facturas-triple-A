
import React, { useState, useCallback, useMemo } from 'react';
import { 
  Upload, 
  FileText, 
  Download, 
  Trash2, 
  FileSearch, 
  AlertCircle,
  Loader2,
  CheckCircle2,
  ArrowDownAz,
  FileSpreadsheet,
  FileDown,
  FolderArchive,
  Clock
} from 'lucide-react';
import JSZip from 'jszip';
import { InvoiceData } from './types';
import { extractInvoiceData } from './services/geminiService';

const MESES_MAP: Record<string, number> = {
  'enero': 0, 'febrero': 1, 'marzo': 2, 'abril': 3, 'mayo': 4, 'junio': 5,
  'julio': 6, 'agosto': 7, 'septiembre': 8, 'octubre': 9, 'noviembre': 10, 'diciembre': 11
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const App: React.FC = () => {
  const [invoices, setInvoices] = useState<InvoiceData[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentProcessingIndex, setCurrentProcessingIndex] = useState(-1);

  const getSortableDate = (periodo: string) => {
    try {
      if (!periodo) return 0;
      const clean = periodo.toLowerCase().replace(/[^a-z0-9- ]/g, '');
      const parts = clean.split(/[- ]/);
      if (parts.length < 2) return 0;
      const mesNombre = parts[0].trim();
      const año = parseInt(parts[1].trim());
      const mes = MESES_MAP[mesNombre] ?? 0;
      return new Date(año, mes, 1).getTime();
    } catch { return 0; }
  };

  const generateSuggestedName = (data: Partial<InvoiceData>) => {
    if (!data.fecha_periodo) return '';
    const parts = data.fecha_periodo.toLowerCase().split(/[- ]/);
    const mes = parts[0] || 'mes';
    const año = parts[1] || 'año';
    const num = (data.numero_factura || 'SF').replace(/[^0-9]/g, '');
    const mesIdx = MESES_MAP[mes] ?? -1;
    const mesNum = (mesIdx + 1).toString().padStart(2, '0');
    return `${año}_${mesNum}_${mes.toUpperCase()}_Factura_${num}.pdf`;
  };

  const handleFileUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files) return;

    setIsProcessing(true);
    const filesArray = Array.from(files) as File[];
    
    const newInvoices: InvoiceData[] = filesArray.map((file, index) => ({
      id: `${Date.now()}-${index}`,
      archivo: file.name,
      fecha_periodo: '',
      fecha_vencimiento: '',
      numero_factura: '',
      valor_factura: 0,
      valor_total_deuda: 0,
      alumbrado: 0,
      intereses: 0,
      poliza: '',
      nombre: '',
      processing: false,
      statusMessage: 'En cola...',
      timestamp: 0,
      originalFile: file
    }));

    setInvoices(prev => [...prev, ...newInvoices]);

    for (let i = 0; i < filesArray.length; i++) {
      setCurrentProcessingIndex(i);
      const file = filesArray[i];
      const placeholderId = newInvoices[i].id;

      // Actualizar estado a Procesando
      setInvoices(prev => prev.map(inv => 
        inv.id === placeholderId ? { ...inv, processing: true, statusMessage: 'Extrayendo...' } : inv
      ));

      try {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });

        const extracted = await extractInvoiceData(file, base64, (status) => {
          setInvoices(prev => prev.map(inv => 
            inv.id === placeholderId ? { ...inv, statusMessage: status } : inv
          ));
        });

        const timestamp = getSortableDate(extracted.fecha_periodo || '');
        const nombre_sugerido = generateSuggestedName(extracted);

        setInvoices(prev => prev.map(inv => 
          inv.id === placeholderId 
            ? { ...inv, ...extracted, timestamp, nombre_sugerido, processing: false, statusMessage: 'Completado' } 
            : inv
        ));

        // PAUSA SEGURA DE 10 SEGUNDOS entre facturas (excepto la última)
        if (i < filesArray.length - 1) {
          setInvoices(prev => prev.map((inv, idx) => 
            idx === i + 1 ? { ...inv, statusMessage: 'Esperando pausa de 10s...' } : inv
          ));
          await sleep(10000);
        }

      } catch (error: any) {
        setInvoices(prev => prev.map(inv => 
          inv.id === placeholderId 
            ? { ...inv, processing: false, error: error.message || 'Error crítico', statusMessage: 'Fallido' } 
            : inv
        ));
      }
    }
    setIsProcessing(false);
    setCurrentProcessingIndex(-1);
  }, []);

  const sortedInvoices = useMemo(() => {
    return [...invoices].sort((a, b) => {
      if (a.processing && !b.processing) return -1;
      if (!a.processing && b.processing) return 1;
      return (a.timestamp || 0) - (b.timestamp || 0);
    });
  }, [invoices]);

  const downloadAllAsZip = async () => {
    const zip = new JSZip();
    const processedInvoices = sortedInvoices.filter(inv => !inv.processing && inv.originalFile && inv.nombre_sugerido);
    if (processedInvoices.length === 0) return;
    processedInvoices.forEach(inv => {
      if (inv.originalFile && inv.nombre_sugerido) {
        zip.file(inv.nombre_sugerido, inv.originalFile);
      }
    });
    const content = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Facturas_ZIP_${new Date().toISOString().split('T')[0]}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportToCSV = () => {
    const headers = ["ARCHIVO", "FECHA PERIODO", "FECHA DE VENCIMIENTO", "NUMERO_FACTURA", "VALOR_FACTURA", "VALOR_TOTAL_DEUDA", "ALUMBRADO", "INTERESES", "POLIZA", "NOMBRE"];
    const rows = sortedInvoices.map(inv => [inv.nombre_sugerido || inv.archivo, inv.fecha_periodo, inv.fecha_vencimiento, inv.numero_factura, inv.valor_factura, inv.valor_total_deuda, inv.alumbrado, inv.intereses, inv.poliza, inv.nombre]);
    const csvContent = [headers.join(","), ...rows.map(e => e.map(val => `"${val}"`).join(","))].join("\n");
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `reporte_facturas.csv`;
    link.click();
  };

  const completedCount = invoices.filter(inv => !inv.processing && !inv.error && inv.fecha_periodo).length;
  const progressPercent = invoices.length > 0 ? (completedCount / invoices.length) * 100 : 0;

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-[1600px] mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="bg-blue-600 p-2.5 rounded-2xl shadow-lg shadow-blue-200">
              <FileSearch className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 tracking-tight">Triple A PDF Extractor <span className="text-blue-600 font-medium">Batch Pro</span></h1>
              <div className="flex items-center gap-2 text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-0.5">
                <Clock className="w-3 h-3" />
                Seguridad de cuota activa (10s delay)
              </div>
            </div>
          </div>

          <div className="flex-1 max-w-md mx-12 hidden lg:block">
            {invoices.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-[10px] font-black uppercase text-slate-400">
                  <span>Progreso de Extracción</span>
                  <span>{completedCount} / {invoices.length}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div 
                    className="h-full bg-blue-600 transition-all duration-500" 
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center space-x-3">
            {completedCount > 0 && (
              <>
                <button onClick={downloadAllAsZip} className="flex items-center space-x-2 bg-slate-800 hover:bg-slate-900 text-white px-5 py-2.5 rounded-xl transition-all font-bold shadow-md active:scale-95">
                  <FolderArchive className="w-4 h-4" />
                  <span className="hidden sm:inline">Descargar ZIP</span>
                </button>
                <button onClick={exportToCSV} className="flex items-center space-x-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl transition-all font-bold shadow-md active:scale-95">
                  <Download className="w-4 h-4" />
                  <span className="hidden sm:inline">CSV</span>
                </button>
              </>
            )}
            <label className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl cursor-pointer transition-all font-bold shadow-md active:scale-95">
              <Upload className="w-4 h-4" />
              <span>Cargar 199+ PDFs</span>
              <input type="file" multiple accept="application/pdf" className="hidden" onChange={handleFileUpload} disabled={isProcessing} />
            </label>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-6 py-8">
        <div className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/30">
            <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-500" />
              Estado de Procesamiento de Lote
            </h2>
            {isProcessing && (
              <div className="bg-amber-50 text-amber-700 px-4 py-2 rounded-xl border border-amber-100 flex items-center gap-2 text-xs font-black uppercase tracking-tighter">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Procesando factura {currentProcessingIndex + 1} de {invoices.length}
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 text-slate-400 uppercase text-[9px] font-black tracking-[0.2em] border-b border-slate-200">
                  <th className="px-6 py-5">Archivo / Estado</th>
                  <th className="px-4 py-5">Periodo</th>
                  <th className="px-4 py-5">Vencimiento</th>
                  <th className="px-4 py-5">Factura #</th>
                  <th className="px-4 py-5 text-right">Valor Factura</th>
                  <th className="px-4 py-5 text-right">Total Deuda</th>
                  <th className="px-4 py-5 text-right">Alumbrado</th>
                  <th className="px-4 py-5 text-right">Intereses</th>
                  <th className="px-4 py-5">Póliza</th>
                  <th className="px-4 py-5">Nombre</th>
                  <th className="px-6 py-5 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-40 text-center">
                      <div className="max-w-xs mx-auto text-slate-400">
                        <FileText className="w-16 h-16 mx-auto mb-4 opacity-20" />
                        <p className="text-lg font-bold text-slate-600">Listo para procesar lotes grandes</p>
                        <p className="text-sm">Sube tus archivos y relájate. La IA hará el trabajo pausado por ti.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  sortedInvoices.map((inv) => (
                    <tr key={inv.id} className={`transition-all ${inv.processing ? 'bg-blue-50/50' : 'hover:bg-slate-50/50'}`}>
                      <td className="px-6 py-4">
                        <div className="flex flex-col">
                          <span className="text-xs font-black text-slate-800 truncate max-w-[200px] mb-1">
                            {inv.nombre_sugerido || inv.archivo}
                          </span>
                          <div className={`text-[10px] font-bold flex items-center gap-1.5 ${
                            inv.error ? 'text-red-500' : 
                            inv.statusMessage?.includes('Cuota') ? 'text-amber-500' :
                            inv.statusMessage === 'Completado' ? 'text-emerald-500' : 'text-blue-500'
                          }`}>
                            {inv.processing || inv.statusMessage?.includes('Espera') ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                            {inv.statusMessage}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-sm font-black text-slate-900">{inv.fecha_periodo || '—'}</td>
                      <td className="px-4 py-4 text-sm text-slate-500">{inv.fecha_vencimiento || '—'}</td>
                      <td className="px-4 py-4 text-sm font-mono text-slate-400">{inv.numero_factura || '—'}</td>
                      <td className="px-4 py-4 text-sm font-black text-slate-900 text-right">{inv.valor_factura ? `$${inv.valor_factura.toLocaleString()}` : '—'}</td>
                      <td className="px-4 py-4 text-sm font-black text-blue-700 text-right">{inv.valor_total_deuda ? `$${inv.valor_total_deuda.toLocaleString()}` : '—'}</td>
                      <td className="px-4 py-4 text-sm text-slate-500 text-right font-medium">{inv.alumbrado ? `$${inv.alumbrado.toLocaleString()}` : '—'}</td>
                      <td className="px-4 py-4 text-sm text-slate-500 text-right font-medium">{inv.intereses ? `$${inv.intereses.toLocaleString()}` : '—'}</td>
                      <td className="px-4 py-4 text-sm text-slate-400">{inv.poliza || '—'}</td>
                      <td className="px-4 py-4 text-sm font-bold text-slate-700 uppercase truncate max-w-[150px]">{inv.nombre || '—'}</td>
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          {!inv.processing && !inv.error && inv.fecha_periodo ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                          ) : inv.error ? (
                            <div className="p-1.5 bg-red-50 text-red-500 rounded-lg" title={inv.error}>
                              <AlertCircle className="w-4 h-4" />
                            </div>
                          ) : null}
                          <button 
                            onClick={() => setInvoices(prev => prev.filter(i => i.id !== inv.id))}
                            className="p-1.5 text-slate-300 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
