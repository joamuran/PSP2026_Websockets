# Comunicacions en xarxa. Sockets i websockets

Anem a treballar el RA3 del mòdul de PSP:

>
> RA3. Programa mecanismes de comunicació en xarxa emprant sockets i analitzant l'escenari d'execució.
>

I els següents resultats d'aprenentatge:

> * RA3.a) S'han **identificat escenaris** que precisen establir comunicació en xarxa entre diverses aplicacions.
> * RA3.b) S'han identificat els **rols de client i de servidor** i les seues funcions associades.
> RA3.c) S'han reconegut **llibreries i mecanismes del llenguatge de programació** que permeten programar aplicacions en xarxa.
> * RA3.d) S'ha analitzat el concepte de **socket**, els seus tipus i característiques. 
> * RA3.e) S'han utilitzat sockets per **programar una aplicació client que es comunique amb un servidor**.
> * RA3.f) S'ha desenvolupat una aplicació **servidor en xarxa** i verificat el seu funcionament.
> * RA3.g) S'han desenvolupat aplicacions que utilitzen **sockets per intercanviar informació**.
> * RA3.h) S'han utilitzat fils per possibilitar la comunicació simultània de diversos clients amb el servidor.
> * RA3.i) S'han caracteritzat els **models de comunicació** més usuals en les arquitectures d'aplicacions distribuïdes.
> * RA3.j) S'han depurat i documentat les aplicacions desenvolupades.

En aquest document anem a tractar més concretament:

* Què és un **socket** i com s’utilitza per comunicar dos processos.
* Veurem diferència entre **comunicació basada en petició-resposta (HTTP/REST)** i les **comunicacions persistents** que ens ofereixen els sokets.
* Què són són els **WebSockets**, per què s’utilitzen i com funcionen a nivells conceptuals i pràctics.
* Implementar un servidor i client senzills de WebSockets utilitzant Node.js.--

## Introducció: comunicació entre processos i xarxes

Fins ara hem treballat amb APIs *REST* i HTTP: cada vegada que el client vol dades del servidor, envia una petició HTTP i el servidor respon. Aquest model és **petició-resposta** i **cada petició obre i tanca una connexió** HTTP.

Per contra, en moltes aplicacions modernes (xats en temps real, notificacions, jocs, panells d’estat, etc.), volem que el servidor puga enviar dades al client *sense que el client haja de fer una nova petició cada vegada*. Això requereix **connexions persistents i bidireccionals**, i aci és on entren els **sockets** i, en entorns web, els **WebSockets**.

## Què és un *socket*?

Un **socket** és una abstracció de programari que representa un **punt de comunicació entre dues aplicacions** a través d’una xarxa. Es tracta d'un canal a través del qual dos processos (generalment en equips diferents) poden enviar i rebre bytes de dades.

Amb un *socket*, una aplicació connecta a **una adreça IP i un port**, i manté *una connexió TCP* oberta. Aquesta connexió:

* És **persistent** mentre existisca el socket.
* Permet enviar dades en *ambdues direccions*.
* No segueix el model petició-resposta (*full-duplex*) de les peticions HTTP.

En Node.js podem utilitzar sockets de baix nivell amb el mòdul `net`, però per webs normalment fem servir *WebSockets*, que són una capa sobre TCP adaptada als navegadors.


## HTTP/REST, sockets i WebSockets

### HTTP

El protocol HTTP és un protocol a nivell d'aplicació, al qual les peticions són independents les unes de les altres (*stateless*), i és ideal per a APIs que no necessiten actualitzacions constants, com les APIs REST, basades en peticions-respostes.
¨
Veiem, a mode d'exemple el següent diagrama de seqüència on es realitzen dos peticions d'un client a un servidor:

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Client->>Server: HTTP GET /api/dades
    Server-->>Client: 200 OK + JSON
    Note over Client,Server: Connexió tancada

    Client->>Server: HTTP POST /api/dades
    Server-->>Client: 201 Created
    Note over Client,Server: Nova connexió
```

Com podem veure:

* Cada petició és **independent**
* El servidor **no pot enviar dades si el client no les demana**, ja que se segueix un model "petició-resposta".
* Model *request → response*


**Què passaria si necessitàrem que el servidor ens informara d'algun event**

Quan necessitem informació d'una manera més o menys constant del servidor (per exemple saber l'estat d'un procés remot), no tenim més remei que, implementar un mecanisme de *polling* sobre HTTP. És a dir, cada cert nombre de segons, enviem una petició al servidor preguntant per l'estat:

```mermaid
sequenceDiagram
    participant Client
    participant Server

    loop Cada X segons
        Client->>Server: HTTP GET /api/estat
        Server-->>Client: 200 OK + estat
    end
