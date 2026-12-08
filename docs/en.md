# SkyBell

Connect your **SkyBell** video doorbells to Gladys: know when someone rings or moves at the door, see the last snapshot, and control the ring light, the outdoor chime and the do-not-disturb mode.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **SkyBell** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

SkyBell doorbells have no local API: the integration reads the **SkyBell cloud** with your SkyBell account, like the official app.

1. Open the **Configuration** tab of the integration.
2. Enter the **email** and the **password** of the SkyBell account your doorbells are linked to.
3. Optionally change the **refresh interval** (30 s by default, 15 s to 300 s): a ring or a motion shows up in Gladys at most this long after it happened.
4. Save. The status turns to "connected", and **Test the connection** tells how many doorbells were found.
5. Open the **Discovery** tab and add your doorbells.

The password is only sent to the SkyBell cloud: it is never logged nor written to disk.

## Devices

Each doorbell of the account becomes a Gladys device:

| Feature             | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| Ring                | Becomes 1 when the button is pressed, back to 0 at the next refresh |
| Motion              | Becomes 1 when motion is detected, back to 0 at the next refresh    |
| Last snapshot       | Picture of the last ring or motion (or the doorbell avatar)         |
| Ring light          | On/off, brightness (0-100 %) and color of the LED ring              |
| Outdoor chime       | Volume of the outdoor chime: off, low, medium, high                 |
| Do not disturb      | Mutes the indoor chime                                              |
| Outdoor chime muted | Mutes the outdoor chime                                             |
| Motion detection    | Turns motion sensing on or off                                      |

A doorbell shared with you in read-only mode only has the ring, motion and snapshot features. The device card shows a **cloud** badge, or **unreachable** when the doorbell is offline.

## Scenes and dashboards

**Scene triggers**

- **Doorbell pressed**: someone pressed the button (filter: doorbell). Variables: doorbell name, time of the ring.
- **Motion at the door**: the doorbell detected motion (filter: doorbell). Variables: doorbell name, time of the motion.
- **Doorbell online or offline**: a doorbell lost or got back its connection (filters: doorbell, new status). Variables: doorbell name, new status.

**Scene actions**

- **Refresh the SkyBell doorbells**: read the cloud now. Outputs: number of doorbells, number online.
- **Update the doorbell snapshot**: fetch the newest picture and publish it on the doorbell camera — follow it with the Gladys "Send a camera image" action to receive it. Outputs: updated, source (button, motion, on_demand, avatar), time.
- **Set the outdoor chime**: off, low, medium or high. Output: volume.

The ring light and the switches are regular features: drive them with the Gladys "Control a device" action.

**Dashboard widget**

The **SkyBell doorbell** widget shows the last snapshot, the connection, the last ring and motion, the Wi-Fi, the outdoor chime and the do-not-disturb mode, with **Refresh**, **New snapshot** and **Do not disturb** buttons. Pick the doorbell in its settings (the first one of the account by default).

## Limitations

- Only the **SkyBell HD** is supported, like in Home Assistant.
- No live video: the camera shows the snapshot of the last event.
- The SkyBell cloud is read on a timer: a ring arrives with up to one refresh interval of delay.
- A SkyBell account and an Internet connection are required.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-skybell/issues).
