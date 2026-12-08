# CENTREX Community

Vos modèles d'IA en local, sur votre ordinateur, sans connexion après le téléchargement : rien ne sort de votre poste.
Application de bureau (Windows, Linux, macOS Apple Silicon) construite sur [llama.cpp](https://github.com/ggml-org/llama.cpp), dans l'esprit de LM Studio.

Par [Intelligence Privée](https://intelligence-privee.com).

## Fonctions

- **Découvrir** : catalogue de petits modèles (Qwen3 4B, Gemma 3 4B, Llama 3.2 3B, SmolLM3 3B, Phi-4 mini, en Q4_K_M), téléchargement avec reprise, ajout de n'importe quel fichier `.gguf` depuis Hugging Face.
- **Mes modèles** : gestion des modèles téléchargés, indication de compatibilité avec la mémoire du poste.
- **Discussion** : réponses en continu, instructions système, température, longueur de réponse, vitesse affichée, historique local.
- **GPU** : CPU, Vulkan (Windows, Linux) ou Metal (Mac), nombre de couches confiées au GPU.
- **Serveur local** compatible API OpenAI (port 1234 par défaut), utilisable par vos autres logiciels, clé d'API facultative.

## Compiler

```sh
npm install
sh scripts/fetch-llama.sh   # binaires llama.cpp (version figée) pour chaque plateforme
npx electron-builder --win nsis --linux AppImage --publish never
npx electron-builder --mac zip --arm64 --publish never
```

Les installeurs sont produits dans `dist/`. Sous Linux, `libgomp1` (et `libvulkan1` pour le GPU) doivent être installés.

## Structure

- `main.js` : processus principal (catalogue, téléchargements, lancement de `llama-server`, détection du matériel).
- `preload.js` : passerelle sécurisée entre l'interface et le processus principal.
- `ui/` : interface (HTML, CSS, JavaScript sans framework).
- `scripts/fetch-llama.sh` : récupération des binaires llama.cpp.

## Licences

Code de l'application : MIT. llama.cpp : MIT. Chaque modèle a sa propre licence (Apache 2.0, MIT, Gemma, Llama 3.2), indiquée dans le catalogue : consultez-la avant tout usage commercial.

## Statut

Prototype (0.1.x). Les contributions et signalements sont bienvenus via les issues.

## Nouveautés 0.1.1

- Zone de saisie qui restait bloquée : plus de boîtes `alert`/`confirm`, remplacées par des messages dans la page.
- Rendu des réponses : Markdown complet (marked), code coloré avec bouton Copier (highlight.js), formules (KaTeX), schémas (Mermaid), le tout nettoyé par DOMPurify. Bibliothèques embarquées dans `ui/vendor`, rien n'est chargé depuis Internet.
- Bouton Envoyer grisé pendant la réponse, bouton Arrêter (ou Échap) ; seul le dernier message est recalculé pendant le flux.
- Une seule instance de l'application ; choix de la carte graphique (par défaut celle qui a le plus de mémoire vidéo).
- États de chargement visibles et annulables, erreurs expliquées (port occupé, mémoire insuffisante, fichier illisible).
- Téléchargements : annulation sans fausse erreur, disque plein géré, reprise vérifiée.
- Historique tronqué au contexte du modèle ; raisonnement interrompu jamais renvoyé au modèle.
- Sécurité : sandbox Electron, réglages et chemins validés, accès réseau refusé sans clé d'API.

## Bibliothèques tierces

marked (MIT), DOMPurify (Apache-2.0 ou MPL-2.0), highlight.js (BSD-3-Clause), KaTeX (MIT), Mermaid (MIT). Leurs licences sont dans `ui/vendor/licenses`.