```

Aquest és un mecanisme que, tot i funcionar, ni treballa en *temps real*, ja que s'actualitza cada cert nombre de segons, i a més, *inunda* la xarxa de peticions, amb el conseqüent cost en càrrega d'aquesta (i també mediambiental!).

### Sockets (TCP)

Com hem comentat, un socket és un punt de comunicació entre dos processos que permet establir una connexió directa i persistent sobre TCP (protocol a nivell de transport). Una vegada establerta la connexió, ambdues parts poden enviar dades en qualsevol moment, sense necessitat de peticions explícites.

Per tant, i a diferència d’HTTP:

* La **connexió no es tanca** després de cada missatge
* **No existeix** un model fix de **petició–resposta**
* El protocol de comunicació (format i significat dels missatges) el defineixen les aplicacions

Veiem un exemple del funcionament:

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Client->>Server: Connexió TCP (socket)
    Note over Client,Server: Connexió oberta

    Client->>Server: Enviament de dades
    Server-->>Client: Resposta

    Server-->>Client: Enviament de dades
    Client-->>Server: Confirmació

    Note over Client,Server: Connexió es manté oberta
```

Com podem observar:

* La connexió és **persistent**
* Tant el **client com el servidor poden iniciar l’enviament de dades**
* Es tracta d'una comunicació bidireccional o *fullduplex*.

L'únic problema que presenta aquest mecanisme és que no és accessible directament des del navegador per qüesitons de segureat.

### WebSockets

Els WebSockets resolen el problema anterior portant el model de socket TCP al món web.

Els protocol Websocket (definit al RFC 6455) estableix un mecanisme de connexió persistent i bidireccional, que:

* **Comença** com una **connexió HTTP**
* Fa un **canvi de protocol (upgrade)**
* Acaba funcionant com un **socket**

#### Establiment de la connexió WebSocket (handshake)

El procés d’establiment s’inicia amb una petició HTTP especial:

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Client->>Server: HTTP GET /endpoint <br> Upgrade: websocket
    Server-->>Client: 101 Switching Protocols
    Note over Client,Server: Connexió WebSocket establerta
```

> 
> El *Handshake*
> 
> Quan el client inicia la comunicació amb el servidor es realitza una mena de salutació (*handshake* o encaixada de mans). Aquest primer missatge HTTP té el format:
> 
> ```
> Upgrade: websocket
> Connection: Upgrade
> Sec-WebSocket-Key: <random>
> ```
> 
> Quan el servidor rep aquesta petició, si accepta el websocket (ha d'estar preparat per fer-ho), respon amb el missatge **101 Switching Protocols**.
>
> Des d’aquest punt, es deixa de parlar HTTP i es passa a un **protocol de marcs (frames)** específic de WebSockets.
>

A partir d’aquest moment que ja no 'utilitza HTTP, la connexió queda oberta, de manera que qualsevol de les dos entitats (client o servidor), pot enviar dades a través d'ell:

```mermaid
sequenceDiagram
    participant Client
    participant Server

    Client->>Server: Missatge WebSocket
    Server-->>Client: Missatge WebSocket

    Server-->>Client: Nova notificació
    Client->>Server: Confirmació
```

Com veiem, no cal establir connexió, ja que aquesta és persistent, i a més, ja no segueix el model petició-resposta, sinò que **el servidor, per ell mateix pot enviar dades al client**. Això ho fa ideal per a aplicacions en temps real.

Els websockets combinen doncs el millor dels dos protocols: la compatibilitat web d’HTTP amb la potència dels sockets persistents.

## Exemples

* [Servei d'eco](./exemple_eco): Es tracta d'un senzill exemple de funcionament dels websockets, que implementa un senzill servei d'eco. Tindrem un servidor de websockets, i un client, que enviarà un missatge al servidor, i aquest li retornarà el mateix missatge.

* [Servei de pujada de fitxers](./exemple_fitxers): Es tracta d'un exemple més complex, on tindrem un client web que envia fitxers al servidor. Els fitxers seran senzills fitxers en format JSON que el servidor llegeix, i al cap d'un temps (indicat al JSON) envia una resposta al client. En aquest cas, s'iniciarà una comunicació HTTP, i veurem com es fa l'upgrade per aprofitar la mateixa connexió per establir una comunicació per websockets.
