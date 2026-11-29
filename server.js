require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { GoogleGenerativeAI } = require("@google/generative-ai");

// Inicialización de la App
const app = express();

// --- CONFIGURACIÓN DE MIDDLEWARES (CRÍTICO) ---
// 1. CORS: Permite que el script de Tampermonkey se comunique con el servidor
app.use(cors());

// 2. Body Parsers: Permite leer JSON y datos pesados (req.body ya no será undefined)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const port = process.env.PORT || 3000;

// 1. Array de Keys (Puedes poner varias si tienes más cuentas o proyectos)
// Limpiamos las keys de espacios o saltos de línea invisibles
const API_KEYS = [
  (process.env.GOOGLE_API_KEY || "").trim(),
  (process.env.GEMINI_API_KEY || "").trim()
].filter(k => k && k.startsWith('AIza'));

let currentKeyIndex = 0;

function getNextAIInstance() {
  const key = API_KEYS[currentKeyIndex];
  currentKeyIndex = (currentKeyIndex + 1) % API_KEYS.length;
  return new GoogleGenerativeAI(key);
}

// Configuración de Seguridad: Desactiva bloqueos por "acoso" o "contenido sensible"
// Se aplican todas las categorías disponibles para evitar el error de "BlockReason"
const safetySettings = [
  { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
  { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
  { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
  { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" }
];

// CONFIGURACIÓN DE MODELOS Y RESILIENCIA
const CONFIG = {
  // Cascada EXTENDIDA de modelos directos (Google AI Studio)
  GEMINI_MODELS: [
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash-lite",
    "gemini-2.0-flash",
    "gemini-2.0-flash-exp",
    "gemini-1.5-flash",
    "gemini-1.5-pro",
    "gemini-1.5-flash-8b",
    "gemini-pro"
  ],
  // Cascada de modelos de emergencia (OpenRouter)
  OPENROUTER_MODELS: [
    "google/gemini-2.0-flash-exp:free",
    "google/gemini-flash-1.5-8b",
    "google/gemini-flash-1.5",
    "google/gemini-pro-1.5",
    "meta-llama/llama-3.1-8b-instruct:free"
  ],
  TIMEOUT_MS: 30000,
  MAX_RETRIES: 2,
  DELAY_429_MS: 10000 // 10s para ser cautelosos con Google
};

// Utilidades
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const log = (msg, type = 'INFO') => {
  const timestamp = new Date().toLocaleTimeString();
  const colors = { INFO: '\x1b[36m', ERROR: '\x1b[31m', SUCCESS: '\x1b[32m', WARN: '\x1b[33m', DEBUG: '\x1b[35m' };
  console.log(`${colors[type] || ''}[${timestamp}] [${type}] ${msg}\x1b[0m`);
};

// Limpieza extrema para ahorrar tokens
function extremifyHTML(html) {
  if (!html) return 'Sin contexto';
  return html
    .replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gim, '')
    .replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gim, '')
    .replace(/<svg\b[^>]*>([\s\S]*?)<\/svg>/gim, '')
    .replace(/class="[^"]*"/gim, '')
    .replace(/id="[^"]*"/gim, '')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 15000);
}

async function llamarGeminiResiliente(pregunta, contexto) {
  // System Prompt Optimizado e Indestructible
  const prompt = `Eres un motor de extracción de datos JSON. 
Tu única misión es analizar el contenido y el contexto para identificar la respuesta correcta.

REGLAS DE ORO:
1. Responde EXCLUSIVAMENTE en formato JSON.
2. No incluyas explicaciones, ni etiquetas de código Markdown (como \`\`\`json).
3. Si la respuesta es una opción (A, B, C, D, E), colócala en "respuesta".
4. En "texto_clave", extrae el fragmento exacto que justifica la elección.

Estructura requerida:
{"respuesta": "Letra o texto", "texto_clave": "..."}

Contenido: ${pregunta}
Contexto: ${contexto}`;

  // 1. INTENTO CON GOOGLE GEMINI DIRECTO (Con Rotación de Keys)
  for (let i = 0; i < CONFIG.GEMINI_MODELS.length; i++) {
    const modelName = CONFIG.GEMINI_MODELS[i];
    const currentAI = getNextAIInstance();

    for (let attempt = 1; attempt <= CONFIG.MAX_RETRIES; attempt++) {
      let rawText = "";
      try {
        log(`[Direct] ${modelName} - Intento ${attempt} (Key ${currentKeyIndex + 1})`, 'INFO');
        
        const model = currentAI.getGenerativeModel({ 
          model: modelName,
          safetySettings 
        });

        const result = await Promise.race([
          model.generateContent({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { 
              temperature: 0.1,
              maxOutputTokens: 500
            }
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), CONFIG.TIMEOUT_MS))
        ]);

        if (result.response.promptFeedback?.blockReason) {
            throw new Error(`BLOQUEO: ${result.response.promptFeedback.blockReason}`);
        }

        // LIMPIEZA EXTREMA DE RESPUESTA
        rawText = result.response.text();
        const cleanJson = rawText
            .replace(/```json/g, "")
            .replace(/```/g, "")
            .trim();

        const parsed = JSON.parse(cleanJson);
        if (!parsed.respuesta) throw new Error("JSON incompleto");

        // --- SISTEMA DE PRIORIDAD DINÁMICA ---
        if (i > 0) {
            log(`[Priority] Elevando ${modelName} a la posición superior.`, 'SUCCESS');
            CONFIG.GEMINI_MODELS.splice(i, 1);
            CONFIG.GEMINI_MODELS.unshift(modelName);
        }

        return parsed;

      } catch (err) {
        log(`[Error de Parseo] Contenido recibido: ${rawText.substring(0, 80)}...`, 'ERROR');
        const errorMsg = err.message.toLowerCase();

        if (errorMsg.includes("429") || errorMsg.includes("quota")) {
          log("Esperando 10s por saturación...", "WARN");
          await sleep(CONFIG.DELAY_429_MS); 
        } else if (errorMsg.includes("500") || errorMsg.includes("503") || errorMsg.includes("timeout")) {
          break; 
        } else {
          await sleep(500 * attempt); 
        }
      }
    }
  }

  // 2. FALLBACK A OPENROUTER
  log("Iniciando cascada OpenRouter...", 'WARN');
  for (const orModel of CONFIG.OPENROUTER_MODELS) {
    try {
      log(`[Fallback] Model: ${orModel}`, 'INFO');
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: orModel,
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" }
        })
      });

      if (response.ok) {
        const data = await response.json();
        return JSON.parse(data.choices[0].message.content);
      }
    } catch (err) {
      log(`[Fallback Error] ${orModel}: ${err.message}`, 'WARN');
    }
  }
  throw new Error("TODOS_LOS_MODELOS_FALLARON");
}

// --- RUTA PRINCIPAL ---
app.post('/v1/procesar', async (req, res) => {
  try {
    const { pregunta, contexto } = req.body;
    if (!pregunta) return res.status(400).json({ success: false, error: "Pregunta vacía" });

    log(`🚀 Nueva Solicitud: ${pregunta.substring(0, 50)}...`, 'INFO');
    const htmlLimpio = extremifyHTML(contexto);
    const resultado = await llamarGeminiResiliente(pregunta, htmlLimpio);

    log(`✅ Éxito: ${resultado.respuesta}`, 'SUCCESS');
    res.json({ success: true, ...resultado });

  } catch (error) {
    log(`❌ ERROR EN RUTA: ${error.message}`, 'ERROR');
    res.status(500).json({ success: false, error: error.message });
  }
});

// Inicio del servidor
app.listen(port, () => {
  console.clear();
  log("==========================================", "SUCCESS");
  log(`  SISTEMA AI SOLVER PRO+ (EXPERT MODE)  `, "SUCCESS");
  log(`  Puerto: ${port} | Keys: ${API_KEYS.length}      `, "INFO");
  log("==========================================", "SUCCESS");
});