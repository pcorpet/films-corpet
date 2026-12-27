// Endpoint de l'ancien déploiement Apps Script utilisé par la PWA publique.
// Ce n'est pas un secret : toute personne ayant l'URL peut demander les données.
// Laisser vide en local pour charger data/films.json (fichier ignoré par Git).
window.FILM_API_URL = "https://script.google.com/macros/s/AKfycbwH87cDnrubYdlxgma9BiN96mVn6DGK7JUnrBCd_mKX6D44aVAXPn73c_FXQZ5fkTGxDQ/exec";

// Passer à true quand TMDB_TOKEN est configuré dans Apps Script : affiche les crédits JustWatch et TMDB.
// Changer aussi CACHE_NAME dans sw.js pour que les PWA installées reçoivent ce réglage.
window.SHOW_AVAILABILITY_CREDIT = false;
