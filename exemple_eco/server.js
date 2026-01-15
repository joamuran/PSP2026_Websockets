// Importem la llibreria
import { WebSocketServer } from "ws";


// Creem el servidor de websockets, per a que
// escolte pel port 8080
// (wss=>Web_Server_Socket)
const wss = new WebSocketServer({ port: 8080 });


// L'event "connection" es dispara en el servidor
// de websockets quan es rep una connexió per
// part d'un client al websocket.
// Quan es connecta un client, en ws tenim 
// el websocket pel que comunicar-nos amb ell.
wss.on('connection', ws => {
    // Mostrem un text al servidor quan es rep la connexió
    console.log("Nova connexió WebSocket");

    // L'event message del websocket es dispara
    // quan el servidor rep un missatge
    ws.on('message', message => {
        // Mostrem el missatge per la pantalla sel servidor
        // message es un buffer de bytes, pel que l'hem de
        // convertir a String.
        console.log("Missatge rebut:", message.toString());

        // I ara retornem al client el missatge que ens 
        // ha enviat.
        ws.send(`Echo: ${message}`);
    });

    // Quan es rep cada connexió, enviem un missatge
    // de benvinguda al client
    ws.send("Benvingut al servidor WebSocket!");
});