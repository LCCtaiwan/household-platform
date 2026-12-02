const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..'),src=path.join(root,'src'),out=path.join(__dirname,'dist');
fs.mkdirSync(out,{recursive:true});
function expand(text){return text.replace(/<\?!=\s*include\(['"]([^'"]+)['"]\)\s*\?>/g,(_,name)=>expand(fs.readFileSync(path.join(src,name+'.html'),'utf8')));}
let text=expand(fs.readFileSync(path.join(src,'Index.html'),'utf8')).replace(/<\?[\s\S]*?\?>/g,'');
text=text.replace('<head>','<head><script>'+fs.readFileSync(path.join(__dirname,'fake-gas.js'),'utf8')+'</script>');
fs.writeFileSync(path.join(out,'harness.html'),text);
console.log('PASS: built tests/ui/dist/harness.html (simulated data only)');
