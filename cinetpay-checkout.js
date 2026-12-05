/* E-Ticket Mali – pop-up de paiement CinetPay (Orange Money, Moov, Wave, Sama Money selon votre compte CinetPay).
   Principe sécurisé : la page n'a AUCUNE clé. Le serveur crée la transaction (montant calculé côté serveur) et renvoie
   `payUrl`, le guichet CinetPay, que ce script ouvre dans une fenêtre centrée.

   Utilisation (dans un gestionnaire de clic) :
     const popup = ET.cinetpay.prepare();                 // 1) ouvrir SYNCHRONEMENT, sinon le navigateur bloque la fenêtre
     const r = await ET.cart.checkout(cart, phone, "cinetpay");   // 2) panier -> serveur -> commande + payUrl
     ET.cinetpay.open(popup, r.payUrl, { ref: r.ref, onReturn: ref => … });  // 3) charge le guichet dans la pop-up
   Si la pop-up est bloquée, on bascule automatiquement sur une redirection plein écran.
   Au retour du paiement, la pop-up se ferme et la page est prévenue (postMessage) ; le statut réel vient toujours du serveur. */
(function () {
  "use strict";
  const NAME = "eticket-pay";
  let listener = null;

  function prepare() {
    const w = 460, h = 720, x = Math.max(0, (screen.width - w) / 2), y = Math.max(0, (screen.height - h) / 2);
    let win = null;
    try { win = window.open("", NAME, `width=${w},height=${h},left=${x},top=${y},resizable=yes,scrollbars=yes`); } catch (e) {}
    if (win && !win.closed) {
      try { win.document.write('<!doctype html><meta charset="utf-8"><title>Paiement</title><body style="font-family:system-ui;text-align:center;padding:40px;color:#444">Ouverture du guichet de paiement sécurisé…</body>'); } catch (e) {}
      return win;
    }
    return null;
  }

  function open(win, payUrl, opts) {
    opts = opts || {};
    if (listener) window.removeEventListener("message", listener);
    listener = ev => {
      if (ev.origin !== location.origin || !ev.data || ev.data.type !== "eticket-pay-return") return;
      if (opts.onReturn) opts.onReturn(ev.data.ref || opts.ref);
    };
    window.addEventListener("message", listener);
    if (!win || win.closed) { location.href = payUrl; return { popup: false }; }   // pop-up bloquée : redirection classique
    win.location.href = payUrl;
    win.focus();
    const t = setInterval(() => { if (win.closed) { clearInterval(t); if (opts.onClose) opts.onClose(opts.ref); } }, 1000);
    return { popup: true, window: win };
  }

  /** À appeler au chargement de la page de retour (return_url) : si on est dans la pop-up, prévient la page d'origine et se ferme. */
  function handleReturn() {
    if (window.name !== NAME || !window.opener) return false;
    const ref = new URLSearchParams(location.search).get("order");
    try { window.opener.postMessage({ type: "eticket-pay-return", ref }, location.origin); } catch (e) {}
    window.close();
    return true;
  }
  /* ---- Fenêtre Seamless (kit « cinetpay-seamless ») : le paiement s'ouvre DANS la page, sans pop-up ni redirection. ----
     Le kit est cherché d'abord en local (public/vendor/cinetpay-seamless.js, copié depuis cinetpay-seamless-master/dist/cinetpay-seamless.umd.cjs),
     puis sur le CDN unpkg figé à la version 0.1.5. Sans kit (hors ligne, bloqué), on retombe sur la pop-up / redirection ci-dessus. */
  const SDK = ["vendor/cinetpay-seamless.js", "https://unpkg.com/cinetpay-seamless@0.1.5/dist/cinetpay-seamless.umd.cjs"];
  let sdkP = null;
  function loadSdk() {
    if (window.CinetPaySeamless) return Promise.resolve(window.CinetPaySeamless);
    if (sdkP) return sdkP;
    sdkP = new Promise(resolve => {
      const next = i => {
        if (i >= SDK.length) return resolve(null);
        const el = document.createElement("script"); el.src = SDK[i]; el.async = true;
        el.onload = () => (window.CinetPaySeamless ? resolve(window.CinetPaySeamless) : next(i + 1));
        el.onerror = () => { el.remove(); next(i + 1); };
        document.head.appendChild(el);
      };
      next(0);
    });
    return sdkP;
  }
  function preload() { if (!window.CinetPaySeamless) loadSdk(); }
  /** Ouvre la fenêtre Seamless. Renvoie true si elle s'est ouverte, false pour laisser l'appelant utiliser la pop-up. Le statut final vient TOUJOURS du serveur. */
  async function seamless(r, opts) {
    opts = opts || {};
    if (!r || !r.payToken) return false;
    const S = await loadSdk();
    if (!S) return false;
    let fini = false;
    const end = (kind, d) => { if (fini) return; fini = true; if (opts["on" + kind]) opts["on" + kind](r.ref, d); };
    try {
      S.open({
        paymentToken: r.payToken, paymentUrl: r.payUrl, environment: r.payEnv || "sandbox",
        statusUrl: "/api/cinetpay/status?ref=" + encodeURIComponent(r.ref) + "&token=" + encodeURIComponent(r.token || ""),
        statusPollInterval: 3000,
        onPaymentSuccess: d => end("Success", d),
        onPaymentFailed: d => end("Failed", d),
        onPaymentPending: d => { if (opts.onPending) opts.onPending(r.ref, d); },
        onClose: () => { if (!fini) { fini = true; if (opts.onClose) opts.onClose(r.ref); } },
        onError: e => { if (opts.onError) opts.onError(r.ref, e); }
      });
      return true;
    } catch (e) { return false; }
  }
  window.ET.cinetpay = { prepare, open, handleReturn, seamless, preload };
})();
