# SkyBell

Reliez vos sonnettes vidéo **SkyBell** à Gladys : sachez quand quelqu'un sonne ou bouge devant la porte, voyez la dernière image, et pilotez l'anneau lumineux, le carillon extérieur et le mode ne pas déranger.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **SkyBell** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Les sonnettes SkyBell n'ont pas d'API locale : l'intégration lit le **cloud SkyBell** avec votre compte SkyBell, comme l'application officielle.

1. Ouvrez l'onglet **Configuration** de l'intégration.
2. Renseignez l'**e-mail** et le **mot de passe** du compte SkyBell auquel vos sonnettes sont liées.
3. Si besoin, changez l'**intervalle de rafraîchissement** (30 s par défaut, de 15 s à 300 s) : un appui ou un mouvement arrive dans Gladys au plus tard après ce délai.
4. Enregistrez. L'état passe à « connecté », et **Tester la connexion** indique le nombre de sonnettes trouvées.
5. Ouvrez l'onglet **Découverte** et ajoutez vos sonnettes.

Le mot de passe n'est envoyé qu'au cloud SkyBell : il n'est jamais écrit dans les logs ni sur le disque.

## Appareils

Chaque sonnette du compte devient un appareil Gladys :

| Fonctionnalité           | Rôle                                                                      |
| ------------------------ | ------------------------------------------------------------------------- |
| Appui (Ring)             | Passe à 1 quand on appuie sur le bouton, revient à 0 au rafraîchissement  |
| Mouvement (Motion)       | Passe à 1 quand un mouvement est détecté, revient à 0 au rafraîchissement |
| Dernière image           | Image du dernier appui ou mouvement (ou l'avatar de la sonnette)          |
| Anneau lumineux          | Marche/arrêt, luminosité (0-100 %) et couleur de l'anneau LED             |
| Carillon extérieur       | Volume du carillon extérieur : coupé, faible, moyen, fort                 |
| Ne pas déranger          | Coupe le carillon intérieur                                               |
| Carillon extérieur coupé | Coupe le carillon extérieur                                               |
| Détection de mouvement   | Active ou désactive la détection de mouvement                             |

Une sonnette partagée avec vous en lecture seule n'a que l'appui, le mouvement et l'image. La carte de l'appareil affiche un badge **cloud**, ou **injoignable** quand la sonnette est hors ligne.

## Scènes et tableaux de bord

**Déclencheurs de scène**

- **Appui sur la sonnette** : quelqu'un a appuyé sur le bouton (filtre : sonnette). Variables : nom de la sonnette, heure de l'appui.
- **Mouvement devant la porte** : la sonnette a détecté un mouvement (filtre : sonnette). Variables : nom de la sonnette, heure du mouvement.
- **Sonnette en ligne ou hors ligne** : une sonnette a perdu ou retrouvé sa connexion (filtres : sonnette, nouvel état). Variables : nom de la sonnette, nouvel état.

**Actions de scène**

- **Actualiser les sonnettes SkyBell** : lit le cloud tout de suite. Sorties : nombre de sonnettes, nombre en ligne.
- **Mettre à jour l'image de la sonnette** : récupère la dernière image et la publie sur la caméra de la sonnette — enchaînez avec l'action Gladys « Envoyer une image de caméra » pour la recevoir. Sorties : mise à jour, origine (button, motion, on_demand, avatar), heure.
- **Régler le carillon extérieur** : coupé, faible, moyen ou fort. Sortie : volume.

L'anneau lumineux et les interrupteurs sont des fonctionnalités classiques : pilotez-les avec l'action Gladys « Contrôler un appareil ».

**Widget de tableau de bord**

Le widget **Sonnette SkyBell** montre la dernière image, la connexion, le dernier appui et le dernier mouvement, le Wi-Fi, le carillon extérieur et le mode ne pas déranger, avec les boutons **Actualiser**, **Nouvelle image** et **Ne pas déranger**. Choisissez la sonnette dans ses réglages (la première du compte par défaut).

## Limites

- Seule la **SkyBell HD** est prise en charge, comme dans Home Assistant.
- Pas de vidéo en direct : la caméra montre l'image du dernier événement.
- Le cloud SkyBell est lu à intervalle régulier : un appui arrive avec au plus un intervalle de retard.
- Un compte SkyBell et une connexion Internet sont nécessaires.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-skybell/issues).
