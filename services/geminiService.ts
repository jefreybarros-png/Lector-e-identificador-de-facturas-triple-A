
import { GoogleGenAI, Type } from "@google/genai";
import { InvoiceData } from "../types";

const extractionSchema = {
  type: Type.OBJECT,
  properties: {
    fecha_periodo: {
      type: Type.STRING,
      description: "El periodo facturado (ej: 'Abril-2023'). Debe ser Mes-Año.",
    },
    fecha_vencimiento: {
      type: Type.STRING,
      description: "La fecha de vencimiento.",
    },
    numero_factura: {
      type: Type.STRING,
      description: "El número de la factura.",
    },
    valor_factura: {
      type: Type.NUMBER,
      description: "Valor del mes actual sin centavos.",
    },
    valor_total_deuda: {
      type: Type.NUMBER,
      description: "Total a pagar sin centavos.",
    },
    alumbrado: {
      type: Type.NUMBER,
      description: "Valor alumbrado público.",
    },
    intereses: {
      type: Type.NUMBER,
      description: "Valor intereses de mora.",
    },
    poliza: {
      type: Type.STRING,
      description: "Número de póliza.",
    },
    nombre: {
      type: Type.STRING,
      description: "Nombre del suscriptor.",
    },
  },
  required: ["fecha_periodo", "numero_factura", "poliza", "nombre"],
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function extractInvoiceData(
  file: File,
  base64Data: string,
  onStatusUpdate?: (status: string) => void
): Promise<Partial<InvoiceData>> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  const maxRetries = 5;
  let currentRetry = 0;

  const prompt = `Extrae la información de esta factura de Triple A Barranquilla. 
  Necesito campos exactos: FECHA PERIODO (Mes-Año), FECHA VENCIMIENTO, NUMERO_FACTURA, VALOR_FACTURA, VALOR_TOTAL_DEUDA, ALUMBRADO, INTERESES, POLIZA, NOMBRE.`;

  while (currentRetry < maxRetries) {
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: file.type || "application/pdf",
                data: base64Data.split(',')[1],
              },
            },
          ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: extractionSchema,
        },
      });

      const jsonStr = response.text?.trim();
      if (!jsonStr) throw new Error("Respuesta vacía de la IA.");
      
      return JSON.parse(jsonStr);
    } catch (error: any) {
      const errorMessage = error?.message || "";
      const isQuotaError = errorMessage.toLowerCase().includes("quota") || 
                           errorMessage.includes("429") || 
                           errorMessage.toLowerCase().includes("resource_exhausted");

      if (isQuotaError) {
        currentRetry++;
        if (onStatusUpdate) onStatusUpdate(`Cuota excedida. Reintento ${currentRetry}/${maxRetries} en 60s...`);
        console.warn(`Límite de cuota alcanzado. Esperando 60 segundos antes del reintento ${currentRetry}...`);
        await sleep(60000); // Esperar 1 minuto si hay error de cuota
      } else {
        throw error; // Si es otro error, lanzarlo
      }
    }
  }

  throw new Error("Límite de reintentos por cuota alcanzado.");
}
