# SkyBell

Verbinden Sie Ihre **SkyBell**-Videotürklingeln mit Gladys: Erfahren Sie, wann jemand klingelt oder sich vor der Tür bewegt, sehen Sie das letzte Bild und steuern Sie den Leuchtring, den Außengong und den Nicht-stören-Modus.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **SkyBell** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

SkyBell-Türklingeln haben keine lokale API: Die Integration liest die **SkyBell-Cloud** mit Ihrem SkyBell-Konto, wie die offizielle App.

1. Öffnen Sie den Reiter **Konfiguration** der Integration.
2. Geben Sie die **E-Mail-Adresse** und das **Passwort** des SkyBell-Kontos ein, mit dem Ihre Türklingeln verbunden sind.
3. Ändern Sie bei Bedarf das **Aktualisierungsintervall** (standardmäßig 30 s, 15 s bis 300 s): Ein Klingeln oder eine Bewegung erscheint spätestens nach dieser Zeit in Gladys.
4. Speichern Sie. Der Status wechselt zu „verbunden“, und **Verbindung testen** zeigt die Anzahl der gefundenen Türklingeln.
5. Öffnen Sie den Reiter **Erkennung** und fügen Sie Ihre Türklingeln hinzu.

Das Passwort wird nur an die SkyBell-Cloud gesendet: Es wird nie protokolliert oder auf die Festplatte geschrieben.

## Geräte

Jede Türklingel des Kontos wird ein Gladys-Gerät:

| Funktion           | Bedeutung                                                               |
| ------------------ | ----------------------------------------------------------------------- |
| Klingeln (Ring)    | Wird 1, wenn die Taste gedrückt wird, bei der nächsten Aktualisierung 0 |
| Bewegung (Motion)  | Wird 1 bei erkannter Bewegung, bei der nächsten Aktualisierung 0        |
| Letztes Bild       | Bild des letzten Klingelns oder der letzten Bewegung (oder Avatar)      |
| Leuchtring         | Ein/Aus, Helligkeit (0-100 %) und Farbe des LED-Rings                   |
| Außengong          | Lautstärke des Außengongs: aus, leise, mittel, laut                     |
| Nicht stören       | Schaltet den Innengong stumm                                            |
| Außengong stumm    | Schaltet den Außengong stumm                                            |
| Bewegungserkennung | Schaltet die Bewegungserkennung ein oder aus                            |

Eine nur lesend mit Ihnen geteilte Türklingel hat nur Klingeln, Bewegung und Bild. Die Gerätekarte zeigt ein **Cloud**-Abzeichen, oder **nicht erreichbar**, wenn die Türklingel offline ist.

## Szenen und Dashboards

**Szenen-Auslöser**

- **Türklingel gedrückt**: Jemand hat die Taste gedrückt (Filter: Türklingel). Variablen: Name der Türklingel, Zeitpunkt des Klingelns.
- **Bewegung an der Tür**: Die Türklingel hat eine Bewegung erkannt (Filter: Türklingel). Variablen: Name der Türklingel, Zeitpunkt der Bewegung.
- **Türklingel online oder offline**: Eine Türklingel hat ihre Verbindung verloren oder wiederhergestellt (Filter: Türklingel, neuer Status). Variablen: Name der Türklingel, neuer Status.

**Szenen-Aktionen**

- **SkyBell-Türklingeln aktualisieren**: Liest die Cloud sofort. Ausgaben: Anzahl der Türklingeln, Anzahl online.
- **Bild der Türklingel aktualisieren**: Holt das neueste Bild und veröffentlicht es auf der Kamera der Türklingel — danach mit der Gladys-Aktion „Kamerabild senden“ empfangen. Ausgaben: aktualisiert, Quelle (button, motion, on_demand, avatar), Zeitpunkt.
- **Außengong einstellen**: aus, leise, mittel oder laut. Ausgabe: Lautstärke.

Der Leuchtring und die Schalter sind normale Funktionen: Steuern Sie sie mit der Gladys-Aktion „Gerät steuern“.

**Dashboard-Widget**

Das Widget **SkyBell-Türklingel** zeigt das letzte Bild, die Verbindung, das letzte Klingeln und die letzte Bewegung, das WLAN, den Außengong und den Nicht-stören-Modus, mit den Tasten **Aktualisieren**, **Neues Bild** und **Nicht stören**. Wählen Sie die Türklingel in seinen Einstellungen (standardmäßig die erste des Kontos).

## Einschränkungen

- Nur die **SkyBell HD** wird unterstützt, wie in Home Assistant.
- Kein Live-Video: Die Kamera zeigt das Bild des letzten Ereignisses.
- Die SkyBell-Cloud wird in festen Abständen gelesen: Ein Klingeln kommt mit bis zu einem Intervall Verzögerung an.
- Ein SkyBell-Konto und eine Internetverbindung sind erforderlich.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-skybell/issues).
