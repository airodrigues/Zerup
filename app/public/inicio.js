// Tema e layout aplicados antes dos estilos, para a tela não piscar.
// Fica em arquivo próprio porque a política de segurança recusa script embutido na página.
(function () {
  var tema = null;
  var layout = null;
  try {
    tema = localStorage.getItem("zerup-tema");
    layout = localStorage.getItem("zerup-layout");
  } catch (e) {}
  var raiz = document.documentElement;
  raiz.dataset.layout = layout === "pulso" ? "pulso" : "comanda";
  if (tema !== "auto") raiz.dataset.tema = tema === "escuro" ? "escuro" : "claro";
  var escuro = tema === "escuro" || (tema === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  raiz.style.backgroundColor = escuro ? "#141311" : "#f6f3ec";
})();
