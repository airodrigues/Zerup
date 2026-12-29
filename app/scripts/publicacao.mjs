// Workers Builds injeta esses valores ao clonar o repositório privado.
export function destinoDoBuild(ambiente, env) {
  const { WORKERS_CI: ci, WORKERS_CI_BRANCH: branch, WORKERS_CI_COMMIT_SHA: sha } = env;
  if (ci === undefined && branch === undefined && sha === undefined) return "local";
  if (ci !== "1" || !/^[a-f0-9]{40}$/i.test(sha ?? "")) {
    throw Error("Identificação incompleta do commit no Workers Builds.");
  }
  // Durante a troca de branch no painel, o gatilho antigo ainda observa a main.
  if (ambiente === "homologacao" && branch === "main") return "ignorar";
  if ((ambiente === "producao" && branch === "main") ||
      (ambiente === "homologacao" && branch === "develop")) return "cloudflare";
  throw Error("Branch não autorizada para publicar em " + ambiente);
}
