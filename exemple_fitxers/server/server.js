// server.js (ESM)

// --- Imports ---
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import { promises as fs } from "fs";
import cors from "cors";
import http from "http";
import { WebSocketServer } from "ws";

// --- Paths ESM ---
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- Config ---
const PORT = 8080;
const PUBLIC_DIR = path.join(__dirname, "public");
const UPLOADS_DIR = path.join(__dirname, "uploads");

// --- Ensure folders exist ---
await fs.mkdir(PUBLIC_DIR, { recursive: true });
await fs.mkdir(UPLOADS_DIR, { recursive: true });

// --- Express app ---
const app = express();

/**
 * CORS:
 * - Si obrim el client amb file:// (Origin: null), necessitem CORS.
 * - Si servim el client des del mateix servidor (http://localhost:8080),
 *   no és necessari (però es po utilitzar).
 */
app.use(
  cors({
    origin: true,
    credentials: false,
  })
);

// --- Multer (multipart/form-data) ---
const upload = multer({ dest: UPLOADS_DIR });

/**
 * WebSocketServer amb noServer: true:
 * - Indica que NO crea el seu propi servidor HTTP/port.
 * - Nosaltres farem servir el mateix servidor HTTP d’Express (mateix port),
 *   i gestionarem manualment l’upgrade a /ws.
 */
const wss = new WebSocketServer({ noServer: true });

/**
 * Mapes d'estat (per fer possible l'unicast):
 * - clientsById: clientId -> ws
 * - jobsById: jobId -> clientId
 */
const clientsById = new Map();
const jobsById = new Map();

/**
 * Helper (funció auxiliar): temporitzador per simular processament
 */
function temporitzador(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Helper (funció auxiliar): enviar missatge només al client del jobId (UNICAST)
 */
function sendToClientByJobId(jobId, message) {
  const clientId = jobsById.get(jobId);

  if (!clientId) {
    console.log(`[UNICAST] No hi ha clientId associat a jobId=${jobId}`);
    return;
  }

  const ws = clientsById.get(clientId);

  if (!ws) {
    console.log(`[UNICAST] ClientId=${clientId} no té cap WS connectat (o s'ha desconnectat)`);
    return;
  }

  if (ws.readyState !== ws.OPEN) {
    console.log(`[UNICAST] WS no està OPEN per clientId=${clientId}. readyState=${ws.readyState}`);
    return;
  }

  ws.send(JSON.stringify(message));
}

/**
 * Endpoint: pujada del fitxer JSON com multipart/form-data
 * - Camp de fitxer: "file"
 * - Camp de text:   "clientId"  (obligatori per fer unicast)
 */
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    // 1) Validació bàsica
    if (!req.file) {
      return res.status(400).json({ error: "No s'ha enviat cap fitxer (camp 'file')." });
    }

    const clientId = req.body?.clientId;
    if (typeof clientId !== "string" || !clientId.trim()) {
      return res.status(400).json({ error: "Falta 'clientId' en el formulari (FormData)." });
    }

    const originalName = req.file.originalname;
    if (!originalName.endsWith(".json")) {
      return res.status(400).json({ error: "Només es poden pujar fitxers .json." });
    }

    // 2) Llegim i parsegem el JSON del fitxer pujat
    const content = await fs.readFile(req.file.path, "utf8");

    let jsonData;
    try {
      jsonData = JSON.parse(content);
    } catch {
      return res.status(400).json({ error: "El contingut del fitxer no és JSON vàlid." });
    }

    // 3) JobId: ve del JSON
    const jobId = jsonData.job_id;
    if (typeof jobId !== "string" || !jobId.trim()) {
      return res.status(400).json({ error: "El JSON ha de contindre un 'job_id' (string)." });
    }

    // 4) Guardem associació job -> client
    jobsById.set(jobId, clientId);

    // 5) Creem fitxer a public: "jobId.txt" amb el content indicat
    const txtName = `${jobId}.txt`;
    const outputFilePath = path.join(PUBLIC_DIR, txtName);

    // Segons el teu enunciat: el contingut del .txt és jsonData.content
    const txtContent = typeof jsonData.content === "string" ? jsonData.content : String(jsonData.content ?? "");
    await fs.writeFile(outputFilePath, txtContent, "utf8");

    // 6) Resposta immediata per HTTP (confirmació)
    res.status(200).json({
      status: "accepted",
      job_id: jobId,
      file: `/${txtName}`, // accessible via static
    });

    // 7) "Processament" asíncron (simulat per temporitzador)
    const seconds = Number(jsonData.time ?? 0);
    const ms = Math.max(0, Math.floor(seconds * 1000));

    console.log(`[JOB ${jobId}] Inici processament. Esperant ${ms} ms...`);
    await temporitzador(ms);
    console.log(`[JOB ${jobId}] Fi processament. Enviant unicast...`);

    // 8) Missatge final via WebSocket (UNICAST)
    const message = {
      job_id: jobId,
      status: "finished",
      file: `/${txtName}`, // ruta dins de "public" (servim static)
      metadata: [txtContent], // segons el teu enunciat: array amb metadades
    };

    sendToClientByJobId(jobId, message);
  } catch (err) {
    console.error("Error processant /upload:", err);
    return res.status(500).json({ error: "Error intern al servidor." });
  }
});

/**
 * Static: exposa /public com arrel (p. ex. /id.txt)
 */
app.use(express.static(PUBLIC_DIR));

/**
 * (Opcional) Ruta per servir el client des del mateix servidor.
 * Si volem evitar CORS i file://, posariem client.html en el mateix directori.
 */
app.get("/", async (req, res) => {
  res.sendFile(path.join(__dirname, "client.html"));
});

// --- HTTP server (compartit amb WS) ---
// Ho fem d'aquesta manera per tal de poder interceptar el upgrade
// Estem fent el que fa un app.listen a baix nivell, però exposant el 
// server abans per poder capturar l'upgrade
const server = http.createServer(app);

// --- Upgrade handler per WS ---
server.on("upgrade", (request, socket, head) => {
  const { url } = request;

  // Només acceptem WS en /ws
  if (url === "/ws") {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
    return;
  }

  socket.destroy();
});

/**
 * Connexions WebSocket:
 * El client, quan connecta, envia:
 *   { type: "hello", clientId: "<id>" }
 *
 * Aleshores registrem:
 *   clientsById.set(clientId, ws)
 */
wss.on("connection", (ws, req) => {
  const ip = req.socket.remoteAddress;
  console.log("WS connectat des de:", ip);

  // Missatge de benvinguda (informatiu)
  ws.send(JSON.stringify({ type: "welcome", ts: Date.now() }));

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    // Handshake d’aplicació: el client s'identifica
    if (msg.type === "hello" && typeof msg.clientId === "string" && msg.clientId.trim()) {
      ws.clientId = msg.clientId;
      clientsById.set(msg.clientId, ws);
      console.log(`WS registrat: clientId=${msg.clientId}`);
      return;
    }
  });

  ws.on("close", () => {
    if (ws.clientId) {
      clientsById.delete(ws.clientId);
      console.log(`WS desregistrat: clientId=${ws.clientId}`);
    }
  });

  ws.on("error", (e) => console.error("WS error:", e));
});

// --- Start ---
server.listen(PORT, () => {
  console.log(`HTTP: http://localhost:${PORT}`);
  console.log(`WS:   ws://localhost:${PORT}/ws`);
});
