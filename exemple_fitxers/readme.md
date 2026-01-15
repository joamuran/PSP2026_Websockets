# Servidor de pujada de fitxers amb notificacions WebSocket

En aquest exemple veurem com combinar **HTTP** i **WebSockets** per crear una aplicació més realista: un servidor que rep fitxers, els processa de manera asíncrona i notifica al client quan ha acabat el processament **només al client que va iniciar la pujada** (comunicació *unicast*).

## Escenari i motivació

Imaginem una aplicació on l'usuari puja un fitxer per processar-lo (per exemple, convertir-lo, analitzar-lo, etc.). Aquest processament pot tardar uns segons o minuts. En lloc de bloquejar la connexió HTTP esperant la resposta, volem:

1. **Acceptar la pujada ràpidament** via HTTP i retornar una confirmació immediata.
2. **Processar el fitxer de manera asíncrona** al servidor.
3. **Notificar al client que va pujar el fitxer** quan el processament haja finalitzat, mitjançant WebSocket.

Aquest patró és habitual en aplicacions modernes (conversió de vídeo, processament d'imatges, tasques pesades, etc.) i combina el millor dels dos protocols:

- **HTTP**: ideal per pujades de fitxers (multipart/form-data).
- **WebSocket**: ideal per notificacions en temps real.

## Conceptes nous

### 1. Comunicació unicast vs broadcast

Fins ara, en l'exemple de l'eco, teníem un únic client connectat. En aplicacions reals, **múltiples clients** poden estar connectats simultàniament al servidor WebSocket.

Quan el servidor vol enviar un missatge, pot fer-ho de dues maneres:

- **Broadcast** (difusió): enviar el mateix missatge a **tots** els clients connectats.
- **Unicast** (enviament individual): enviar un missatge **només a un client concret**.

En aquest exemple farem servir **unicast**: quan finalitze el processament d'un fitxer, només notificarem al client que el va pujar, no a tots els clients connectats.

### 2. Identificació de clients

Per poder enviar missatges unicast, hem de poder **identificar cada client**. En aquest exemple:

- Cada client genera un **`clientId`** únic (guardat a `localStorage` del navegador). Més endavant, aquest identificador pot formar part d'un *token*.
- Quan el client connecta al WebSocket, envia un missatge de tipus `hello` amb el seu `clientId`:
  
  ```json
  { "type": "hello", "clientId": "abc-123-def" }
  ```

- El servidor guarda aquesta associació `clientId → WebSocket` en un `Map`:

  ```javascript
  const clientsById = new Map();
  clientsById.set(msg.clientId, ws);
  ```

Així, quan vulguem enviar un missatge a un client concret, busquem el seu WebSocket pel `clientId`.

### 3. Associació job → client

En aquest exemple, cada fitxer pujat representa una **tasca** o *job*. El fitxer JSON conté un `job_id` que identifica aquesta tasca:

```json
{
  "job_id": "id_1",
  "content": "contingut 1",
  "time": 15
}
```

Quan el servidor rep el fitxer, associa el `job_id` amb el `clientId` que l'ha pujat:

```javascript
const jobsById = new Map();
jobsById.set(jobId, clientId);
```

D'aquesta manera, quan finalitze el processament del `job_id`, el servidor pot trobar quin `clientId` ha de rebre la notificació.

### 4. Processament asíncron

El servidor no bloqueja la petició HTTP fins que acabe el processament. En lloc d'això:

1. Accepta el fitxer i retorna una resposta HTTP immediata:
   
   ```json
   { "status": "accepted", "job_id": "id_1", "file": "/id_1.txt" }
   ```

2. Simula el processament amb un temporitzador (en un cas real seria una tasca real):

   ```javascript
   await temporitzador(ms);
   ```

3. Quan acaba, envia la notificació per WebSocket:

   ```json
   {
     "job_id": "id_1",
     "status": "finished",
     "file": "/id_1.txt",
     "metadata": ["contingut 1"]
   }
   ```

## Implementació del servidor

### Estructura general

El servidor combina:

- **Express**: per gestionar peticions HTTP (pujada de fitxers).
- **Multer**: middleware per processar `multipart/form-data`.
- **WebSocketServer** (de `ws`): per gestionar les connexions WebSocket.
- **http.createServer**: per compartir el mateix port entre HTTP i WebSocket.

### Configuració inicial

```javascript
import express from "express";
import http from "http";
import { WebSocketServer } from "ws";
import multer from "multer";

const app = express();
const server = http.createServer(app);

// WebSocketServer amb noServer: true
// No crea el seu propi servidor HTTP, sinó que
// compartim el servidor HTTP d'Express
const wss = new WebSocketServer({ noServer: true });

const upload = multer({ dest: "uploads/" });
```

### Mapes d'estat

Per fer unicast necessitem dos mapes:

```javascript
// clientId -> WebSocket
const clientsById = new Map();

// jobId -> clientId
const jobsById = new Map();
```

### Endpoint de pujada: `/upload`

Aquest endpoint:

1. Rep el fitxer i el `clientId` via `multipart/form-data`.
2. Valida que siga un JSON vàlid i que continga `job_id`.
3. Guarda l'associació `job → client`.
4. Crea un fitxer `.txt` amb el contingut del JSON.
5. Retorna una resposta HTTP immediata.
6. Inicia el processament asíncron i, quan acaba, envia la notificació per WebSocket.

```javascript
app.post("/upload", upload.single("file"), async (req, res) => {
  // 1) Validació
  if (!req.file) {
    return res.status(400).json({ error: "No s'ha enviat cap fitxer." });
  }

  const clientId = req.body?.clientId;
  if (!clientId) {
    return res.status(400).json({ error: "Falta 'clientId'." });
  }

  // 2) Llegim i parsegem el JSON
  const content = await fs.readFile(req.file.path, "utf8");
  const jsonData = JSON.parse(content);

  const jobId = jsonData.job_id;
  if (!jobId) {
    return res.status(400).json({ error: "El JSON ha de contindre 'job_id'." });
  }

  // 3) Guardem associació job → client
  jobsById.set(jobId, clientId);

  // 4) Creem fitxer d'eixida
  const txtName = `${jobId}.txt`;
  const outputPath = path.join(PUBLIC_DIR, txtName);
  await fs.writeFile(outputPath, jsonData.content, "utf8");

  // 5) Resposta HTTP immediata
  res.status(200).json({
    status: "accepted",
    job_id: jobId,
    file: `/${txtName}`
  });

  // 6) Processament asíncron
  const ms = jsonData.time * 1000;
  await temporitzador(ms);

  // 7) Notificació unicast
  const message = {
    job_id: jobId,
    status: "finished",
    file: `/${txtName}`,
    metadata: [jsonData.content]
  };

  sendToClientByJobId(jobId, message);
});
```

### Funció d'enviament unicast

Aquesta funció busca el `clientId` associat al `jobId`, després busca el WebSocket associat a aquest client i li envia el missatge:

```javascript
function sendToClientByJobId(jobId, message) {
  // 1) Trobem quin client va pujar aquest job
  const clientId = jobsById.get(jobId);
  if (!clientId) {
    console.log(`No hi ha clientId per jobId=${jobId}`);
    return;
  }

  // 2) Trobem el WebSocket d'aquest client
  const ws = clientsById.get(clientId);
  if (!ws || ws.readyState !== ws.OPEN) {
    console.log(`Client ${clientId} no està connectat`);
    return;
  }

  // 3) Enviem el missatge
  ws.send(JSON.stringify(message));
}
```

### Gestió de connexions WebSocket

El servidor WebSocket gestiona:

1. **Handshake d'aplicació**: quan el client connecta, envia `{type: "hello", clientId: "..."}` per identificar-se.
2. **Registre**: guardem l'associació `clientId → ws`.
3. **Desregistre**: quan el client es desconnecta, l'eliminem del mapa.

```javascript
wss.on("connection", (ws, req) => {
  console.log("WS connectat");

  // Missatge de benvinguda
  ws.send(JSON.stringify({ type: "welcome", ts: Date.now() }));

  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());

    // Handshake: el client s'identifica
    if (msg.type === "hello" && msg.clientId) {
      ws.clientId = msg.clientId;
      clientsById.set(msg.clientId, ws);
      console.log(`Client registrat: ${msg.clientId}`);
    }
  });

  ws.on("close", () => {
    if (ws.clientId) {
      clientsById.delete(ws.clientId);
      console.log(`Client desregistrat: ${ws.clientId}`);
    }
  });
});
```

### Compartir port entre HTTP i WebSocket

Per utilitzar el mateix port (8080) per HTTP i WebSocket, interceptem l'event `upgrade`.

Abans d'això, hem de puntualitzar el següent. Si s'adoneu, ara no fem directament:

```js
const server = app.listen(PORT, () => {
  console.log("Servidor escoltant");
});
```

Sinò que creem el servidor manualment:

```js
const server = http.createServer(app);
```

Això és el que fa Express per baix quan fem directament el `app.listen`, però d'aquesta manera, ens permet interceptar els *upgade*:

```javascript
server.on("upgrade", (request, socket, head) => {
  const { url } = request;

  // Només acceptem WebSocket a /ws
  if (url === "/ws") {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
    return;
  }

  // Si no és /ws, tanquem la connexió
  socket.destroy();
});
```

I després ja podem fer el listen amb tot preparat:

```js

server.listen(8080, () => {
  console.log("HTTP: http://localhost:8080");
  console.log("WS:   ws://localhost:8080/ws");
});
```

## Implementació del client

El client consta d'un formulari per poder enviar fitxers, i alguns contenidors on mostrar la informació.

### Generació del clientId

El client genera un `clientId` únic i el guarda a `localStorage` per mantindre'l entre sessions. Si treballem amb *tokens* de JWT, podem guardar aquest id en el mateix token.

```javascript
const clientId =
  localStorage.getItem("clientId") || 
  (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));

localStorage.setItem("clientId", clientId);
```

### Connexió WebSocket amb handshake

Quan el WebSocket s'obri, el client envia el missatge `hello` per identificar-se:

```javascript
const ws = new WebSocket("ws://localhost:8080/ws");

ws.addEventListener("open", () => {
  ws.send(JSON.stringify({ type: "hello", clientId }));
  console.log("WS obert. Enviat hello.");
});

ws.addEventListener("message", (event) => {
  const data = JSON.parse(event.data);
  console.log("Notificació rebuda:", data);
  // Mostrar en la interfície
});
```

### Pujada del fitxer via HTTP

Quan l'usuari selecciona un fitxer i prem el botó, el client:

1. Crea un `FormData` amb el fitxer i el `clientId`.
2. Envia una petició POST a `/upload`.
3. Mostra la resposta HTTP (confirmació immediata).

```javascript
const formData = new FormData();
formData.append("file", file);
formData.append("clientId", clientId);

const res = await fetch("http://localhost:8080/upload", {
  method: "POST",
  body: formData
});

const data = await res.json();
console.log("Resposta HTTP:", data);
// { status: "accepted", job_id: "id_1", file: "/id_1.txt" }
```

Més tard, quan el processament acabe, el client rebrà la notificació per WebSocket:

```json
{
  "job_id": "id_1",
  "status": "finished",
  "file": "/id_1.txt",
  "metadata": ["contingut 1"]
}
```

## Flux complet

El flux complet de tot el processament per enviar un fitxer al servidor és el següent:

```mermaid
sequenceDiagram
    participant Client
    participant Servidor HTTP
    participant Servidor WS
    participant Procés Asíncron

    Note over Client,Procés Asíncron: 1. Establiment de WebSocket
    
    Client->>Servidor HTTP: HTTP GET /ws + Upgrade: websocket
    Servidor HTTP->>Servidor WS: handleUpgrade()
    Servidor WS-->>Client: 101 Switching Protocols
    Note over Client,Servidor WS: Connexió WebSocket establerta
    
    Servidor WS-->>Client: {type: "welcome"}
    Client->>Servidor WS: {type: "hello", clientId}
    Note over Servidor WS: Registra clientId → ws
    
    Note over Client,Procés Asíncron: 2. Pujada i processament
    
    Client->>Servidor HTTP: POST /upload (file + clientId)
    Note over Servidor HTTP: Valida fitxer i extreu job_id
    Note over Servidor HTTP: Associa job_id → clientId
    Servidor HTTP-->>Client: {status: "accepted", job_id, file}
    
    Servidor HTTP->>Procés Asíncron: Inicia processament
    Note over Procés Asíncron: await temporitzador(time ms)
    
    Procés Asíncron->>Servidor WS: sendToClientByJobId(jobId, message)
    Note over Servidor WS: Busca clientId per jobId<br/>Busca ws per clientId
    Servidor WS-->>Client: {job_id, status: "finished", file}
```

Aquest exemple mostra un patró molt utilitzat en aplicacions modernes i ens proporciona les bases per construir sistemes de notificacions, cues de tasques, i altres aplicacions en temps real.