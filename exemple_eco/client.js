
// Creem un websocket
// Aquest ve integrat en nodejs 22, pel que
// no necessitem la llibreria ws
const socket = new WebSocket("ws://localhost:8080");

// Quan el socket estiga obert, el que farem és
// mostra el text com a que estem connectats, 
// i enviar el missatge "Hola servidor!" al servidor.
socket.addEventListener('open', () => {
  console.log("Connectat al servidor");
  socket.send("Hola servidor!");
});

// Configurem un escoltadors d'esdeveniments per a 
// quan rebem un missatge a través del socket
socket.addEventListener('message', event => {
  console.log("Rebut:", event.data);
});
