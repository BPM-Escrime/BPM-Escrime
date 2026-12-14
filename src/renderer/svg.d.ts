/** Images importées par webpack (asset/resource) : l'import donne l'URL du fichier. */
declare module '*.svg' {
  const url: string;
  export default url;
}
