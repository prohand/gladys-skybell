# SkyBell

Conecte sus timbres con vídeo **SkyBell** a Gladys: sepa cuándo alguien llama o se mueve delante de la puerta, vea la última imagen y controle el anillo de luz, el timbre exterior y el modo no molestar.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **SkyBell** y haga clic en **Instalar**.
3. Espere a que el contenedor arranque: la integración aparece en la lista.

## Configuración

Los timbres SkyBell no tienen API local: la integración lee la **nube de SkyBell** con su cuenta SkyBell, como la aplicación oficial.

1. Abra la pestaña **Configuración** de la integración.
2. Introduzca el **correo electrónico** y la **contraseña** de la cuenta SkyBell a la que están vinculados sus timbres.
3. Si lo desea, cambie el **intervalo de actualización** (30 s por defecto, de 15 s a 300 s): una llamada o un movimiento llega a Gladys como máximo tras este tiempo.
4. Guarde. El estado pasa a «conectado», y **Probar la conexión** indica el número de timbres encontrados.
5. Abra la pestaña **Descubrimiento** y añada sus timbres.

La contraseña solo se envía a la nube de SkyBell: nunca se escribe en los registros ni en el disco.

## Dispositivos

Cada timbre de la cuenta se convierte en un dispositivo de Gladys:

| Función                    | Qué hace                                                                  |
| -------------------------- | ------------------------------------------------------------------------- |
| Llamada (Ring)             | Pasa a 1 al pulsar el botón, vuelve a 0 en la siguiente actualización     |
| Movimiento (Motion)        | Pasa a 1 al detectar movimiento, vuelve a 0 en la siguiente actualización |
| Última imagen              | Imagen de la última llamada o movimiento (o el avatar del timbre)         |
| Anillo de luz              | Encendido/apagado, brillo (0-100 %) y color del anillo LED                |
| Timbre exterior            | Volumen del timbre exterior: apagado, bajo, medio, alto                   |
| No molestar                | Silencia el timbre interior                                               |
| Timbre exterior silenciado | Silencia el timbre exterior                                               |
| Detección de movimiento    | Activa o desactiva la detección de movimiento                             |

Un timbre compartido con usted en modo solo lectura solo tiene la llamada, el movimiento y la imagen. La tarjeta del dispositivo muestra una insignia **nube**, o **inaccesible** cuando el timbre está sin conexión.

## Escenas y paneles

**Disparadores de escena**

- **Timbre pulsado**: alguien pulsó el botón (filtro: timbre). Variables: nombre del timbre, hora de la llamada.
- **Movimiento en la puerta**: el timbre detectó movimiento (filtro: timbre). Variables: nombre del timbre, hora del movimiento.
- **Timbre en línea o sin conexión**: un timbre perdió o recuperó su conexión (filtros: timbre, nuevo estado). Variables: nombre del timbre, nuevo estado.

**Acciones de escena**

- **Actualizar los timbres SkyBell**: lee la nube ahora. Salidas: número de timbres, número en línea.
- **Actualizar la imagen del timbre**: obtiene la imagen más reciente y la publica en la cámara del timbre — siga con la acción de Gladys «Enviar una imagen de cámara» para recibirla. Salidas: actualizada, origen (button, motion, on_demand, avatar), hora.
- **Ajustar el timbre exterior**: apagado, bajo, medio o alto. Salida: volumen.

El anillo de luz y los interruptores son funciones normales: contrólelos con la acción de Gladys «Controlar un dispositivo».

**Widget del panel**

El widget **Timbre SkyBell** muestra la última imagen, la conexión, la última llamada y el último movimiento, el Wi-Fi, el timbre exterior y el modo no molestar, con los botones **Actualizar**, **Nueva imagen** y **No molestar**. Elija el timbre en sus ajustes (por defecto, el primero de la cuenta).

## Limitaciones

- Solo se admite el **SkyBell HD**, como en Home Assistant.
- Sin vídeo en directo: la cámara muestra la imagen del último evento.
- La nube de SkyBell se lee a intervalos: una llamada llega con hasta un intervalo de retraso.
- Se necesitan una cuenta SkyBell y una conexión a Internet.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-skybell/issues).
