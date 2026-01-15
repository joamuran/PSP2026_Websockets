

### Exemple de websockets amb NodeJS

En versions recents de Node.js (concretament en la versió 22 de forma estable), NodeJS ofereix suport natiu per a websockets del costat del client, però no per als servidors.

Així significa que quan desenvolupem un client no necessitarem cap llibreria, però quan desenvolupem un servidor sí.

#### Creació del servidor

La llibreria que utilitzarem per implementar websockets del costat de servidor és [ws](https://www.npmjs.com/package/ws).

Per instal·lar aquesta llibreria i afegir-la a un projecte creat prèviament amb `npm init` co configurat com a `type`:`module`, fem el següent:

```
npm install ws
```

El codi bàsic del servidor tindrà el següent aspecte:

```js
// Importem la llibreria ws
import { WebSocketServer } from "ws";

// Creem el servidor de websockets, per a que
// escolte pel port 8080
// (wss=>Web_Server_Socket)
const wss = new WebSocketServer({ port: 8080 });

// Programem un escoltador d'events per a l'event
// connection, que es dispara quan el servidor rep una
// connexió, proporcionant el websocket per comunicar-nos 
// amb el client que ha iniciat la connexió
wss.on('connection', ws => {
    // Aci afegim la resta de codi
    // ...
});
```

Com veiem, el que fem és crear un servidor de websockets que atén peticions pel port 8080. En el moment es rep una connexió (es detecta l'event *connection*) se'ns proporciona un websocket a través del qual comunicar-nos amb el client.

Una vegada tenim aquest websocket, programem els diferents callbacks en resposta als events que s'hi puguen produir (concretament l'event *message* quan es rep un missatge), i enviem un missatge de benvinguda al client:

```js
wss.on('connection', ws => {
    
    ws.on('message', message => {
        console.log("Missatge rebut:", message.toString());
        ws.send(`Echo: ${message}`);
    });

    ws.send("Benvingut al servidor WebSocket!");
});
```

Com veiem, estem programant un servidor d'*eco*, que *rebota* tots els misstges que rep per part del client. Observeu que per escriure al websocket fem ús de `send`, independentment de si és un missatge en resposta a una petició o per enviar-li un missatge de benvinguda.

Observem també que per mostrar el missatge rebut fem un `toString()`. Això és perquè *message* és un buffer de bytes (com un *stream* de Java quan llegim un fitxer/procés/socket), pel que l'hem de transformar a text.

#### Creació del client

El codi del client serà molt semblant al servidor, amb la diferència que ara no hem de preparar cap servidor de websockets. Simplement creem un websocket:

```js
const socket = new WebSocket("ws://localhost:8080");
```

Recordeu que des del navegador o a partir de la versió 21/22 de nodejs aquesta funcionalitat és nativa, pel que no hem d'instal·lar cap llibreria.

Ara, amb este socket detectem els següents events:

* `open`, que es dispara quan es crea la connexió al servidor. En este cas, quan això pasa, es mostra un text per la consola del client per informar de la connexió i s'envia un missatge *Hola Servidor!* al servidor:

    ```js
    socket.addEventListener('open', () => {
    console.log("Connectat al servidor");
    socket.send("Hola servidor!");
    });
    ```

* `message`, que es dispara quan es rep un missatge a través del socket. En aquest cas, el que farem serà mostrar aquest missatge per la consola.

    ```js
    socket.addEventListener('message', event => {
        console.log("Rebut:", event.data);
    });
    ```
