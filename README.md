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
