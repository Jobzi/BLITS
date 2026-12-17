# Cosmic Rush

Juego espacial de reflejos y memoria en español. Requiere Node.js 22.18 o posterior. Se probó con Node.js 24.

```sh
npm ci
npm run build
npm start
```

Abre la dirección que imprime el servidor. El puerto por defecto es 4173. Si está ocupado por la versión anterior, usa `PORT=4174 npm start` y abre `http://localhost:4174`. Para invitar a otras personas de la misma red, abre el juego con la IP local de la Mac en lugar de `localhost` antes de crear la sala. El botón **Copiar invitación** usa la dirección con la que abriste el juego.

## Partida

El anfitrión elige 10, 30 o 60 cartas y comienza cuando haya de 2 a 8 personas. Para jugar sin compañía, elige **Practicar en solitario**. Pulsa una figura o usa las teclas del 1 al 5 en el orden de las figuras.

Elige la figura que tenga su color original. Si ninguna coincide, elige la figura que no aparece ni como objeto ni como color. El servidor acepta la primera respuesta correcta de cada ronda. Cada participante dispone de un intento y 12 segundos.

- **Clásico.** Gana quien reúna más cartas. Un fallo cuesta una carta si tienes alguna. Quien acierte recibe también las cartas perdidas en esa ronda.
- **Memoria.** La carta se muestra durante un segundo. Luego se oculta y comienza el turno de respuesta. La puntuación es la del clásico.
- **Supervivencia.** Cada jugador empieza con tres vidas. Un fallo cuesta una vida en lugar de una carta. Si se agota el tiempo, pierde una vida quien no haya contestado. Si alguien acierta antes, no se penaliza a quien no haya respondido. Sin vidas se puede seguir observando. Gana el último en pie. Si se termina el mazo, se comparan las vidas y luego los puntos. En solitario, intenta llegar al final del mazo con vida.
- **¿Coger o decir?** Usa **Decir** antes de elegir la figura si la carta muestra un planeta. En otro caso, usa **Coger**.

Las salas viven en la memoria de un único proceso. Si cierras la pestaña o pierdes la conexión, sales de la partida. Reiniciar el servidor borra las salas.

## Desarrollo y verificación

- `npm run dev` sirve el cliente con Vite y el servidor de salas en el mismo puerto. Usa `PORT=4174 npm run dev` si el 4173 ya está ocupado.
- `npm test` comprueba el mazo, las reglas y las salas con clientes de Socket.IO.
- `npm run build && npm run test:browser` usa Chrome instalado en la máquina. Prueba dos sesiones independientes, una partida individual y la revancha. Guarda capturas en `preview/`.
- `art/crew.svg` contiene las cinco figuras por capas. `figures.ts` aplica las paletas de color y `style.css` anima las piezas. `art/sky.py` genera el paisaje y las texturas de `public/cosmos/`. El juego no necesita Python para ejecutarse.

## GitHub Pages

[Jugar en el navegador](https://jobzi.github.io/BLITS/). La versión estática ejecuta los cuatro modos en solitario sin conectarse a un servidor de salas. Cada actualización de `main` ejecuta las pruebas y publica `dist-pages/` mediante GitHub Actions. Para probar el sitio estático con Chrome antes de publicar, ejecuta `npm run build:pages && node tests/pages.mjs`.

Las salas en línea necesitan un servidor Node.js persistente con HTTPS y soporte de WebSocket. Instala el proyecto en el servidor con `npm ci`, compila con `npm run build` y ejecuta `npm start` con el `PORT` del proveedor. Configura la variable de repositorio `VITE_GAME_SERVER_URL` con el origen HTTPS público del servidor (sin credenciales) y vuelve a ejecutar el flujo de Pages. Las invitaciones apuntarán al sitio de Pages y las salas usarán ese servidor.
