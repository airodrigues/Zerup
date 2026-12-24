// Executar com Node.js. Não depende do projeto pai ou do aplicativo.
const fs=require("node:fs");
process.chdir(__dirname);
const read=f=>fs.readFileSync(f,"utf8");
const uri=(p,t)=>"data:"+t+";base64,"+fs.readFileSync("assets/"+p).toString("base64");
let html=read("index.html");
for(const name of ["system","prototype"])html=html.replace('<link rel="stylesheet" href="'+name+'.css">',()=>'<style>'+read(name+'.css')+'</style>');
for(const name of ["icons","art","prototype"])html=html.replace('<script src="'+name+'.js"></script>',()=>'<script>'+read(name+'.js')+'</script>');
for(const [name,mime] of [['pluma.svg','image/svg+xml'],['turma-1.webp','image/webp'],['space-grotesk-latin-wght-normal.woff2','font/woff2']])html=html.replaceAll("assets/"+name,uri(name,mime));
html=html.replace('</head>',()=>'<script type="text/plain" id="licenses">'+read("assets/Lucide.txt")+"\n"+read("assets/OFL-Space-Grotesk.txt")+'</script></head>');
fs.writeFileSync("Zerup.html",html);
