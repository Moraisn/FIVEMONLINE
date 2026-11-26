// Écran de chargement. Aucune donnée de jeu ici : seulement l'avancement envoyé par le client FiveM
// (messages `loadProgress`, `startInitFunctionOrder`…) et l'identité transmise par le serveur
// (deferrals.handover → window.nuiHandoverData.fw). STATUT : vérifié en navigateur (?mock), non testé dans le CEF.
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  // ── Identité : jamais codée en dur (CLAUDE.md). Elle vient du serveur (packages/shared-config/identity.json).
  function applyIdentity(id) {
    if (!id) return;
    if (id.displayName) { $('title').textContent = id.displayName; document.title = id.displayName; }
    if (id.tagline) $('tagline').textContent = id.tagline;
    if (id.shortName) { $('mark').textContent = id.shortName; $('mark').hidden = false; }
  }

  // ── Astuces : uniquement des règles DÉJÀ implémentées côté serveur. Ne rien promettre d'autre ici.
  var TIPS = [ // par défaut ; remplaçables depuis la Gestion
    'Les dépôts et retraits se font au guichet d’une agence bancaire.',
    'Pour donner de l’argent liquide, il faut être à moins de 3 mètres de l’autre joueur.',
    'Un crew réunit jusqu’à 30 membres, et un joueur n’appartient qu’à un seul crew.',
    'La banque de crew applique des plafonds par grade : au-delà, d’autres membres doivent valider la dépense.',
    'Le fondateur d’un crew doit transmettre la direction avant de pouvoir le quitter.',
    'Chaque mouvement d’argent est enregistré : solde, historique et virements sont tenus par le serveur.',
  ];

  // ── Personnalisation (Gestion → Écran de chargement), transmise par le serveur dans le handover.
  // Valeurs déjà validées par fw-core (URL https, couleur #RRGGBB) ; on revérifie le format par prudence.
  function applyScreen(screen) {
    if (!screen || typeof screen !== 'object') return;
    if (typeof screen.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(screen.accent)) {
      document.documentElement.style.setProperty('--signal', screen.accent);
    }
    if (Array.isArray(screen.tips) && screen.tips.length) {
      TIPS = screen.tips.filter(function (t) { return typeof t === 'string' && t.length > 0; }).slice(0, 20);
    }
    if (screen.showSteps === false) $('steps').style.display = 'none';
    var bgs = Array.isArray(screen.backgrounds) ? screen.backgrounds.filter(function (u) { return typeof u === 'string' && /^https:\/\//.test(u); }) : [];
    if (bgs.length) startSlideshow(bgs, Math.max(3, Math.min(60, Number(screen.slideSeconds) || 8)));
  }

  function startSlideshow(urls, seconds) {
    var layer = $('slides');
    layer.hidden = false;
    var nodes = urls.map(function (u) {
      var d = document.createElement('div');
      d.className = 'slide';
      d.style.backgroundImage = 'url("' + u.replace(/["\\()]/g, '') + '")';
      layer.appendChild(d);
      return d;
    });
    var i = 0;
    nodes[0].classList.add('on');
    if (nodes.length > 1) setInterval(function () {
      nodes[i].classList.remove('on');
      i = (i + 1) % nodes.length;
      nodes[i].classList.add('on');
    }, seconds * 1000);
  }

  var handover = window.nuiHandoverData && window.nuiHandoverData.fw;
  applyScreen(handover && handover.screen);

  var tipIndex = Math.floor(Math.random() * TIPS.length);
  var dots = $('tipDots');
  TIPS.forEach(function () { dots.appendChild(document.createElement('span')); });

  function showTip(i) {
    var el = $('tipText');
    el.classList.add('out');
    setTimeout(function () {
      el.textContent = TIPS[i % TIPS.length] || '';
      el.classList.remove('out');
    }, 260);
    Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('on', k === i); });
  }
  showTip(tipIndex);
  setInterval(function () { tipIndex = (tipIndex + 1) % TIPS.length; showTip(tipIndex); }, 7000);

  // ── Avancement : monotone, jamais au-delà de ce que le client a réellement signalé.
  var STEPS = ['init', 'map', 'session', 'character'];
  var STATUS = {
    init: 'Chargement des ressources',
    map: 'Chargement du monde',
    session: 'Connexion à la session',
    character: 'Chargement de votre personnage',
    creator: 'Préparation du créateur',
    ready: 'Bienvenue',
  };
  var pct = 0;
  var step = 'init';

  function setPct(p) {
    p = Math.max(pct, Math.min(100, Math.round(p)));
    if (p === pct) return;
    pct = p;
    $('barFill').style.width = pct + '%';
    $('pct').textContent = pct + ' %';
    $('bar').setAttribute('aria-valuenow', String(pct));
  }

  function setStep(s) {
    var target = s === 'creator' || s === 'ready' ? 'character' : s;
    var idx = STEPS.indexOf(target);
    if (idx < STEPS.indexOf(step)) return; // jamais de retour en arrière
    step = target;
    $('status').textContent = STATUS[s] || STATUS[target];
    Array.prototype.forEach.call($('steps').children, function (li, k) {
      li.classList.toggle('done', k < idx || s === 'ready');
      li.classList.toggle('active', k === idx && s !== 'ready');
    });
    if (s === 'ready') { setPct(100); document.body.classList.add('done'); $('eyebrow').textContent = 'Connecté'; }
    else if (s === 'character' || s === 'creator') setPct(Math.max(pct, 92));
  }
  setStep('init');

  // Messages du client FiveM (natifs) et de fw-core (SendLoadingScreenMessage → { fw: 'status', step }).
  var handlers = {
    loadProgress: function (d) { setPct((Number(d.loadFraction) || 0) * 90); },
    startInitFunctionOrder: function (d) {
      if (d.type === 'INIT_SESSION' || d.type === 'INIT_AFTER_MAP_LOADED') setStep('session');
    },
    startDataFileEntries: function () { setStep('map'); },
    performMapLoadFunction: function () { setStep('map'); },
  };

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.fw === 'status' && typeof d.step === 'string' && STATUS[d.step]) { setStep(d.step); return; }
    var h = handlers[d.eventName];
    if (h) h(d);
  });

  applyIdentity(handover);

  // ── Aperçu navigateur uniquement (?mock) : simule la séquence. Jamais actif dans FiveM (pas de paramètre).
  if (/[?&]mock\b/.test(location.search)) {
    applyIdentity({ displayName: 'Project Meridian', tagline: 'Build an empire. Together.', shortName: 'MRD' });
    if (/[?&]bg=/.test(location.search)) applyScreen({ accent: '#3DFFB1', backgrounds: [decodeURIComponent(location.search.split('bg=')[1].split('&')[0])], tips: ['Astuce personnalisée depuis la Gestion.'] });
    var f = 0;
    var post = function (m) { window.postMessage(m, '*'); };
    var timer = setInterval(function () {
      f = Math.min(1, f + 0.04);
      post({ eventName: 'loadProgress', loadFraction: f });
      if (f > 0.25 && f < 0.3) post({ eventName: 'startDataFileEntries', count: 10 });
      if (f > 0.7 && f < 0.75) post({ eventName: 'startInitFunctionOrder', type: 'INIT_SESSION' });
      if (f >= 1) {
        clearInterval(timer);
        setTimeout(function () { post({ fw: 'status', step: 'character' }); }, 600);
        if (!/[?&]mock=hold\b/.test(location.search)) setTimeout(function () { post({ fw: 'status', step: 'ready' }); }, 2200);
      }
    }, 180);
  }
})();
